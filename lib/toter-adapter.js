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
import { createModelCatalog } from './model-catalog.js';
import { registerAdapterIdempotent } from './llm-register-compat.js';
import { broadcastCatalogChanged } from './catalog-broadcast.js';
import { consumeOpenAiSse, httpErrorCode, isTransportError, serializeMessages } from './openai-compat.js';
import { TOTER_FIRST_TOKEN_TIMEOUT_MS, TOTER_CHUNK_IDLE_TIMEOUT_MS, TOTER, TOTER_DEFAULT_CONTEXT_WINDOW, TOTER_STREAM_TIMEOUT_MS } from './toter-product.js';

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
  constructor(options) {
    super();
    this.options = options;
    this.product = options.product ?? TOTER;
    this.catalog = createModelCatalog({ ...options.accountPool === undefined ? {} : { accountPool: options.accountPool } }, {
      product: this.product,
      loadCatalog: () => this.loadCatalogEntries(),
      syncCatalog: () => this.syncCatalogEntries(),
      unknownModelInputModalities: () => ['text'],
      refresh: async () => { await this.loadModels(); },
    });
  }
  providerInfo(provider) {
    const id = typeof provider === 'string' && provider.length > 0 ? provider : this.product.id;
    return { id, name: this.product.displayName };
  }
  /** 从账号凭据里的 apiBaseUrl 读 `/v1/models`。 */
  async loadModels() {
    const slots = await this.options.slots(undefined);
    const out = [];
    for (const slot of slots) {
      const cred = slot.credential;
      if (cred === undefined) continue;
      try {
        const response = await fetch(`${String(cred.apiBaseUrl).replace(/\/+$/, '')}${this.product.modelsPath}`, {
          headers: { authorization: `Bearer ${cred.apiKey}`, accept: 'application/json' },
          redirect: 'error',
        });
        if (response.status !== 200) continue;
        const payload = await response.json().catch(() => null);
        if (!Array.isArray(payload?.data)) continue;
        for (const item of payload.data) {
          const id = String(item.id ?? '').trim();
          if (id === '') continue;
          if (out.some((m) => m.id === id)) continue;
          out.push({
            id,
            name: String(item.name ?? id).slice(0, 120),
            inputModalities: Array.isArray(item.input) && item.input.includes('image') ? ['text', 'image'] : ['text'],
          });
        }
      }
      catch { /* 一个账号读失败，保留其它账号已读到的 */ }
    }
    return out.length > 0 ? out : toterFallbackModels();
  }
  async loadCatalogEntries() {
    return this.loadModels();
  }
  async syncCatalogEntries() {
    return this.loadModels();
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
