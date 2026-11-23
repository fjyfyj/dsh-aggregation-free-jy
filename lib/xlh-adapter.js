/**
 * 小力孩AI（www.ygxnhzy.cn）模型适配器：目录 + OpenAI 兼容流式推理。
 *
 * 与肖恩（toter-adapter）同构，差异：
 * - 推理 baseUrl **固定**（`https://www.ygxnhzy.cn/v1`），不在凭据里；
 * - Bearer 是**用户粘贴的 apiKey**（不是登录 token）。
 *
 * @module lib/xlh-adapter.js
 */
import { LlmAdapter, LlmError } from '@deepseek-ai/dsh-llm';
import { createModelCatalog } from './model-catalog.js';
import { registerAdapterIdempotent } from './llm-register-compat.js';
import { broadcastCatalogChanged } from './catalog-broadcast.js';
import { consumeOpenAiSse, httpErrorCode, serializeMessages } from './openai-compat.js';
import { XLH, XLH_STREAM_TIMEOUT_MS, XLH_FIRST_TOKEN_TIMEOUT_MS, XLH_CHUNK_IDLE_TIMEOUT_MS } from './xlh-product.js';

/** 逐账号尝试的轮换上限。 */
const XLH_MAX_ROTATE = 12;

/** 失败归类。 */
function classifyXlhFailure(status) {
  if (status === 402) return 'quota';
  if (status === 429) return 'rate';
  if (status === 401 || status === 403) return 'auth';
  if (status >= 500) return 'server';
  return 'other';
}
function shouldRotateXlhAccount(kind) {
  return kind === 'quota' || kind === 'rate' || kind === 'auth' || kind === 'server';
}

/** 解析凭据（只取 apiKey）。 */
function parseXlhSlotCredential(value) {
  if (typeof value !== 'string' || value === '') return undefined;
  try {
    const parsed = JSON.parse(value);
    if (typeof parsed.apiKey !== 'string' || parsed.apiKey === '') return undefined;
    return { apiKey: parsed.apiKey };
  }
  catch {
    return undefined;
  }
}


/**
 * 把「DSH 里的模型 id」映射成**上游要求的准确名字**（2026-11-22）。
 *
 * 上游的模型名带站点后缀（`DeepSeek-V4.1-Flash 小力孩AI`），而 DSH 会把 id 规范化成
 * 小写 slug（`deepseek-v4.1-flash`）。直接拿规范化 id 去请求，上游会回：
 *   该密钥未授权模型 deepseek-v4.1-flash（仅允许: DeepSeek-V4.1-Flash 小力孩AI）
 * —— 表现就是「账号登录正常、真测/聊天全失败」。
 *
 * 这里按「精确 → 忽略大小写/空格/下划线 → 前缀」三级匹配找回上游原名；
 * 都匹配不上才原样透传（不猜、不编名字）。
 */
function upstreamModelIdOf(requested, entries) {
  const value = String(requested ?? '');
  if (!Array.isArray(entries) || entries.length === 0) return value;
  const norm = (input) => String(input ?? '').toLowerCase().replace(/[\s_-]+/g, '');
  const exact = entries.find((entry) => entry?.id === value);
  if (exact !== undefined) return exact.id;
  const target = norm(value);
  if (target === '') return value;
  const loose = entries.find((entry) => norm(entry?.id) === target);
  if (loose !== undefined) return loose.id;
  const prefixed = entries.find((entry) => norm(entry?.id).startsWith(target));
  return prefixed === undefined ? value : prefixed.id;
}

export class XlhAdapter extends LlmAdapter {
  options;
  product;
  catalog;
  constructor(options) {
    super();
    this.options = options;
    this.product = options.product ?? XLH;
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
  async loadModels() {
    const slots = await this.options.slots(undefined);
    const out = [];
    for (const slot of slots) {
      const cred = slot.credential;
      if (cred === undefined) continue;
      try {
        const response = await fetch(`${XLH.chatBaseUrl}${this.product.modelsPath}`, {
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
      catch { /* 保留已读到的 */ }
    }
    return out.length > 0 ? out : xlhFallbackModels();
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
      throw new LlmError('小力孩AI：还没有可用账号或 apiKey。请在 JY First! 的小力孩AI 面板登录并粘贴 apiKey。', 'MISSING_CREDENTIAL');
    }
    const body = JSON.stringify({
      // ⚠️ 必须换成上游的准确名字（见 upstreamModelIdOf 的注释）
      model: upstreamModelIdOf(options.model, this.listAllModels()),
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
      if (tried.size > XLH_MAX_ROTATE) break;
      const cred = slot.credential;
      if (cred === undefined) continue;
      let response;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), XLH_STREAM_TIMEOUT_MS);
        timer.unref?.();
        const relay = () => controller.abort(new Error('caller aborted'));
        options.signal?.addEventListener?.('abort', relay, { once: true });
        try {
          response = await fetch(`${XLH.chatBaseUrl}${this.product.chatPath}`, {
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
        if (options.signal?.aborted === true) throw error;
        lastError = error;
        lastFailure = 'other';
        continue;
      }
      if (!response.ok) {
        lastStatus = response.status;
        lastFailure = classifyXlhFailure(response.status);
        const errorText = await response.text().catch(() => '');
        lastError = new LlmError(`小力孩AI: HTTP ${response.status}${errorText === '' ? '' : ` — ${errorText.slice(0, 400)}`}`, response.status === 402 ? 'QUOTA_EXCEEDED' : response.status === 429 ? 'RATE_LIMIT' : response.status === 401 ? 'AUTH' : httpErrorCode(response.status), { status: response.status });
        if (!shouldRotateXlhAccount(lastFailure)) throw lastError;
        continue;
      }
      if (response.body === null) {
        lastError = new LlmError('小力孩AI: 响应缺少 body', 'EMPTY_RESPONSE');
        lastFailure = 'other';
        continue;
      }
      try {
        for await (const chunk of consumeOpenAiSse(response, { ...options.signal === undefined ? {} : { signal: options.signal } }, { label: 'xlh', firstTokenTimeoutMs: XLH_FIRST_TOKEN_TIMEOUT_MS, chunkTimeoutMs: XLH_CHUNK_IDLE_TIMEOUT_MS })) {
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
        throw new LlmError(`小力孩AI: 模型 ${options.model} 所有账号均不可用（${lastFailure}）`, code, lastStatus === 0 ? {} : { status: lastStatus });
      }
      throw lastError;
    }
    throw new LlmError(`小力孩AI: 模型 ${options.model} 没有可用账号`, 'MISSING_CREDENTIAL');
  }
}

/** 目录读不到时的兜底。 */
function xlhFallbackModels() {
  return [
    { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', inputModalities: ['text'] },
  ];
}

export function registerXlhLlm(ctx, options) {
  const product = options.product ?? XLH;
  const adapter = new XlhAdapter({
    ...options,
    onCatalogLoaded: () => broadcastCatalogChanged(ctx),
    warn: options.warn ?? ((message) => { ctx.logger.warn(message); }),
  });
  registerAdapterIdempotent(ctx.llm, [product.id], adapter);
  return adapter;
}
