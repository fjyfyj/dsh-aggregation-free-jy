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
import { QUOTA_NOTICE_SNIFF_LIMIT, looksLikeQuotaNotice, mentionsQuotaExhausted } from './quota-notice.js';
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
  /**
   * **账号轮换游标**（`provider` → 上次成功的账号 id）。
   *
   * ## 为什么需要（真实故障，2026-12-02 用户报障）
   *
   * 原实现每轮都从 `slots[0]` 开始试，而这批 slots 的顺序就是账号池的手动顺序
   * ⇒ **第一个号没坏就永远是它**，另外三个号每天领的额度用不完就作废。
   * 用户原话：「它好像一直都定在一个账号来使用模型了，它没有轮换到其他账号」。
   *
   * 症状里最刺眼的一条：某个号额度耗尽后，界面弹出**那句广告**（见
   * `lib/quota-notice.js`）并说「所有账号都没额度」—— 而实际只有一个号没额度。
   *
   * ## 语义
   *
   * 成功一次 ⇒ 记下它；下一轮从它的**下一个**开始（环形）。失败换号仍走既有
   * `shouldRotateToterAccount` 那条路，本次不改任何失败判据。
   *
   * ⚠️ 键按 `provider` 而不是模型：账号额度是账号级的，与模型无关（与
   *    `zero-output-guard` 的 `provider\0model` 键刻意不同，别照抄）。
   */
  rotationCursor = new Map();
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
  /**
   * 按轮换游标重排账号（环形：从「上次成功的下一个」开始）。
   *
   * ## 为什么是**环形起点**而不是轮询计数器
   *
   * 起点必须落在「真实成功过的那一个」的下一位：若某个号这次失败了，游标不该前进到它
   * ——否则下一轮又拿它当起点，白撞一次。而失败换号本身走 `shouldRotateToterAccount`，
   * 那一步与游标无关（它会顺着 `slots` 往后试，直到成功或试满 `TOTER_MAX_ROTATE`）。
   *
   * ## 边界
   *
   * - 游标里的账号已不在本轮 slots（被删/停用/该模型限流）⇒ **当没命中**，从 0 开始，
   *   不报错、不保留脏游标（下一次成功会覆盖它）。
   * - 只有一个账号 ⇒ 原样返回（重排没有意义）。
   *
   * ⚠️ 只重排、不增删：账号集合仍由 `this.options.slots()`（= 账号池）决定，
   *    本方法不得成为第二个「谁可用」的判据来源。
   */
  rotateSlots(slots) {
    const provider = this.product.id;
    if (slots.length <= 1) return slots;
    const lastId = this.rotationCursor.get(provider);
    if (lastId === undefined) return slots;
    const index = slots.findIndex((slot) => (slot.accountId ?? slot.id) === lastId);
    if (index < 0) {
      // 上次成功的号本轮不在列表里（删了/停用/该模型限流）⇒ 游标作废，从头开始。
      this.rotationCursor.delete(provider);
      return slots;
    }
    const start = (index + 1) % slots.length;
    return [...slots.slice(start), ...slots.slice(0, start)];
  }
  /** 记下这个账号「刚刚成功」，供下一轮 {@link rotateSlots} 用。 */
  noteSlotSucceeded(slot) {
    const id = slot?.accountId ?? slot?.id;
    if (typeof id !== 'string' || id === '') return;
    this.rotationCursor.set(this.product.id, id);
  }
  async *stream(options) {
    const rawSlots = await this.options.slots(options.model);
    if (rawSlots.length === 0) {
      throw new LlmError('肖恩AI：还没有可用账号。请在 JY First! 的肖恩AI 面板添加账号（账号密码登录）。', 'MISSING_CREDENTIAL');
    }
    const slots = this.rotateSlots(rawSlots);
    /* ⚠️⚠️ 2026-12-02 修复：原先这里只有 model/messages/temperature/max_tokens/stream，
       **完全没下发 `tools`** ⇒ 模型在 wire 上不知道有工具可用。实测（直连
       speed21.toter.me / deepseek-v4.1-flash）：不带 tools 时模型编一段「查到天气」
       的文字（零 tool_calls，正是用户报的「只返回一段字、没调用工具」）；带上
       tools 立刻正确返回 tool_calls。链路里其余成员（qoder/trae/loomy/raccoon/
       modelscope）都透了 tools，唯独肖恩与小力孩漏掉。
       DSH 的 `options.tools` 是 `{name,description,parameters}`，上游要 OpenAI 信封
       `{type:'function',function:{name,description,parameters}}`（与 magicrew 同形）。 */
    const wireTools = options.tools !== undefined && options.tools.length > 0
      ? options.tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          ...typeof tool.description === 'string' && tool.description.length > 0 ? { description: tool.description } : {},
          ...tool.parameters === undefined ? {} : { parameters: tool.parameters },
        },
      }))
      : undefined;
    const body = JSON.stringify({
      model: options.model,
      messages: serializeMessages(options.messages),
      ...wireTools === undefined ? {} : { tools: wireTools },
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
        /* ⚠️⚠️ **首块正文嗅探**（用户 2026-12-01 报障的真实故障）：
           肖恩额度耗尽时回 **200 + 一段开卡广告正文**，而不是 402。旧实现
           「200 即成功」⇒ 把广告当模型回答透出去：不换号（轮换只看状态码）、
           不换渠道（聚合层看到的是一轮正常回答），用户通篇看到推销文案，
           而且那个坏号会一直占着首位（连冷却都不会记）。

           嗅探期**不 yield 任何帧**（含 `block-start`）：一旦先透出块，
           聚合层的 `openedBlocks` 守卫会以「已开块不得切换」拒绝改道，
           等于白修。命中即抛 `QUOTA_EXCEEDED`，由本方法既有的账号轮换接住。 */
        const sniff = { buffer: [], text: '', active: true };
        const flush = function* () {
          const pending = sniff.buffer;
          sniff.buffer = [];
          for (const buffered of pending) yield buffered;
        };
        try {
          for await (const chunk of consumeOpenAiSse(response, { ...options.signal === undefined ? {} : { signal: options.signal } }, { label: 'toter', firstTokenTimeoutMs: TOTER_FIRST_TOKEN_TIMEOUT_MS, chunkTimeoutMs: TOTER_CHUNK_IDLE_TIMEOUT_MS })) {
            if (!sniff.active) {
              yield chunk;
              continue;
            }
            sniff.buffer.push(chunk);
            if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
              sniff.text += chunk.text;
            }
            if (looksLikeQuotaNotice(sniff.text)) {
              throw new LlmError(`肖恩AI: 账号 ${slot.nickname ?? slot.accountId ?? ''} 额度已用尽`
                + '（上游返回的是开卡提示文案，不是模型回答）', 'QUOTA_EXCEEDED');
            }
            /* ⚠️ 嗅探期的放行条件必须**同时**看「帧类型」和「已累积多少正文」：
               - 正文帧（`text-delta`）在**没到阈值**前要继续攒 —— 旧写法在这里
                 直接放行，于是第一帧（40 字，还没拼出完整短语）就把广告透出去了，
                 等于嗅探从未生效（这个坑当场被用例抓住）。
               - `block-start` / `usage` 是**元数据**，不是「这是真回答」的证据，
                 永远继续攒（首帧几乎总是 `block-start`）。
               - 思考 / 工具调用 / `block-end` / `finish` 出现即说明不是广告，放行。 */
            const isTextDelta = chunk.type === 'text-delta' && typeof chunk.text === 'string';
            const metaOnly = chunk.type === 'block-start' || chunk.type === 'usage';
            if ((isTextDelta || metaOnly) && sniff.text.length < QUOTA_NOTICE_SNIFF_LIMIT) continue;
            sniff.active = false;
            yield* flush();
          }
          // 流正常结束但还没到阈值：把缓冲原样放行（短回答不能被吞掉）。
          if (sniff.active) {
            sniff.active = false;
            yield* flush();
          }
        }
        finally {
          // 命中广告而抛错时，缓冲里的帧**一律丢弃**（它们就是要被换掉的内容）。
          sniff.buffer = [];
        }
        /* 走到这里 = 这个账号**真的把这一轮跑完了**（没有广告、没有上游错误）
           ⇒ 记下它，下一轮从它的下一个开始（见 {@link rotateSlots}）。
           ⚠️ 必须放在 `return` 之前、且只能放在**成功路径**上：
              命中广告的那条会 throw 走 catch，不经过这里。 */
        this.noteSlotSucceeded(slot);
        return;
      }
      catch (error) {
        if (options.signal?.aborted === true || error?.name === 'AbortError') throw error;
        lastError = error;
        /* 额度提示文案被识别出来 ⇒ 按「额度尽」处理，继续换下一个账号；
           其余错误维持既有口径（`other` 不轮换，直接留给上层）。 */
        lastFailure = (error instanceof LlmError && error.code === 'QUOTA_EXCEEDED')
          || mentionsQuotaExhausted(error?.message) ? 'quota' : 'other';
      }
    }
    if (lastError !== undefined) {
      if (lastFailure === 'quota' || lastFailure === 'rate' || lastFailure === 'auth' || lastFailure === 'server') {
        const code = lastFailure === 'rate' ? 'RATE_LIMIT' : lastFailure === 'auth' ? 'AUTH' : lastFailure === 'server' ? 'SERVER' : 'QUOTA_EXCEEDED';
        /* ⚠️ **「所有账号」必须说得出是几个、试过哪几个**（2026-12-03 用户报障）：
           原文案只说「所有账号均不可用」，而用户实际只有一个号没额度 ——
           他会**直接不信这句话**，然后无从下手。
           ⇒ 补上「试过 N 个 / 本轮可用 M 个」与失败种类，让他一眼能核对。

           ⚠️⚠️ **`所有账号` 这四个字必须保留逐字不变**：聚合层的
              `saysAllAccountsUnavailable()` 正是靠它（及「均不可用」）判定
              「该渠道这个模型一个号都用不了」，据此写 `failureMemory` 渠道级冷却。
              改掉措辞 ⇒ 那条判定失效 ⇒ **每轮都先撞一次这个注定失败的候选**
              （2026-12-01 实测过的形态）。信息只能**追加**，不能替换。
           ⚠️ 只在**真的每一项都失败**时才走这里（循环里任何一次成功都会提前 return）。 */
        const triedCount = tried.size;
        const totalCount = slots.length;
        const kindText = lastFailure === 'quota' ? '额度用尽'
          : lastFailure === 'rate' ? '被限流'
            : lastFailure === 'auth' ? '鉴权失效' : '上游故障';
        throw new LlmError(`肖恩AI: 模型 ${options.model} 所有账号均不可用`
          + `（${kindText}；本轮试过 ${triedCount} 个，可用账号共 ${totalCount} 个）`,
        code, lastStatus === 0 ? {} : { status: lastStatus });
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
