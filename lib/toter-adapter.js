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
import { LlmError } from '@deepseek-ai/dsh-llm';
import { createModelCatalog, isCatalogFreshFor } from './model-catalog.js';
import { registerAdapterIdempotent } from './llm-register-compat.js';
import { broadcastCatalogChanged } from './catalog-broadcast.js';
import { consumeOpenAiSse, httpErrorCode, isTransportError, serializeMessages } from './openai-compat.js';
import { QUOTA_NOTICE_SNIFF_LIMIT, looksLikeQuotaNotice, mentionsQuotaExhausted } from './quota-notice.js';
import { TOTER_FIRST_TOKEN_TIMEOUT_MS, TOTER_CHUNK_IDLE_TIMEOUT_MS, TOTER, TOTER_DEFAULT_CONTEXT_WINDOW, TOTER_STREAM_TIMEOUT_MS } from './toter-product.js';
import { nextUtc8DayStartMs } from './model-queue.js';
import { aggregateFirstTokenBudgetMs, isInsideAggregateDispatch } from './aggregate-dispatch-context.js';
import { CatalogBackedAdapter } from './catalog-adapter.js';
/**
 * 目录读取的单账号超时（理由见 `xlh-adapter.js` 同名常量）。
 * ⚠️ 肖恩按**凭据里的 `apiBaseUrl`** 取目录，不同账号可能是不同主机 ⇒ 更需要单账号兜底。
 */
const CATALOG_FETCH_TIMEOUT_MS = 8_000;

/** 逐账号尝试的轮换上限。 */
const TOTER_MAX_ROTATE = 12;

/** 限流（429）后的冻结时长：1 小时，与 trae soft-rate / loomy rate 同档。 */
const TOTER_RATE_LIMIT_COOLDOWN_MS = 60 * 60 * 1000;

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

/**
 * 这类失败该不该给账号记**冻结**（写 `modelRateLimits`，池选号会跳过它直到解禁）。
 *
 * ## 为什么必须有（真实缺口，2026-12-03 用户报障）
 *
 * 用户原话：「它应该跟其他渠道一样，那个账号报错，换到下一个账号之后，
 * 应该会有冻结时间吧？」
 *
 * 实测确认：肖恩原本**一处** `updateModelRateLimit` 都没有（`grep` 零命中），
 * 而 loomy / trae / raccoon / zcode / qoder 等 17 家都有。
 *
 * 后果正是用户反复报的那个症状：某个号额度耗尽后，本**轮**会换到下一个号
 * （循环里 `continue` 往后试），但**下一轮又从头开始** —— 因为没有任何
 * 「这个号坏了」的事实被记下来 ⇒ 每轮都先撞一次那个坏号，白等一次往返，
 * 而且界面上永远看不到「限额重置」徽章，用户不知道它什么时候会好。
 *
 * ## 只记 quota / rate
 *
 * - `quota`（额度尽）：**UTC+8 当日 24:00** —— 肖恩的 `dailyQuota` 按自然日重置
 *   （与 loomy 同款判据，见 `loomyCooldownResetAtMs` 记录的那次 24h 滑动窗口缺陷）。
 * - `rate`（限流）：撞墙时刻 + 1 小时（频率类分钟级恢复，与 trae soft-rate 同档）。
 * - `auth` **不记**：认证失败是**账号态**而非模型冷却，写进去会把一次授权故障
 *   放大成「全池冻结」（2026-10-06 真实事故，loomy 那边有同样的守卫）。
 * - `server` **不记**：5xx 是上游抖动，不是这个号的错，记了会误伤。
 */
export function recordsToterRateLimit(kind) {
  return kind === 'quota' || kind === 'rate';
}

/** 撞墙后把冻结写到**哪一刻**（UTC 毫秒）。见 {@link recordsToterRateLimit} 的判据表。 */
export function toterCooldownResetAtMs(kind, nowMs = Date.now()) {
  return kind === 'rate' ? nowMs + TOTER_RATE_LIMIT_COOLDOWN_MS : nextUtc8DayStartMs(nowMs);
}

export class ToterAdapter extends CatalogBackedAdapter {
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
  async *stream(options) {
    const slots = await this.options.slots(options.model);
    if (slots.length === 0) {
      throw new LlmError('肖恩AI：还没有可用账号。请在 JY First! 的肖恩AI 面板添加账号（账号密码登录）。', 'MISSING_CREDENTIAL');
    }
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
    /**
     * 给**刚失败的那个号**记冻结（写 `modelRateLimits`）。
     *
     * ⚠️ 必须取**循环内当前**的 slot，不能用循环外的快照 —— 每轮换号后
     *    `slot` 已经是新的那个号了，用旧变量会把标记写到错的账号上。
     * ⚠️ 记账失败**不得**影响主流程（池不可用时只是少一层保护，不能让请求整体失败）。
     */
    const markCurrentAccount = async (slot, kind) => {
      if (!recordsToterRateLimit(kind)) return;
      const accountId = slot.accountId ?? slot.id;
      const accountPool = this.options.accountPool;
      if (typeof accountId !== 'string' || accountId === '') return;
      if (accountPool === undefined || typeof accountPool.updateModelRateLimit !== 'function') return;
      try {
        await accountPool.updateModelRateLimit(accountId, options.model, toterCooldownResetAtMs(kind));
      }
      catch (error) {
        this.options.warn?.(`[toter] 记录账号冻结失败（不影响本次请求）：${String(error?.message ?? error)}`);
      }
    };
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
        /* 真正撞墙（402 额度尽 / 429 限流）⇒ 给这个号记冻结，否则**下一轮又从头撞它一遍**。 */
        await markCurrentAccount(slot, lastFailure);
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
          /* ★ **每账号首字预算**（用户 2026-12-03 要求：「一个账号调 20 秒断了，应该继续用
             下一个账号再 20 秒，所有账号都不行才冻渠道」）。
             
             改前：这个值恒为 `TOTER_FIRST_TOKEN_TIMEOUT_MS`（120 秒），而聚合层的 20 秒
             计时器会 abort 整条流 ⇒ abort 传到本方法被判成「调用方取消」原样抛出 ⇒
             第一个号 20 秒没出字，整条渠道出局，第二个号**一次都没被尝试**。
             
             改后：聚合派发时用聚合给的每账号预算（20 秒），超时抛 `TIMEOUT` 而不是
             被当成「用户取消」⇒ 下面的 `catch` 据此换下一个账号。
             ⚠️ 直连（不在聚合派发内）时 `aggregateFirstTokenBudgetMs()` 返回
                `undefined` ⇒ 仍用本家 120 秒，行为逐字节不变。 */
          const firstTokenBudgetMs = aggregateFirstTokenBudgetMs() ?? TOTER_FIRST_TOKEN_TIMEOUT_MS;
          for await (const chunk of consumeOpenAiSse(response, { ...options.signal === undefined ? {} : { signal: options.signal } }, { label: 'toter', firstTokenTimeoutMs: firstTokenBudgetMs, chunkTimeoutMs: TOTER_CHUNK_IDLE_TIMEOUT_MS })) {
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
        return;
      }
      catch (error) {
        if (options.signal?.aborted === true || error?.name === 'AbortError') throw error;
        lastError = error;
        /* ★ **首字超时 ⇒ 换下一个账号**（用户 2026-12-03 要求）。
           
           `consumeOpenAiSse` 的首字超时会抛 `LlmError(code='TIMEOUT')`。
           改前它落进下面的 `?? 'other'` 分支 ⇒ `other` 不轮换 ⇒ 第一个号慢就整条渠道
           出局（聚合层再记 3 分钟渠道级冷却），同渠道第二个健康号**一次都没被尝试**。
           
           改后：`TIMEOUT` 归 `rate` —— 语义是「这个号这次太慢，换下一个号再给一次机会」，
           与「额度尽」一样值得换号，但**不写冻结**（`recordsToterRateLimit` 只认
           quota/rate……故这里要显式排除：慢不是账号坏了，冻它会把一个健康的号封一天）。
           ⚠️ 故下面 `markCurrentAccount` 的调用条件要单独判：TIMEOUT 时**不记账**。 */
        const isFirstTokenTimeout = error instanceof LlmError && error.code === 'TIMEOUT'
          && /first-token|首字|未出首字/.test(String(error.message ?? ''));
        if (isFirstTokenTimeout) {
          lastFailure = 'rate';
          lastError = new LlmError(`肖恩AI: 账号 ${slot.nickname ?? slot.accountId ?? ''} `
            + `首字超时（每账号预算内未出首字），换下一个账号`, 'TIMEOUT');
          // ⚠️ 不写冻结：慢不等于坏。
          continue;
        }
        /* 额度提示文案被识别出来 ⇒ 按「额度尽」处理，继续换下一个账号；
           其余错误维持既有口径（`other` 不轮换，直接留给上层）。 */
        lastFailure = (error instanceof LlmError && error.code === 'QUOTA_EXCEEDED')
          || mentionsQuotaExhausted(error?.message) ? 'quota' : 'other';
        /* ⚠️ **广告那条必须在这里记冻结**（用户 2026-12-03 报障的正是它）：
           上游额度尽回的是 **200 + 开卡文案**，不走上面 `!response.ok` 那条分支
           ⇒ 只在那儿记账的话，这种**最常见**的额度尽形态**完全没有冻结**，
           下一轮仍从它开始、再撞一次广告。 */
        await markCurrentAccount(slot, lastFailure);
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
          + `（${kindText}；本轮试过 ${triedCount} 个，候选账号共 ${totalCount} 个，可用 0 个）`,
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
