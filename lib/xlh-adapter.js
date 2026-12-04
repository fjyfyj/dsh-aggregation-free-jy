/**
 * 小力孩AI（www.ygxnhzy.cn）模型适配器：目录 + OpenAI 兼容流式推理。
 *
 * 与肖恩（toter-adapter）同构，差异：
 * - 推理 baseUrl **固定**（`https://www.ygxnhzy.cn/v1`），不在凭据里；
 * - Bearer 用**登录态 token**（2026-12-01 用户要求「能登录就直接用，别逼人贴 key」；
 *   实测登录 token 直接可推理）。**不再有 apiKey 这条路**。
 *
 * @module lib/xlh-adapter.js
 */
import { LlmError } from '@deepseek-ai/dsh-llm';
import { createModelCatalog, isCatalogFreshFor } from './model-catalog.js';
import { registerAdapterIdempotent } from './llm-register-compat.js';
import { broadcastCatalogChanged } from './catalog-broadcast.js';
import { consumeOpenAiSse, httpErrorCode, serializeMessages } from './openai-compat.js';
import { QUOTA_NOTICE_SNIFF_LIMIT, looksLikeQuotaNotice, mentionsQuotaExhausted } from './quota-notice.js';
import { XLH, XLH_STREAM_TIMEOUT_MS, XLH_FIRST_TOKEN_TIMEOUT_MS, XLH_CHUNK_IDLE_TIMEOUT_MS } from './xlh-product.js';
// ⚠️ 只需要 `forgetXlhToken`：401 时清掉「按需登录拿到的 token」缓存（见下面的 401 分支）。
import { forgetXlhToken } from './xlh-credits.js';
import { nextUtc8DayStartMs } from './model-queue.js';
import { aggregateFirstTokenBudgetMs, isInsideAggregateDispatch } from './aggregate-dispatch-context.js';
import { CatalogBackedAdapter } from './catalog-adapter.js';
/**
 * 目录读取的单账号超时。
 *
 * ⚠️ 必须显式给：目录读取发生在**模型选择**路径上，用户正在等下拉框 ——
 * 一个账号在 DNS/TCP 层挂住时不能把整批目录拖满（实测过 21 秒级别的挂起）。
 * 超时只放弃该账号，其余账号的结果照常合并。
 */
const CATALOG_FETCH_TIMEOUT_MS = 8_000;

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

/** 限流（429）后的冻结时长：1 小时，与 trae soft-rate / loomy rate / toter 同档。 */
const XLH_RATE_LIMIT_COOLDOWN_MS = 60 * 60 * 1000;

/**
 * 这类失败该不该给账号记**冻结**（写 `modelRateLimits`，池选号会跳过它直到解禁）。
 *
 * ## 为什么必须有（真实缺口，2026-12-03）
 *
 * 与肖恩（`toter-adapter.js`）**完全同型**：小力孩原先一
 * 处 `updateModelRateLimit` 都没有，而全仓有 17 个适配器都写了它。
 * 后果：本轮会换号，但**下一轮又从头撞那个坏号**，白等一次往返；
 * 界面上也永远看不到「限额重置」徽章，用户不知道它什么时候会好。
 *
 * ## 只记 quota / rate
 *
 * - `quota`（额度尽）：**UTC+8 当日 24:00** —— 小力孩的免费额度「每天 00:00 自动刷新」
 *   （见 `provider-credits.js` 里该渠道的 `claimUnavailableReason`）⇒ 按自然日重置，
 *   **不能**用滑动 24 小时：用户 23:50 用光就要白等到次日 23:50（loomy 在
 *   Gitee IKL80H 记录过的缺陷形态）。
 * - `rate`（限流）：撞墙时刻 + 1 小时。
 * - `auth` **不记**：认证失败是**账号态**而非模型冷却。⚠️ 对小力孩尤其重要 ——
 *   它的凭据是**按需登录拿的 token**，401 会被 `forgetXlhToken()` 清掉并自动重登，
 *   那是**自愈**路径；若把 401 记成冻结，反而会把一次 token 过期放大成整池封禁
 *   （2026-10-06 的真实事故形态）。
 * - `server` **不记**：5xx 是上游抖动，不是这个号的错。
 */
export function recordsXlhRateLimit(kind) {
  return kind === 'quota' || kind === 'rate';
}

/** 撞墙后把冻结写到**哪一刻**（UTC 毫秒）。见 {@link recordsXlhRateLimit} 的判据表。 */
export function xlhCooldownResetAtMs(kind, nowMs = Date.now()) {
  return kind === 'rate' ? nowMs + XLH_RATE_LIMIT_COOLDOWN_MS : nextUtc8DayStartMs(nowMs);
}

/* ⚠️ 原先有个 `parseXlhSlotCredential`（只取 apiKey），**已删除**（2026-12-01）：
   它是**死代码**（全文件只有定义、没有调用点），且它体现的正是要拆掉的那条
   「只认 apiKey」思路 —— 留着会误导后来人以为推理必须靠 key。 */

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

export class XlhAdapter extends CatalogBackedAdapter {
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
    this.product = options.product ?? XLH;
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
    return this.remoteModels ?? xlhFallbackModels();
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
      const response = await fetch(`${XLH.chatBaseUrl}${this.product.modelsPath}`, {
        headers: { authorization: `Bearer ${cred.token}`, accept: 'application/json' },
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
    return this.remoteModels ?? xlhFallbackModels();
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
      throw new LlmError('小力孩AI：还没有可用账号。请在 JY First! 的小力孩AI 面板用手机号密码登录（登录即可用，不需要 apiKey）。', 'MISSING_CREDENTIAL');
    }
    /* ⚠️ 2026-12-02 修复：与肖恩同款缺陷——原先漏下发 `tools`，模型永不调用工具。
       DSH `options.tools` = `{name,description,parameters}` ⇒ 上游 OpenAI 信封。 */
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
      // ⚠️ 必须换成上游的准确名字（见 upstreamModelIdOf 的注释）
      model: upstreamModelIdOf(options.model, this.listAllModels()),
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
     * ⚠️ 必须取**循环内当前**的 slot：换号后 `slot` 已是新的那个，用循环外的
     *    快照会把标记写到错的账号上（「用回调取当前账号会标错号」是本仓记录过的坑）。
     * ⚠️ 记账失败**不得**影响主流程（少一层保护 ≠ 整体失败）。
     */
    const markCurrentAccount = async (slot, kind) => {
      if (!recordsXlhRateLimit(kind)) return;
      const accountId = slot.accountId ?? slot.id;
      const accountPool = this.options.accountPool;
      if (typeof accountId !== 'string' || accountId === '') return;
      if (accountPool === undefined || typeof accountPool.updateModelRateLimit !== 'function') return;
      try {
        await accountPool.updateModelRateLimit(accountId, options.model, xlhCooldownResetAtMs(kind));
      }
      catch (error) {
        this.options.warn?.(`[xlh] 记录账号冻结失败（不影响本次请求）：${String(error?.message ?? error)}`);
      }
    };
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
              authorization: `Bearer ${cred.token}`,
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
        /* ⚠️⚠️ **401 时清掉登录态 token 缓存**（2026-12-01）：本适配器的凭据是
           「按需登录拿到的 token」（见 `index.ts` 的 `slots()` 与 `xlh-credits.ts`
           的 `xlhLoginToken`）。token 过期后上游回 401 ⇒ 若不清缓存，这个坏 token
           会被继续用 10 分钟 ⇒ 用户看到「明明登录了却一直 401，而且换号也没用」。
           ⇒ 清掉后下一次 `slots()` 会重新登录拿新 token（自愈）。 */
        if (response.status === 401)
          forgetXlhToken(cred?.username);
        lastError = new LlmError(`小力孩AI: HTTP ${response.status}${errorText === '' ? '' : ` — ${errorText.slice(0, 400)}`}`, response.status === 402 ? 'QUOTA_EXCEEDED' : response.status === 429 ? 'RATE_LIMIT' : response.status === 401 ? 'AUTH' : httpErrorCode(response.status), { status: response.status });
        if (!shouldRotateXlhAccount(lastFailure)) throw lastError;
        /* 真正撞墙（402 额度尽 / 429 限流）⇒ 给这个号记冻结，否则**下一轮又从头撞它一遍**。 */
        await markCurrentAccount(slot, lastFailure);
        continue;
      }
      if (response.body === null) {
        lastError = new LlmError('小力孩AI: 响应缺少 body', 'EMPTY_RESPONSE');
        lastFailure = 'other';
        continue;
      }
      try {
        /* 2026-12-02 修 M5：小力孩额度耗尽可能以 HTTP 200 + **正文**返回提示
           （`免费模型个人每日额度已用完…`），不是错误帧。原实现直接透传 ⇒ 当成模型
           回答透出、不换号、不记冷却。照搬 toter-adapter 的「首块正文嗅探」缓冲：
           嗅探期不 yield 任何帧（含 block-start），否则聚合层「已开块不得切换」
           守卫会挡掉改道；命中 looksLikeQuotaNotice 即抛 QUOTA_EXCEEDED 交给下方轮换。 */
        const sniff = { buffer: [], text: '', active: true };
        const flush = function* () {
          const pending = sniff.buffer;
          sniff.buffer = [];
          for (const buffered of pending) yield buffered;
        };
        try {
          /* ★ **每账号首字预算**（与肖恩同型，用户 2026-12-03 要求）。
             
             改前恒为 `XLH_FIRST_TOKEN_TIMEOUT_MS`（120 秒），而聚合层的 20 秒计时器会
             abort 整条流 ⇒ 第一个号 20 秒没出字，整条渠道出局，第二个号一次都没被尝试。
             改后：聚合派发时用聚合给的每账号预算；直连时 `undefined` ⇒ 仍 120 秒。 */
          const firstTokenBudgetMs = aggregateFirstTokenBudgetMs() ?? XLH_FIRST_TOKEN_TIMEOUT_MS;
          for await (const chunk of consumeOpenAiSse(response, { ...options.signal === undefined ? {} : { signal: options.signal } }, { label: 'xlh', firstTokenTimeoutMs: firstTokenBudgetMs, chunkTimeoutMs: XLH_CHUNK_IDLE_TIMEOUT_MS })) {
            if (!sniff.active) {
              yield chunk;
              continue;
            }
            sniff.buffer.push(chunk);
            if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
              sniff.text += chunk.text;
            }
            if (looksLikeQuotaNotice(sniff.text)) {
              throw new LlmError(`小力孩AI: 账号 ${slot.nickname ?? slot.accountId ?? ''} 额度已用尽`
                + '（上游返回的是额度提示文案，不是模型回答）', 'QUOTA_EXCEEDED');
            }
            // 放行条件同时看帧类型与累计正文：正文/元数据帧未到阈值继续攒；
            // 思考 / 工具调用 / block-end / finish 出现即说明是真回答，放行。
            const isTextDelta = chunk.type === 'text-delta' && typeof chunk.text === 'string';
            const metaOnly = chunk.type === 'block-start' || chunk.type === 'usage';
            if ((isTextDelta || metaOnly) && sniff.text.length < QUOTA_NOTICE_SNIFF_LIMIT) continue;
            sniff.active = false;
            yield* flush();
          }
          // 流正常结束但没到阈值：缓冲原样放行（短回答不能被吞掉）。
          if (sniff.active) {
            sniff.active = false;
            yield* flush();
          }
        }
        finally {
          // 命中额度文案而抛错时，缓冲帧一律丢弃（它们就是要被换掉的内容）。
          sniff.buffer = [];
        }
        return;
      }
      catch (error) {
        if (options.signal?.aborted === true || error?.name === 'AbortError') throw error;
        lastError = error;
        /* ★ **首字超时 ⇒ 换下一个账号**（与肖恩同型，用户 2026-12-03 要求）。
           
           `consumeOpenAiSse` 的首字超时抛 `LlmError(code='TIMEOUT')`，改前落进下面的
           `?? 'other'` ⇒ 不换号 ⇒ 第一个号慢就整条渠道出局（聚合层再记 3 分钟渠道级
           冷却），同渠道第二个健康号一次都没被尝试。
           
           ⚠️ **不写冻结**：慢不等于坏。冻它会把一个健康的号封到明晨
           （`xlhCooldownResetAtMs` 对 quota 写的是次日 0 点）。 */
        const isFirstTokenTimeout = error instanceof LlmError && error.code === 'TIMEOUT'
          && /first-token|首字|未出首字/.test(String(error.message ?? ''));
        if (isFirstTokenTimeout) {
          lastFailure = 'rate';
          lastError = new LlmError(`小力孩AI: 账号 ${slot.nickname ?? slot.accountId ?? ''} `
            + `首字超时（每账号预算内未出首字），换下一个账号`, 'TIMEOUT');
          continue;
        }
        /* ⚠️ **额度用尽也可能以「正文/错误帧」的形式到来**（用户 2026-12-01 实测）：
           小力孩回的是 `免费模型个人每日额度已用完(510万/500万 tokens)…`，不是 402。
           若这里一律记 `other`，两个号都额度尽时最外层会抛一条**没有 code** 的错误，
           聚合层的「所有账号都坏了 ⇒ 记 60 分钟渠道冷却」判据认不出来
           ⇒ 每一轮请求都先撞一次这个死渠道（用户看到的就是「跳来跳去、白等一轮」）。
           识别成 quota 后：本方法会换下一个号，全都失败时抛「所有账号均不可用」，
           聚合层据此记渠道冷却，下一轮直接跳过。 */
        // M5：嗅探抛出的 LlmError(code=QUOTA_EXCEEDED) 文案不含「额度已用完」宽松词形
        // 时也必须归 quota（与 toter 同判据）。
        lastFailure = (error instanceof LlmError && error.code === 'QUOTA_EXCEEDED')
          || mentionsQuotaExhausted(error?.message) ? 'quota' : 'other';
        /* ⚠️ **额度提示文案那条必须在这里记冻结**：上游额度尽回的是
           **200 + 正文提示**，不走上面 `!response.ok` 分支 ⇒ 只在那儿记账的话，
           这种形态**完全没有冻结**，下一轮仍从它开始、再撞一次（与肖恩同型）。 */
        await markCurrentAccount(slot, lastFailure);
      }
    }
    if (lastError !== undefined) {
      if (lastFailure === 'quota' || lastFailure === 'rate' || lastFailure === 'auth' || lastFailure === 'server') {
        const code = lastFailure === 'rate' ? 'RATE_LIMIT' : lastFailure === 'auth' ? 'AUTH' : lastFailure === 'server' ? 'SERVER' : 'QUOTA_EXCEEDED';
        /* 与肖恩同款：说出「试过几个 / 本轮可用几个」，用户才能核对。
           ⚠️⚠️ **`所有账号` 四字必须逐字保留**：聚合层的
              `saysAllAccountsUnavailable()` 靠它（及「均不可用」）判渠道级冷却，
              改掉措辞会让每轮重撞失败候选（2026-12-01 实测过的形态）。 */
        const kindText = lastFailure === 'quota' ? '额度用尽'
          : lastFailure === 'rate' ? '被限流'
            : lastFailure === 'auth' ? '鉴权失效' : '上游故障';
        throw new LlmError(`小力孩AI: 模型 ${options.model} 所有账号均不可用`
          + `（${kindText}；本轮试过 ${tried.size} 个，候选账号共 ${slots.length} 个，可用 0 个）`,
        code, lastStatus === 0 ? {} : { status: lastStatus });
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
