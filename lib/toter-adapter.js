/**
 * 肖恩AI（go.toter.me）模型适配器：目录 + OpenAI 兼容流式推理。
 *
 * ## 目录
 *
 * 模型列表是**动态**的（`<apiBaseUrl>/v1/models`，按账号邀请数解锁，两账号可能不同），
 * 不是 monkeycode 那种静态内置表。故 `loadModels` 从账号凭据里的 apiBaseUrl 读。
 *
 * ## 推理
 *
 * `<apiBaseUrl>/v1/chat/completions`，Bearer apiKey，SSE 流式。逐账号尝试：
 * 一个账号额度尽（402）或限流（429）就换下一个；参数错（400/422）不换号直接抛。
 *
 * ## 与 OFM `src/toter.js` 的关系
 *
 * 协议事实搬运自 OFM（同站点实测），但走 hub 的 `LlmAdapter` 契约（slots / createModelCatalog
 * / consumeOpenAiSse），不是 OFM 的自成一体的 lane。
 *
 * @module lib/toter-adapter.js
 */
import { LlmAdapter, LlmError } from '@deepseek-ai/dsh-llm';
import { createModelCatalog, isCatalogFreshFor } from './model-catalog.js';
import { registerAdapterIdempotent } from './llm-register-compat.js';
import { broadcastCatalogChanged } from './catalog-broadcast.js';
import { consumeOpenAiSse, httpErrorCode, isTransportError, serializeMessages } from './openai-compat.js';
import { TOTER_FIRST_TOKEN_TIMEOUT_MS, TOTER_CHUNK_IDLE_TIMEOUT_MS, TOTER, TOTER_DEFAULT_CONTEXT_WINDOW, TOTER_STREAM_TIMEOUT_MS } from './toter-product.js';
/**
 * 目录读取的单账号超时（理由见 `xlh-adapter.js` 同名常量）。
 * ⚠️ 肖恩按**凭据里的 `apiBaseUrl`** 取目录，不同账号可能是不同主机 ⇒ 更需要单账号兜底。
 */
const CATALOG_FETCH_TIMEOUT_MS = 8_000;

/** 逐账号尝试的轮换上限。 */
const TOTER_MAX_ROTATE = 12;

/** 把一次失败归类成「换不换号」。 */
function classifyToterFailure(status) {
  if (status === 402) return 'quota';
  if (status === 429) return 'rate';
  if (status === 401 || status === 403) return 'auth';
  if (status >= 500) return 'server';
  return 'other';
}
/** 该失败是否值得换下一个账号。 */
function shouldRotateToterAccount(kind) {
  return kind === 'quota' || kind === 'rate' || kind === 'auth' || kind === 'server';
}

/** 解析凭据字符串（只取推理所需的 apiKey + apiBaseUrl）。 */
function parseToterSlotCredential(value) {
  if (typeof value !== 'string' || value === '') return undefined;
  try {
    const parsed = JSON.parse(value);
    if (typeof parsed.apiKey !== 'string' || parsed.apiKey === '') return undefined;
    if (typeof parsed.apiBaseUrl !== 'string' || parsed.apiBaseUrl === '') return undefined;
    return { apiKey: parsed.apiKey, apiBaseUrl: parsed.apiBaseUrl };
  }
  catch {
    return undefined;
  }
}

export class ToterAdapter extends LlmAdapter {
  options;
  product;
  catalog;
  /**
   * 远端目录（**只缓存真实远端结果**，兜底表每次现算）。
   *
   * ⚠️⚠️ 2026-11-29 用户报障「切到肖恩/小力孩的模型特别慢」的根因就是**没有这份缓存**：
   * 原先 `loadCatalog` / `resolveModel` 每次调用都真的去打一遍上游 `/v1/models`，
   * 而肖恩还要按账号**串行**打 4 次。实测切一次模型 1.4–4.3 秒，连切第二次仍是 1.6 秒。
   * 其余 12 家都走 `isCatalogFreshFor`（20 分钟 TTL），只有这两家漏了。
   */
  remoteModels;
  /** 远端目录落地时刻（ms），配 {@link isCatalogFreshFor} 用。 */
  catalogAt = 0;
  constructor(options) {
    super();
    this.options = options;
    this.product = options.product ?? TOTER;
    this.catalog = createModelCatalog({ ...options.accountPool === undefined ? {} : { accountPool: options.accountPool } }, {
      product: this.product,
      loadCatalog: () => this.loadCatalogEntries(),
      syncCatalog: () => this.syncCatalogEntries(),
      unknownModelInputModalities: () => ['text'],
      refresh: async () => {
        // 无视新鲜度强制拉一次：清时刻后走同一个方法（不另写一份拉取逻辑）。
        this.catalogAt = 0;
        await this.loadModels();
      },
    });
  }
  providerInfo(provider) {
    const id = typeof provider === 'string' && provider.length > 0 ? provider : this.product.id;
    return { id, name: this.product.displayName };
  }
  /** 从账号凭据里的 apiBaseUrl 读 `/v1/models`。 */
  async loadModels() {
    // ⚠️ 入口这一处用 `isCatalogFreshFor`（带「用户主动失效」）：用户在 JY First! 里
    //    刚改过设置时，即使 TTL 内也要重拉一次（与其余 12 家同一判据）。
    if (this.remoteModels !== undefined
        && isCatalogFreshFor(this.product.id, this.catalogAt, Date.now())) {
      return this.remoteModels;
    }
    const fetched = await this.fetchRemoteModels();
    if (fetched.length > 0) {
      this.remoteModels = fetched;
      this.catalogAt = Date.now();
      return fetched;
    }
    // ⚠️ 拉取失败**不写缓存**：退回上一次的远端目录，没有才用兜底表。
    //    原实现把兜底表当「已加载」返回，与「缓存成功结果」的纪律相反。
    return this.remoteModels ?? toterFallbackModels();
  }
  /**
   * 真正去打上游 `/v1/models`（**无缓存**，只由 {@link loadModels} 调用）。
   *
   * ⚠️ **并行**而不是串行：原先 `for (const slot of slots)` 逐个 await，肖恩有 4 个号
   * ⇒ 一次目录读取要 4 个往返串起来（实测 1.4–4.3 秒）。各家账号互不依赖，可并发。
   * ⚠️ 每个账号单独超时：一个号卡住不能拖住整批（DNS/TCP 层面挂住是实测过的）。
   * ⚠️ 返回**原始结果**（可能为空数组）：是否回落到兜底表由 {@link loadModels} 决定 ——
   * 这样「一次瞬时失败」不会把兜底表写进缓存。
   */
  async fetchRemoteModels() {
    const slots = await this.options.slots(undefined);
    const lists = await Promise.all(slots.map((slot) => this.fetchModelsFromSlot(slot)));
    const out = [];
    for (const list of lists) {
      for (const model of list) {
        if (out.some((m) => m.id === model.id)) continue;
        out.push(model);
      }
    }
    return out;
  }
  /** 单个账号的 `/v1/models`；失败/超时一律回空数组（不抛）。 */
  async fetchModelsFromSlot(slot) {
    const cred = slot.credential;
    if (cred === undefined) return [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CATALOG_FETCH_TIMEOUT_MS);
    timer.unref?.();
    try {
      const response = await fetch(`${String(cred.apiBaseUrl).replace(/\/+$/, '')}${this.product.modelsPath}`, {
        headers: { authorization: `Bearer ${cred.apiKey}`, accept: 'application/json' },
        signal: controller.signal,
        redirect: 'error',
      });
      if (response.status !== 200) return [];
      const payload = await response.json().catch(() => null);
      if (!Array.isArray(payload?.data)) return [];
      const out = [];
      for (const item of payload.data) {
        const id = String(item.id ?? '').trim();
        if (id === '') continue;
        out.push({
          id,
          name: String(item.name ?? id).slice(0, 120),
          inputModalities: Array.isArray(item.input) && item.input.includes('image') ? ['text', 'image'] : ['text'],
        });
      }
      return out;
    }
    catch {
      return [];
    }
    finally {
      clearTimeout(timer);
    }
  }
  async loadCatalogEntries() {
    return this.loadModels();
  }
  /**
   * ⚠️ **必须同步返回数组**：骨架 `listAllModels()` 的写法是
   * `(cached ?? config.syncCatalog()).map(...)` —— 这里返回 Promise 会在
   * **冷启动**（还没调过 listModels）时抛 `source.map is not a function`。
   * 原实现 `async syncCatalogEntries()` 正是这个形态。
   */
  syncCatalogEntries() {
    return this.remoteModels ?? toterFallbackModels();
  }
  async refresh() {
    await this.catalog.refresh?.();
  }
  listAllModels() {
    return this.catalog.listAllModels();
  }
  async listModels(provider) {
    return this.catalog.listModels(provider);
  }
  async resolveModel(provider, model, signal) {
    return this.catalog.resolveModel(provider, model, signal);
  }
  async prepareCall(provider, model, signal) {
    return {
      model: await this.resolveModel(provider, model, signal),
      stream: (options) => this.stream(options),
    };
  }
  async *stream(options) {
    const slots = await this.options.slots(options.model);
    if (slots.length === 0) {
      throw new LlmError('肖恩AI：还没有可用账号。请在 JY First! 的肖恩AI 面板添加账号（账号密码登录）。', 'MISSING_CREDENTIAL');
    }
    const body = JSON.stringify({
      model: options.model,
      messages: serializeMessages(options.messages),
      ...options.temperature === undefined ? {} : { temperature: options.temperature },
      ...options.maxTokens === undefined ? {} : { max_tokens: options.maxTokens },
      stream: true,
    });
    let lastError;
    let lastStatus = 0;
    let lastFailure = 'other';
    const tried = new Set();
    for (const slot of slots) {
      if (tried.has(slot.accountId ?? slot.id)) continue;
      tried.add(slot.accountId ?? slot.id);
      if (tried.size > TOTER_MAX_ROTATE) break;
      const cred = slot.credential;
      if (cred === undefined) continue;
      let response;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TOTER_STREAM_TIMEOUT_MS);
        timer.unref?.();
        const relay = () => controller.abort(new Error('caller aborted'));
        options.signal?.addEventListener?.('abort', relay, { once: true });
        try {
          response = await fetch(`${String(cred.apiBaseUrl).replace(/\/+$/, '')}${this.product.chatPath}`, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${cred.apiKey}`,
              'content-type': 'application/json',
              accept: 'text/event-stream',
            },
            body,
            signal: controller.signal,
            redirect: 'error',
          });
        }
        finally {
          clearTimeout(timer);
          options.signal?.removeEventListener?.('abort', relay);
        }
      }
      catch (error) {
        if (options.signal?.aborted === true || error?.name === 'AbortError' || isTransportError(error)) {
          if (options.signal?.aborted === true) throw error;
        }
        lastError = error;
        lastFailure = 'other';
        continue;
      }
      if (!response.ok) {
        lastStatus = response.status;
        lastFailure = classifyToterFailure(response.status);
        const errorText = await response.text().catch(() => '');
        lastError = new LlmError(`肖恩AI: HTTP ${response.status}${errorText === '' ? '' : ` — ${errorText.slice(0, 400)}`}`, response.status === 402 ? 'QUOTA_EXCEEDED' : response.status === 429 ? 'RATE_LIMIT' : response.status === 401 ? 'AUTH' : httpErrorCode(response.status), { status: response.status });
        if (!shouldRotateToterAccount(lastFailure)) throw lastError;
        continue;
      }
      if (response.body === null) {
        lastError = new LlmError('肖恩AI: 响应缺少 body', 'EMPTY_RESPONSE');
        lastFailure = 'other';
        continue;
      }
      try {
        for await (const chunk of consumeOpenAiSse(response, { ...options.signal === undefined ? {} : { signal: options.signal } }, { label: 'toter', firstTokenTimeoutMs: TOTER_FIRST_TOKEN_TIMEOUT_MS, chunkTimeoutMs: TOTER_CHUNK_IDLE_TIMEOUT_MS })) {
          yield chunk;
        }
        return;
      }
      catch (error) {
        if (options.signal?.aborted === true || error?.name === 'AbortError') throw error;
        lastError = error;
        lastFailure = 'other';
      }
    }
    if (lastError !== undefined) {
      if (lastFailure === 'quota' || lastFailure === 'rate' || lastFailure === 'auth' || lastFailure === 'server') {
        const code = lastFailure === 'rate' ? 'RATE_LIMIT' : lastFailure === 'auth' ? 'AUTH' : lastFailure === 'server' ? 'SERVER' : 'QUOTA_EXCEEDED';
        throw new LlmError(`肖恩AI: 模型 ${options.model} 所有账号均不可用（${lastFailure}）`, code, lastStatus === 0 ? {} : { status: lastStatus });
      }
      throw lastError;
    }
    throw new LlmError(`肖恩AI: 模型 ${options.model} 没有可用账号`, 'MISSING_CREDENTIAL');
  }
}

/** 目录读不到时的兜底模型表（避免空目录导致渠道整个不可见）。 */
function toterFallbackModels() {
  return [
    { id: 'gemini-3.1-pro', name: 'Gemini 3.1 Pro', inputModalities: ['text', 'image'] },
    { id: 'claude-opus-4-5', name: 'Claude Opus 4.5', inputModalities: ['text', 'image'] },
  ];
}

export function registerToterLlm(ctx, options) {
  const product = options.product ?? TOTER;
  const adapter = new ToterAdapter({
    ...options,
    onCatalogLoaded: () => broadcastCatalogChanged(ctx),
    warn: options.warn ?? ((message) => { ctx.logger.warn(message); }),
  });
  registerAdapterIdempotent(ctx.llm, [product.id], adapter);
  return adapter;
}
