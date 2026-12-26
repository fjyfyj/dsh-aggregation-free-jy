/**
 * 聚合 provider：**一个规范模型名，多渠道候选**，按临期积分自动选渠道。
 *
 * ## 与 `jet-hub-auto` 的分工
 *
 * | | `jet-hub-auto/auto` | `aggregate/auto` | `aggregate/<规范模型>` |
 * |---|---|---|---|
 * | 候选来源 | 5 个渠道的所有模型 | 所有渠道的所有模型 | **该虚拟模型**的候选表 |
 * | 渠道内选模型 | 按倍率挑最便宜 | 同左 | 固定 realId，无选择 |
 * | 用途 | 不挑模型，谁临期烧谁 | 同左 | 锁定模型质量，渠道间轮询 |
 *
 * 两者**共用** `aggregate-core` 的排序与哨兵口径（见该模块头：两份实现必然漂移）。
 *
 * ## 目录是**动态**的
 *
 * 虚拟模型表由各渠道的**当前**目录推导（`buildVirtualModels`）⇒ 用户新增/关闭
 * 渠道模型后，下次 `listModels` 自动反映，无需重启。⚠️ 故**不缓存**目录，
 * 只缓存「一次选型」的结果（见 {@link AggregateAdapterOptions.ttlMs}）。
 *
 * ## DSH 的两条硬约束（违反即报错）
 *
 * 1. `listModels` 每条必须 `provider === 注册路由`、id/name 非空且**id 不重复**
 *    （否则 `INVALID_CATALOG`）；
 * 2. `resolveModel` 返回的 `provider`/`id` 必须与请求**逐字相符**
 *    （否则 `INVALID_MODEL_INFO`）—— 这是「多虚拟模型」必须按入参回填的原因。
 *
 * @module src/aggregate-adapter.ts
 */
// ⚠️ `contentHasImage` 是**值导入**（`auto-adapter.ts` 同款）：带图判定必须与宿主
// capability 判据**同一函数**（它含 tool-result 递归），自己写一遍必然漂移。
import { join } from 'node:path';
import { LlmAdapter, LlmError, ProviderRequestId, ReasoningEffortId, contentHasImage } from '@deepseek-ai/dsh-llm';
import { createComboStore, advanceLock } from './combo-store.js';
import { applyCooldown, failureKindOf, isCoolingDown, noteFailure, noteSuccess } from './failure-memory.js';
/* ⚠️ 「收下请求却零输出」的判据与目标级冷却（**唯一权威**在 zero-output-guard.js，
   与 auto-adapter.js 共用同一份实现）。本适配器此前**完全没接**这套守卫 ⇒
   上游返回 `finish_reason=length` + 零正文时既不换候选也不记冷却，用户只看到一条空回复。 */
import { emptyZeroOutputProbe, isTargetCoolingDown, isZeroOutputWallHit, noteChunk, noteTargetCooldown, noteZeroOutputHit } from './zero-output-guard.js';
import { bindAggregateDispatch } from './aggregate-dispatch-context.js';
import { setAccountPolicyForRoute } from './account-lock-policy.js';
import { DispatchTracer, TRACE_FILE } from './dispatch-trace.js';
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';
// ⚠️ `NEVER` / `UNUSABLE` **必须**从这里导入（Task 3 的共享底座）。它们从不在
// `auto-adapter.ts` 里 `export` —— 从那里导入会编译失败（Task 3 复审已确认）。
// ⚠️ `ExpiryProbe` 也在这里：它是**纯类型**，而 `aggregate-expiry.ts`（探针实现）
// 与 `auto-adapter.ts` 都要引用它 ⇒ 放底座才能让两者都依赖底座而**不互相依赖**。
// ⚠️ `resolveCandidateGate` / `CandidateGate` 也在这里：三态判据**只留这一份实现**
//（面板渲染、选型报价、建池过滤都读它的结果，客户端读宿主下发的 `state`）。
import { NEVER, UNUSABLE, pickDiversified, priceFactorFromName, rankCandidates, } from './aggregate-core.js';
import { CANONICAL_REASONING_EFFORTS, translateReasoningEffort } from './reasoning-ladder.js';
// ⚠️ 用户「模型参数」覆盖的**修订号**：它一变，本适配器那几张派生缓存就得清
//    （能力 / 窗口 / 候选序都可能是按**旧参数**算出来的）。见 {@link overridesRevision}。
import { overridesRevision } from './model-overrides.js';
import { registerAdapterIdempotent } from './llm-register-compat.js';
// ⚠️ 目录落地的**广播**也只留一份实现（`catalog-broadcast.ts`）：12 家适配器都由
//    `registerXxxLlm` 把 `broadcastCatalogChanged(ctx)` 注入成 `onCatalogLoaded`。
//    本适配器原先**完全没有**广播 ⇒ 后台那一轮无论多久落地，客户端都不会自动重读
//    （它在 `status === 'ready'` 时短路，只认这四个宿主事件）⇒ 用户必须自己再开一次
//    选择器才能看到虚拟模型。见 {@link AggregateAdapter.onCatalogLanded}。
import { broadcastCatalogChanged } from './catalog-broadcast.js';
// ⚠️ 「目录够不够新」只留**一份实现**（`model-catalog.ts` 的 `isCatalogFresh`）。
//    本文件原先自己内联 `now - this.catalogAt < ttl`，与 9 个适配器里的同一判据
//    构成「同一语义两套判据」（仓库红线，`docs/agent-notes/misc.md`）。
import { isCatalogFreshFor } from './model-catalog.js';
// ⚠️ 只导入**常量**（不导入 `createExpiryProbe`）⇒ 依赖方向仍是
// `aggregate-adapter → aggregate-expiry → aggregate-core`，无环。
import { WIRED_EXPIRY_PROVIDERS } from './aggregate-expiry.js';
/** 注册到 `ctx.llm` 的路由，也是 `providerInfo().id`（DSH 校验二者相等）。 */
export const AGGREGATE_PROVIDER = 'aggregate';
/**
 * 历史「聚合 auto」的模型 id（`aggregate/auto`）—— 只有它的候选池是**全渠道巨池**，
 * 也就是唯一需要「一家不许吃光」分散护栏的分支（见 {@link pickDiversified}）。
 *
 * ⚠️ **2026-11-22 现状：本目录不再产出这个 id**。聚合已经收敛成「用户手搭链路」
 *    这一种路由形态（`combo-store` 的 id 恒为 `combo:` 前缀）⇒ `candidatesFor`
 *    在现装配下收不到 `model === 'auto'`，`listModels` 也只播报链路。
 *    保留该常量与派发路径里的判据，是为了全渠道巨池（2026-11-14 NAS 故障的现场）
 *    回来或被复用时不必再改一次派发路径 —— 而不是在声称「现在有 auto 模型」。
 */
export const AGGREGATE_AUTO_MODEL = 'auto';
/**
 * 临期探针的类型 `ExpiryProbe` 定义在 **`aggregate-core.ts`**（纯类型、零 IO）——
 * 实现是 `aggregate-expiry.ts` 的 `createExpiryProbe`，`auto-adapter.ts` 的
 * `expiryOf` 也复用它（薄委托）。
 *
 * ⚠️ **未接入的 provider 必须返回 `UNUSABLE`** —— 返回 `NEVER` 会让一个我们对其
 * 余额一无所知的渠道以「永久积分」身份参与轮换（见 `aggregate-expiry.ts` 的
 * 逐渠道判据表与长注释）。
 */
/** 聚合层的选型缓存时长（与 auto 同量级）。 */
export const AGGREGATE_TTL_MS = 60_000;
/**
 * 「这个成员在这一链路里轮不到它」——**与冷却无关**的那几种原因的中文标签。
 *
 * ## 为什么需要这张表（用户 2026-12-14 要求）
 *
 * 冷却表（失败 / 零输出 / 首字超时 / 软降级）只覆盖「叫过它、它答坏了」这一类。
 * 而链路里最常见的「用不了」恰恰**不是**冷却：渠道被关、模型被关、没配账号、
 * 额度查不出来、额度用完、只烧临期把永久额度剔掉了。
 *
 * 这些原因 `candidatesFor` 早就逐条记在 `rejectedWhy` 里（→ `candidateAudit`），
 * 但只有「候选全空」报错时才被读。诊断面板因此对它们**完全哑** —— 而用户要的是
 * 「还没开始用就能看出这条链路里哪些是摆设」。
 *
 * ## ⚠️ 表里的每一个 key 都必须真的会出现在 `rejectedWhy` 里
 *
 * 多写一个不存在的 kind 不会报错，只会让面板永远少一行 —— 所以
 * `tools/verify/order-lists-unavailable.mjs` 反过来查：`candidatesFor` 里所有
 * `rejectedWhy.set(..., { kind: 'X' })` 的 X 都要在这张表里，不许漏。
 */
export const ORDER_UNAVAILABLE_LABELS = {
    'channel-closed': '渠道已关闭',
    'no-account': '没有可用账号',
    /* ⚠️ 语义必须与 `rejectedWhy` 的 `no-balance` 一致（2026-12-17 修）：
       旧文案写「查不到额度（可能已用尽）」，与同文件报错文案
       「额度已确认用尽（余额为 0）」**正好相反**。现在统一为：
       - `no-balance` = 探针确认没有可用额度（exhausted）
       - `balance-unknown` = 查不到（超时/网络/凭据不可用），**不是**额度用尽 */
    'no-balance': '额度已确认用尽（余额为 0）',
    'balance-unknown': '余额查不到（不是额度用尽）',
    /* 2026-12-20：查不到时改为**降级放行**（排最后），不再是「剔除」。
       面板上要能看出「这家这一轮是猜的」，所以单独一个 kind。 */
    'balance-downgraded': '余额查不到，已降级排在最后',
    'zero-output': '零输出冷却',
    'first-token': '首字超时冷却',
    'cooldown': '失败冷却',
};
/** 目录推导的缓存时长。
 *
 * ⚠️ **必须有这个缓存**：`refreshCatalog` 要向**每一个**渠道调 `listModels`，
 * 而其中数家会**发网络请求**取远端目录（buddy / workbuddy / lobsterai / trae /
 * cline / zcode）。而模型选择器会频繁问目录 ⇒ 没有缓存时，每打开一次选择器都会
 * 扇出十几次上游请求。
 *
 * ⚠️ 但**不能缓存太久**：用户新增/关闭渠道模型后，聚合目录要跟着变（这正是
 * 「目录是动态的」那条设计）。60 秒与各家自己的目录缓存同量级。
 */
export const AGGREGATE_CATALOG_TTL_MS = 60_000;
/**
 * 后台那一轮目录刷新的**放弃等待**预算（毫秒）。
 *
 * ## ⚠️⚠️ 为什么必须有它（`catalogRefreshInFlight` 的单向门，2026-10-18 复审实测）
 *
 * `startBackgroundCatalogRefresh` 的单飞标记只在 `.finally` 里清 —— 那假设了
 * 「一轮刷新**总会结束**」。而上游会**永不 resolve**（实测：`loomy` 的目录读取
 * 卡住时 `ctx.llm.listModels` 既不 resolve 也不 reject）⇒ `.finally` 永不执行
 * ⇒ 标记永不清 ⇒ 此后**所有** `listModels` 都不再起后台刷新 ⇒ 目录**永久冻在
 * 冷帧**，且**零报错**（单向门形态）。
 *
 * ⚠️ 修的必须是「**放弃等待**」而不是「取消」：`LlmRuntime.listModels(provider)`
 * **只接受一个参数、没有 signal 通道**（`dsh-llm/lib/index.js` 的
 * `async listModels(provider)`）⇒ 正在挂住的那次读取**无法中断**，`AbortSignal`
 * 对它无效（`throwIfAborted` 只能在它**返回之后**生效）。故用
 * {@link withBackgroundDeadline}：到点就 reject、清标记、**保留旧目录**，
 * 被放弃的那一轮若日后真的落地，仍会正常写入并广播（不丢结果）。
 *
 * ⚠️ 取值与目录 TTL 同量级（60 秒）：正常一轮刷新的实测最坏值是 7 秒级
 * （`provider=aggregate` 逐渠道读取之和），60 秒足够宽；而它同时是
 * 「上游挂死后，用户最多等多久才能再触发一次后台读取」。
 */
export const AGGREGATE_BACKGROUND_REFRESH_TIMEOUT_MS = 60_000;
/**
 * 发完一条消息后，**多久做一次后台预热**（毫秒）。
 *
 * ## 为什么需要（用户 2026-12-07 报障：「发消息卡十几二十秒，能不能预先把准备做好」）
 *
 * 实测：冷启发一条 = **3.98 秒**（准备阶段依次做目录读取 → 模型元数据 → 临期探测），
 * 热路径只 **0.65 秒**。差别全在缓存：`choiceCache` TTL 60 秒、临期探测缓存 60 秒、
 * 能力缓存 30 分钟 —— 缓存一过期，下一次发消息就得重做一遍准备。
 *
 * ⇒ 发完一条后，在用户**打字 / 读回复**的这段时间里把准备重做一遍，下次发消息
 *   命中热缓存。
 *
 * ## ⚠️ 为什么是 45 秒，且**只做一次**
 *
 * 缓存 TTL 是 60 秒 ⇒ 预热必须落在 60 秒之前才有意义。45 秒留 15 秒余量，
 * 覆盖「用户看完回复再打一句」这段最常见的间隙。
 *
 * **只做一次**（不在每次预热后再排一次）是刻意的：临期探测会真的打上游余额接口，
 * 周期跑就等于常驻压力。用户此前已被上游「拉爆」限过登录，这里宁可少预热，
 * 也不能把上游当免费资源刷 —— 每条消息最多多花一轮探测，是有界的。
 * 更长的间隙（超过约 105 秒）仍会走冷路径，那一秒多的代价换上游安稳是值的。
 */
export const PREPARE_PREWARM_DELAY_MS = 45_000;
/**
 * **单个候选**能力解析（`resolveModelInfo`）的超时预算（毫秒）。
 *
 * ## ⚠️⚠️ 为什么必须逐候选设预算（用户报障 2026-10-20 实测）
 *
 * 报障现象：`aggregate/deepseek-v4-1-flash` 有 **21%** 的请求在**到达上游之前**
 * 就等了 55–239 秒（同模型**直连** workbuddy 只有 1%）。用严格一对一配对测得：
 *
 * ```
 * aggregate/deepseek-v4-1-flash   n=336  中位=60.3s  p90=83.0s  ≥55s=231 (68.5%)
 * workbuddy/deepseek-v4.1-flash   n=265  中位= 0.8s  p90= 1.1s  ≥55s=  0 ( 0.0%)
 * ```
 *
 * 根因不是余额折算（43 个账号全串行实测 11.2 秒）、不是目录刷新（20 分钟 TTL），
 * 而是**候选池里只要有一个渠道的 `resolveModelInfo` 会挂住/失败**，就每轮都要
 * 重新等它一次 —— 因为失败结果不进 `capabilityCache`（见那里的注释），而
 * `contextWindowFor` 又要求「全部候选都成功」才记忆化（见那里的注释）。
 *
 * 实测复现（`autoclaw` 的目录端点在 DNS/TCP 层 ETIMEDOUT，`AbortController`
 * 管不到它自己的 8 秒 timer）：
 * ```
 * 第1次 prepareCall = 16015 ms   第2次 = 8001 ms   第3次 = 8009 ms
 * contextWindowCache 命中? ★否 —— 永不记忆化
 * ```
 * 而 `buildModelCatalog` 会对目录里**每个虚拟模型**各调一次 `resolveModelInfo`
 * ⇒ 1/5/10 个虚拟模型 = 508/2551/5102 ms，**严格线性放大**。
 *
 * ## 为什么是 3 秒
 *
 * 各渠道的 `resolveModelInfo` 绝大多数是**纯本地查表**（`createModelCatalog` 的
 * `loadCatalog`，实测 1–17ms）；只有少数会在目录未就绪时真发网络，正常也在
 * 100–800ms 量级。3 秒是「健康路径的 3–30 倍余量、坏候选的 1/7」——
 * 既不会误伤慢但正常的渠道，也不会让一个挂住的候选吃掉整轮预算。
 *
 * ⚠️ **超时不等于取消**：这里放弃的只是一次**能力元数据**解析（窗口/档位/图片），
 * 不涉及用户请求本身。放弃后按保守方向回落（无档位 / 不支持图片 / 无窗口），
 * 由 {@link AGGREGATE_FALLBACK_CONTEXT_WINDOW} 兜住窗口，行为与「解析失败」完全一致。
 */
export const AGGREGATE_CAPABILITY_TIMEOUT_MS = 3_000;

/**
 * 「哪些模型免费」这份判定的缓存有效期（毫秒）。
 *
 * 取 10 分钟：比目录 TTL（`AGGREGATE_CATALOG_TTL_MS` = 60 秒）长，比各渠道自己的
 * 目录刷新周期（20 分钟）短一半 —— 上游改了免费活动最迟 10 分钟就纠正过来，
 * 而一次派发里同一渠道只问一遍。
 */
export const AGGREGATE_FREE_CACHE_TTL_MS = 600_000;
/**
 * 读一次渠道目录以判定免费模型的**独立预算**（毫秒）。
 *
 * ⚠️ 为什么需要：宿主 `listModels` 有「既不 resolve 也不 reject」的挂住史
 * （见 `withPrepareDeadline` 的注释）。免费判定是为了排序，**不能**因为它
 * 把整轮派发拖住 ⇒ 2 秒拿不到就按「这轮不优先免费」继续。
 * 取 2 秒而不是 3 秒（能力解析那个值）：它比能力解析更不关键。
 */
export const AGGREGATE_FREE_LOOKUP_TIMEOUT_MS = 2_000;
/**
 * 「首字超时」换走后的**目标级冷却**时长：3 分钟。
 *
 * ## 为什么需要这张表（用户 2026-12-01 报障）
 *
 * 首字超时（{@link firstTokenTimeoutMs}）本身只是「本次不等了」，**没有任何记忆**：
 * 一个恒慢的渠道会在**每一轮**都被首发、每轮都白等满 20 秒才换走。8 步的链路
 * 最坏要 140 秒才开始出字 —— 用户设超时是为了不卡，结果卡在超时上。
 *
 * ## 为什么是 3 分钟而不是零输出的 10 分钟
 *
 * `ZERO_OUTPUT_COOLDOWN_MS`（10 分钟）记的是**确定性**事实：那条链路的 `max_tokens`
 * 与之不匹配，几分钟内不会自己好。首字超时多半是**抖动**（高峰期排队、单次
 * 上游打嗝）—— 10 分钟会把一个整体健康、只是偶尔慢的渠道封太久。3 分钟足以
 * 覆盖「同一段对话里连续几次重试都撞上」，又短到用户几乎无感。
 *
 * ⚠️ 与零输出冷却**共用同一套判定原语**（`isTargetCoolingDown` / `noteTargetCooldown`），
 * 但**各自一张表**：那张表的报错文案说的是「收下请求却零输出被临时冷却」，
 * 两者混在一张表里会让文案对超时说假话。
 */
export const AGGREGATE_FIRST_TOKEN_COOLDOWN_MS = 3 * 60_000;
/**
 * 「余额查不到」（`balance-unknown`）在聚合层的处置口径。
 *
 * ## 为什么需要它（用户 2026-12-20 报障）
 *
 * > 「通常是在我关手机的时候，但是我关手机了，它应该还是可以正常运行才对，
 * >   DSH 都在正常运行」
 * > 报错：整条链路的候选全是「余额查不到（探针超时或上游未返回余额）」
 *
 * 手机锁屏后 Android 限后台联网 ⇒ 8 秒探针预算内没有任何渠道返回
 *（`EXPIRY_PROBE_BUDGET_MS`）⇒ 全部 `UNUSABLE` ⇒ 候选表空 ⇒ 整条链路一瞬间不可用，
 * 且 `UNUSABLE` 还会被缓存 60 秒（`EXPIRY_CACHE_TTL_MS`）。
 *
 * ## 两个取值
 *
 * | 值 | 行为 |
 * |---|---|
 * | `'downgrade'`（默认） | 折算成 `NEVER`：**仍可当选、排最后**。探针正常的渠道照旧按临期升序优先 |
 * | `'reject'` | 老行为：直接剔除（`UNUSABLE`） |
 *
 * ## 为什么默认降级才是对的
 *
 * 「查不到」既不等于「用尽」（`exhausted`），也不等于「没账号」（`no-account`）——
 * 那两种是**确定事实**，仍然剔除。把「不知道」当硬拒绝，等于让一次锁屏 / 一次
 * 网关抖动把整条链路打掉，代价远大于收益。这与 `buddy-balance-selector.js` 在
 * 2026-11-04 修过的是同一个语义问题（那里同样选择「未知时降级放行」）。
 *
 * ⚠️ 可用环境变量 `DSH_AGGREGATE_EXPIRY_UNKNOWN` 临时切回 `reject` 做对照实验。
 */
export const EXPIRY_UNKNOWN_POLICY = (() => {
    const raw = (process.env.DSH_AGGREGATE_EXPIRY_UNKNOWN ?? '').trim().toLowerCase();
    return raw === 'reject' ? 'reject' : 'downgrade';
})();
/**
 * 外层安全网的额外余量（毫秒）：聚合层的首字计时器 = `每账号预算 × 账号数 + 本值`。
 *
 * ## 为什么外层还要有计时器（用户 2026-12-03 报障后的分层结论）
 *
 * 需求是「一个账号 20 秒没出字就换下一个账号，账号都试完才冻渠道」。而
 * **账号只有适配器认识**（聚合层 `candidatesFor` 只产出 `provider + model`），
 * 故计时必须下推到适配器（见 `aggregate-dispatch-context.js` 的
 * `aggregateFirstTokenBudgetMs`）。
 *
 * 但**下推之后外层不能完全不管**：适配器可能①不认这个预算（第三方/未来新增渠道）、
 * ②内部卡在不响应 `AbortSignal` 的 `reader.read()` 上（本仓库实测过：
 * loomy 的目录读取会「既不 resolve 也不 reject」）。⇒ 外层保留一个
 * **比内层总预算更长**的计时器当安全网。
 *
 * ## 取值
 *
 * 余量只需覆盖「换号之间的本地开销」：每号一次账号池查询（纯内存）+ 一次凭据
 * resolve。账号上限见各家的 `*_MAX_ROTATE`（最大 12，`toter` / `xlh`），
 * 取 5 秒足够且不会让用户在一个死渠道上多等。
 *
 * ⚠️ **不能用「账号数的准确值」算外层**：聚合层拿不到账号数（那正是它下推预算的
 * 原因）。用**保守上界**：`MAX_ACCOUNTS_ASSUMED`。
 */
export const FIRST_TOKEN_OUTER_SLACK_MS = 5_000;
/**
 * 外层安全网按「假设最多几个账号」放大预算。
 *
 * ⚠️ 取值理由（别改成 1）：改成 1 就等于把外层退化回「整渠道只有一个窗口」——
 *    那正是本次要修的缺陷；而取太大（如 64）会让一个真正卡死的渠道把用户拖很久。
 *    12 与各适配器的 `*_MAX_ROTATE` 上界一致（`toter` / `xlh` 都是 12）。
 */
export const MAX_ACCOUNTS_ASSUMED = 12;
/**
 * 「临时故障软降级」的窗口（毫秒）：撞过临时故障的候选在这段时间内**排到队尾**。
 *
 * ## 为什么需要（真实故障，2026-12-03 用户报障）
 *
 * 13:46:04 那次：toter / raccoon / 两个 loomy 接连失败，8 个候选全空；
 * 宿主按 `SERVER` 重试 5 次（`DEFAULT_RETRYABLE_CODES` 含 SERVER），而
 * **临时故障不进任何冷却表** —— `failureKindOf('SERVER')` 返回 `null`，
 * `failureMemory` / `zeroOutputCooldowns` / `firstTokenCooldowns` 都不写
 * ⇒ 每次重试聚合层都从**同一张候选序**的**同一个首位**开始 ⇒ 5 次全撞同一个
 * 正回 503 的 loomy，用户看到「5 轮白等然后整轮失败」。
 *
 * ## 用户的要求（原话）
 *
 * > 「记得不重排到首位也不要给它写死，可能过个五六分钟它又恢复了呢，
 * >   所以说不要一次不响应，重试，然后就给它彻底禁了。就正常把它往后排就行。」
 *
 * ⇒ 本表**只影响排序**，不参与「可用/不可用」判定：
 * - 不写 `failureMemory`（对 `rankCandidates` 的 `UNUSABLE` 折算**零影响**）
 * - 命中窗口内的候选**照样是候选**，只是排在没撞过的那些**后面**
 * - 窗口一过自动恢复原来的临期序 —— 这就是「过五六分钟它又好了」的实现
 *
 * ## 为什么是 6 分钟
 *
 * 取值对着用户的「五六分钟」：足够覆盖一次用户可见的重试连撞窗口
 * （宿主 5 次重试、退避上限 10 秒），又短到上游抖动恢复后**不会多耽误一轮**。
 * ⚠️ 比 `AGGREGATE_FIRST_TOKEN_COOLDOWN_MS`（3 分钟）长：那条是「真的慢」，
 *    本表是「真的报错了」，后者恢复得通常更慢一点（503 常常带着上游维护窗口）。
 */
export const TRANSIENT_DEMOTION_TTL_MS = 6 * 60_000;
/**
 * 「这一轮其实什么都没答」的错误标记。
 *
 * ## 为什么需要它（真实缺陷，2026-12-01 实测）
 *
 * 上游可以回一整轮**合法的空回答**：`block-start → block-end(text:'') → finish{stop}`。
 * 这种帧里 `emitted` 会因为 `block-end`（`isVisibleContent` 认为它算可见内容）置真，
 * 于是现有的两道守卫都会**放过它**：
 * - `if (emitted)` ⇒ 走「续写改道」，但草稿为空 ⇒ 直接抛给用户；
 * - `if (openedBlocks.size > 0 && !timedOut)` ⇒ 「已开块不得切换」⇒ 也抛给用户。
 *
 * 结果就是用户看到**一条空白回复**，而链路上其它候选全都活着（实测复现：
 * 首选回空壳、次选能正常回答，最终输出为空）。
 *
 * ⇒ 用这个 WeakSet 标记「这是空回答失败」，让 `catch` 里那两道守卫为它放行。
 * 用 WeakSet 而不是给 `LlmError` 挂字段：`LlmError` 的构造函数会校验附加字段，
 * 随手挂属性在冻结/校验实现下会抛错，反而丢掉原始失败。
 */
const emptyAnswerErrors = new WeakSet();
/**
 * **失败**的能力解析结果的缓存时长（毫秒），远小于目录 TTL（60 秒）。
 *
 * ## ⚠️⚠️ 这是「不缓存失败」与「每轮重试坏候选」之间的折中
 *
 * `capabilityCache` 的注释明确禁止把失败缓存 60 秒 —— 那会把**瞬时**故障
 * 固化成单向门（`AGENTS.md` 反复记录的缺陷形态）。但「完全不缓存」在候选池里
 * 存在**持续**故障的渠道时走向另一个极端：每一轮请求、每一次目录构建都要
 * 重新等它超时（实测 8–21 秒 × 每轮）。
 *
 * ⇒ 取 30 秒：比一次用户交互长（同轮内的多次 `capabilityOf` 调用全部命中缓存，
 * `buildModelCatalog` 的线性放大随之消失），又比目录 TTL 短一半（上游恢复后
 * 最迟 30 秒自动重试成功，不需要重启插件）。
 *
 * ⚠️ **恢复即清**：解析成功时立刻 `delete` 该键的失败记录，不必等 TTL 到期。
 */
export const AGGREGATE_CAPABILITY_FAILURE_TTL_MS = 30_000;
/**
 * **派发准备阶段**的看门狗（用户报障 2026-12-05：「卡了我 10 分钟，一个字没吐出来」）。
 *
 * ## 它守的是什么
 *
 * 会话日志里那两轮的形态是 `assistant/attempt { stream: [] }` + 用户手动 `aborted`：
 * 整整 674 秒**一个 chunk 都没有**，也没有任何错误事件。而这条链路
 * （`combo:deepseek-4-1-flash`，8 级兜底、首字预算 20 秒）若走的是正常派发，
 * 最坏 160 秒也该报「候选全空」。
 *
 * ⇒ 说明请求**根本没进到任何渠道**，卡在派发之前的三个异步步骤上：
 * `ensureCatalog()`（目录）、`resolveModel()`（元数据）、`candidatesFor()`（候选序）。
 * 这三步原先**都没有超时**。宿主已知有「`listModels` 既不 resolve 也不 reject」的
 * 挂死形态（见 {@link catalogForListModels} 的相关注释），撞上它就只能干等。
 *
 * ## 为什么是 45 秒
 *
 * - 正常路径实测：热目录 ≈ 0 ms，冷目录一次全渠道读取 5~8 s，最慢单渠道 30 s 级；
 * - 首字预算是 20 秒（链路默认），准备阶段该比「等一个字」更快给结论；
 * - 45 秒 = 冷启动最坏值（30 s）+ 余量，正常用户不会看到它。
 *
 * 超时**不静默**：抛 `TIMEOUT` 并说明卡在哪一步，比十分钟空白有用得多。
 * 可用 `DSH_AGGREGATE_PREPARE_TIMEOUT_MS` 覆盖（0 或非法值 ⇒ 回到默认）。
 */
export const AGGREGATE_PREPARE_TIMEOUT_MS = 45_000;

/** `combo:` 前缀（与 `combo-store.js` 的 `COMBO_PREFIX` 逐字同源）。 */
const COMBO_ID_PREFIX = 'combo:';

/**
 * **模型 id → 展示名的排版兜底**（不查目录，纯字符串处理）。
 *
 * 用于**冷帧**（目录还没落地、拿不到用户起的名字）：`combo:deepseek-4-1-flash`
 * → `Deepseek 4 1 Flash`。
 *
 * ⚠️ 这不是「猜名字」：它只是把 id 排版成人话，不声称任何渠道/能力信息。
 * ⚠️ 必须与 `combo-store.js` 的缺省 name 规则**一致**（那里是
 *   `id.slice(COMBO_PREFIX.length)`）—— 两处不一致就会出现「同一模型两个名字」，
 *   而那正是本函数要修的报障。
 */
export function comboNameFromId(id) {
    const raw = String(id ?? '');
    const bare = raw.startsWith(COMBO_ID_PREFIX) ? raw.slice(COMBO_ID_PREFIX.length) : raw;
    if (bare === '') return raw;
    return bare
        .split(/[-_]+/)
        .filter((part) => part !== '')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

export function aggregatePrepareTimeoutMs() {
    const raw = Number(process.env.DSH_AGGREGATE_PREPARE_TIMEOUT_MS);
    return Number.isFinite(raw) && raw > 0 ? raw : AGGREGATE_PREPARE_TIMEOUT_MS;
}

/**
 * 给一个 promise 套上硬期限。
 *
 * ⚠️ **只放弃等待，不取消底层工作**（与 `catalogForListModels` 的后台刷新同一取舍）：
 * 底层可能是一个不可中断的 `listModels`，给它传 signal 也停不下来。这里只保证
 * **调用方**不再被它拖住。
 *
 * ⚠️ 超时后底层那次的 rejection **已被 `Promise.race` 接管**，不会变成
 * unhandledRejection（`race` 会给所有参赛 promise 挂 handler）。
 *
 * @param {Promise<unknown>} promise 被等待的工作
 * @param {number} ms 期限
 * @param {string} stage 阶段名（写进报错与日志）
 * @param {string} model 本次模型 id（写进报错，便于对上是哪条链路）
 */
export function withPrepareDeadline(promise, ms, stage, model) {
    let timer;
    const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => {
            reject(new LlmError(`aggregate: 派发准备阶段卡住了 —— 「${model}」在「${stage}」这一步等了 `
                + `${Math.round(ms / 1000)} 秒还没有结果，本次请求已放弃（不是模型没回答，是请求没能发出去）。`
                + '常见原因：目录读取（listModels）挂住、账号池读盘/读凭据阻塞。'
                + '重发一次通常就好；反复出现就重启引擎。', 'TIMEOUT'));
        }, ms);
        /* ⚠️ **不要 `unref()`**（2026-12-05 实测踩到）：本函数唯一被等的东西可能就是
           一个「永不 settle」的 promise，它不撑事件循环；定时器一旦 unref，进程会
           在期限内直接退出，`race` 永远不 settle ⇒ 调用方挂在 `await` 上（表现为
           `unsettled top-level await`）。
           不留定时器也不影响进程退出：`.finally` 一定 clearTimeout，正常路径毫秒级清掉。 */
    });
    return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}


/**
 * **成功**的能力解析结果的缓存时长（毫秒）。
 *
 * ⚠️ 2026-11-30 巡查发现：`capabilityCache` **没有 TTL**，只在 `refreshCatalog` 与
 * `syncOverridesRevision` 时清空 ⇒ 上游能力变化后，聚合层一直用旧值（识图 / 档位 / 窗口
 * 都可能是过期的），且**完全静默**。
 *
 * 取 30 分钟：足够覆盖一次会话内的热路径（不必每轮重探上游），又能在上游调整后
 * 最迟 30 分钟自我纠正。**不要**设成与失败缓存同量级（30 秒）——那会让每次请求都重探，
 * 等于没有缓存。
 *
 * ⚠️ 可通过 `options.capabilityTtlMs` 覆盖（测试里想模拟过期时用得到）。
 */
export const AGGREGATE_CAPABILITY_TTL_MS = 30 * 60_000;
/**
 * **退化**的窗口判决（有候选没解析成功）的缓存时长（毫秒）。
 *
 * ## ⚠️⚠️ 为什么退化判决也必须记忆化（用户报障 2026-10-20 实测）
 *
 * 原实现是「只有**每一个**候选都解析成功时才记忆化」（见
 * {@link AggregateAdapter.contextWindowFor} 的长注释）。那条判据的**动机是对的**
 * （不能把瞬时故障固化成 60 秒的单向门），但**手段过强**：
 *
 * ```
 * 第1次 prepareCall = 16015 ms   第2次 = 8001 ms   第3次 = 8009 ms
 * contextWindowCache 命中? ★否 —— 永不记忆化
 * ```
 *
 * 候选池里只要有一个渠道持续故障，该虚拟模型的窗口声明就**永不进缓存** ⇒
 * 每一轮请求、每一次 `buildModelCatalog` 都要把全部候选重新解析一遍。
 *
 * ⇒ 改为「退化判决也记忆化，但只记 30 秒」：既不再每轮重试，又比目录 TTL
 * （60 秒）短一半 —— 上游恢复后最迟 30 秒自动拿到完整判决，不需要重启插件。
 * ⚠️⚠️ **退化期间声明的窗口方向是「可能偏大」，不是「偏保守」**（2026-10-20 对抗审计实测证伪）：
 *
 * | 情形 | 声明值 | 与真实窗口比 | 后果 |
 * |---|---|---|---|
 * | 有候选解析成功 | 已成功那部分的最大值 | **≤** 真实最大值 | 保守（提前压缩） |
 * | **全部候选都失败** | `AGGREGATE_FALLBACK_CONTEXT_WINDOW`（200_000） | 可能 **>** 真实值 | **偏大** ⇒ 压缩阈值推后 ⇒ 上游 `CONTEXT_WINDOW_EXCEEDED` |
 *
 * 实测：唯一候选真实窗口 131_072（128K）而解析失败 ⇒ 声明 **200_000**（大 52%）。
 * 同文件的**冷帧**常量 `AGGREGATE_COLD_CONTEXT_WINDOW`=131_072 才是真保守 ⇒
 * 两个「保守兜底」方向相反（该取值是**既有行为**，master 上同样是 200_000，
 * 不是本 PR 引入；本 PR 引入的只是那句写错方向的注释）。
 */
export const AGGREGATE_CONTEXT_WINDOW_DEGRADED_TTL_MS = 30_000;
/**
 * **冷帧**（目录尚未推导出来）时 `resolveModel` 声明的上下文窗口。
 *
 * ## ⚠️⚠️ 这不是「聚合模型的窗口」，是「此刻我们还不知道」时的**保守声明**
 *
 * `DSH` 要求每个可路由模型都声明一个**正整数**窗口：`dsh-compaction-basic` 在
 * `info.context === undefined` 时**抛** `TargetPressureConfigError`。故冷帧也必须给值。
 *
 * 取 **131072（128K）**，即本仓库各渠道已声明窗口里的**下界量级**
 * （`llm-adapter.ts` 的 `CONTEXT_WINDOWS` 最小档、`buddy` 的 `glm-5.1` 等 200K
 * 之下的保守端）。方向是刻意的：窗口声明**偏小**的后果只是「压缩阈值提前触发」
 * （多发一次压缩、多花一点 token），而**偏大**的后果是上下文超限被上游拒绝
 * （整轮失败）。未知时宁可偏小。
 *
 * ⚠️ 与 {@link AGGREGATE_FALLBACK_CONTEXT_WINDOW}（200_000，候选窗口**都取不到**时
 * 的语义兜底）**刻意分开**：两者是**不同的状态** —— 那个是「候选在、但没声明窗口」，
 * 这个是「候选表还没读到」。混用会让排障者无法区分冷帧与「渠道没声明窗口」。
 * ⇒ 它同时是冷帧元数据的**可辨识特征**（见 {@link AggregateAdapter.coldModelInfo}）。
 */
export const AGGREGATE_COLD_CONTEXT_WINDOW = 131_072;
/**
 * 取不到任何候选窗口时的**兜底**声明值。
 *
 * ## ⚠️⚠️ 这不是「聚合模型的窗口」，只是「我们不知道」时的占位
 *
 * 真实缺陷（用户报障 2026-10-07）：本适配器的 `resolveModel` 把这个值当成
 * **所有**虚拟模型的窗口硬编码下发（`context: { contextWindow: 200_000 }`，
 * `auto` 与具名虚拟模型两处），于是 `aggregate/deepseek-v4-1-flash` 在界面上
 * 只显示 `~x / 200k` —— 而同一个模型**直连** buddy / codearts 时声明的都是
 * **1M**（`product.ts` 的兜底表 1_000_000、`llm-adapter.ts` 的
 * `CONTEXT_WINDOWS` 1_000_000）。
 *
 * 设计文档 §4.1 写的口径是「ctx / 图片 / 档位取**候选集的能力并集**」，
 * 档位与图片都按该口径落地了（见 {@link aggregateReasoningInfo} 与
 * `capabilityOf`），**只有 ctx 这一项**留在了 P1 的写死占位值上。
 *
 * ## 两个真实消费者（所以它不只是展示问题）
 *
 * | 消费者 | 位置 | 后果 |
 * |---|---|---|
 * | 自动压缩阈值 | `dsh-compaction-basic/lib/index.js` 读 `info.context.contextWindow` 算 `thresholdTokens` | 上下文涨到 `200k × ratio` 就触发压缩，**永远吃不到 1M** |
 * | 上下文占用指示器 | `dsh-client-ui-conversation` 读 `pressure.contextWindow` | 界面显示 `~x / 200k` |
 *
 * ## ⚠️ 为什么不能「不声明」
 *
 * `dsh-compaction-basic` 在 `info.context === undefined` 时**抛**
 * `TargetPressureConfigError: no context capacity for …; configure contextWindow
 * on that adapter model`。即 DSH 要求每个可路由的模型都声明一个**正整数**窗口
 * ⇒ 兜底值必须存在且为正，这不是可选的美化。
 *
 * ⇒ 正确口径见 {@link AggregateAdapter.contextWindowFor}：**取候选集的最小值（交集）**；
 * 本常量只在「一个候选的窗口都取不到」时使用（如候选渠道全部未登录、
 * 或该渠道的 `resolveModel` 不声明窗口 —— zcode 之外的多数渠道都有可能）。
 *
 * ⚠️⚠️ **这条注释原写「取候选集的最大值」，与实现（取最小）直接矛盾**（2026-11-29 修正）。
 *    按那条注释去「修」实现，会把**正确**的实现改坏：链路头 1M 而 fallback 只有 128K 时，
 *    取最大会把超过 fallback 的输入打包发过去 ⇒ 静默撞墙（零输出/截断）。
 *    ⚠️ 用户手动参数（上下文/输出上限）**优先于**目录与上游声明，经
 *    `model-catalog.js` 的 `activeModelOverride()` 生效 —— 但本常量仍是「全都没有」时的兜底。
 */
export const AGGREGATE_FALLBACK_CONTEXT_WINDOW = 200_000;
/** 聚合适配器。 */
export class AggregateAdapter extends LlmAdapter {
    ctx;
    options;
    /** 上次目录读取结果（面板与 listModels 共用一次推导）。 */
    catalog = [];
    /** 上次推导时刻（目录缓存的判据）。 */
    catalogAt = 0;
    /**
     * 「已有一轮后台目录刷新在飞」标记（{@link startBackgroundCatalogRefresh} 的单飞闸门）。
     *
     * ⚠️ **不合并就会扇出**：宿主对目录的调用是高频的（选择器一开就一轮），
     * 而每次「缓存不新鲜」都会起一轮 ⇒ 十几家渠道被反复并发读取，正是
     * {@link AGGREGATE_CATALOG_TTL_MS} 注释里要防的形态。
     * ⚠️ 与 `catalogAt` 的区别：那个记「上次**成功**的时刻」，本标记记「此刻有没有人在跑」
     * ——两者不可互相推导（在飞期间 `catalogAt` 仍是旧值）。
     *
     * ⚠️⚠️ **它必须由「预算到期」也能清掉**（不只是 `finally`）：上游会**永不
     * resolve**（实测 `loomy` 的目录读取挂住）⇒ `.finally` 永不执行 ⇒ 标记永不清
     * ⇒ 后续所有 `listModels` 都不再起后台刷新 ⇒ 目录**永久冻在冷帧**且零报错。
     * 故起一轮时同时 arm 一份**放弃等待预算**
     * （{@link AGGREGATE_BACKGROUND_REFRESH_TIMEOUT_MS}），到期即清标记（保留旧值）。
     */
    catalogRefreshInFlight = false;
    /**
     * 在飞那一轮的**门票**（每次起轮自增）。
     *
     * ⚠️ 存在的唯一理由是**解决竞态**：被放弃的那一轮日后仍可能真的落地，而那时
     * 「在飞」的可能是**新的一轮**。若被放弃的那一轮在自己的 `finally` 里无条件清标记，
     * 就会把**新那一轮**的单飞闸门提前打开 ⇒ 又一次扇出。⇒ 只有「我这一轮仍是在飞
     * 那一轮」时才清。
     */
    catalogRefreshTicket = 0;
    /**
     * **按虚拟模型**缓存的候选序（键 = 虚拟模型 id）。
     *
     * ## 为什么需要它（规格 §9 要求，初版漏实现 ⇒ 死配置）
     *
     * `candidatesFor` 会对每个候选渠道 `await probe(...)` —— 那是一次**上游余额
     * GET**。而 `prepareCall` 是**每请求一次**（`dsh-llm/lib/index.js:1667`），
     * 于是 `auto` 最坏每轮要打十几次余额查询；而**旧的 `auto` 有 60 秒缓存**
     * （`auto-adapter.ts` 的 `AUTO_CHOICE_TTL_MS`）⇒ 新主路径反而**严格劣于**旧路径。
     *
     * ⚠️ 必须**按模型分别缓存**（规格 §9）：不同虚拟模型的候选表不同，共用一条会让
     * A 模型的候选序被 B 模型的请求覆盖。
     * ⚠️ 缓存的是**候选序**，不是「最终选中的渠道」—— 失败切换仍在同一次请求内
     * 逐个尝试（那是 `dispatch` 的事，与本缓存无关）。
     * ⚠️ 一分钟内临期时刻不会显著变化，故 60 秒 TTL 不破坏「临期优先」的语义。
     */
    choiceCache = new Map();
    /**
     * 「本模型已锁定用哪个候选」——键 = 虚拟模型 id，值 = `{ provider, realId, remaining }`。
     *
     * ## 为什么需要（用户 2026-12-02 报障）
     *
     * > 「老是跳来跳去的，做任务的时候老是不方便」
     *
     * `order = 'expiry'` 每轮按余额到期时间重排，两个到期接近的渠道会在首选位置
     * **来回交替**（实测 00:10 的序列：toter→trae→toter→toter…）。每次换模型，
     * 风格/延迟/能力都变，长任务几乎不可用。
     *
     * ⇒ 某个候选**正常完成**后锁定它 `lockRounds` 轮；期间直接把候选序里它提到
     * 第一位。失败/冷却/被关立即解锁（见 `advanceLock` 的语义表）。
     *
     * ⚠️ 与 `rotationState`（round-robin）**互斥**：轮转策略有自己的轮次语义，
     * 用户明确说「按顺序来的那个就正常，不变」⇒ `round-robin` 时不读不写本表。
     * ⚠️ 纯内存，重启即忘 —— 与 `failureMemory` / `zeroOutputCooldowns` 同生命周期。
     */
    candidateLocks = new Map();
    /**
     * 派发时间线（用户 2026-12-06 要求「报错面板」）。
     *
     * 记录「这轮先试了谁、等多久、什么错、换成了谁」，供面板展示。
     * 环形缓冲 + **落盘**（构造体里建，见 `dispatch-trace.js`）。
     */
    /**
     * 派发时间线（用户 2026-12-06 要求「报错面板」；2026-12-08 要求**跨 fiber 重建保留**）。
     *
     * ⚠️ **必须落盘**（真实报障）：插件的 fiber 会被宿主重新 apply（改配置 / 热加载 /
     * 重启进程都会）⇒ 每重建一次就得到一个新实例。纯内存的环 ⇒ 「没重启、只是重新
     * 点开插件，记录就没了」。落盘后 `$DSH_HOME/jet-hub/dispatch-trace.json` 保留最近
     * 100 轮，满了自动顶掉最旧的。
     *
     * ⚠️ 路径由装配层显式给（`options.traceFile`），单元测试替身不传 ⇒ 纯内存、
     * 不往真实 home 里写。
     */
    dispatchTracer;
    /**
     * **每条链路上一次的「候选构成」**（用户 2026-12-07 报障）。
     *
     * 用户原话：「我那个链路渠道是有 8 个模型，但是它为什么候选才 6 个？
     * 如果说是因为余额用尽或者什么原因没有进候选的话，应该在那个冷却的地方有提醒吧？
     * 还是说 8 个模型、6 个进了候选，然后什么之类的。」
     *
     * ## 为什么需要它
     *
     * `candidatesFor` 内部有一张 `rejectedWhy`（逐成员「为什么没进候选」的记账），
     * 但它**只在一个地方被读到**：候选**全空**时拼报错文案。部分成员被剔除时，
     * 那几条原因**直接丢掉** —— 用户在面板上只看到「候选 6 个」，不知道另外 2 个去了哪。
     *
     * ⇒ 把每次算出的构成存下来（键 = 虚拟模型 id），由 `diagnostics()` 透出：
     *   `{ members: 8, entered: 6, excluded: [{provider, model, kind, label}] }`。
     * ⚠️ 纯内存、只留最近一次 —— 它是「此刻为什么这样」的快照，不是历史。
     */
    candidateAudit = new Map();
    /**
     * **准备阶段预热**的定时器与状态（用户 2026-12-07 要求）。
     *
     * 见 {@link PREPARE_PREWARM_INTERVAL_MS} 的长注释：发完一条消息后，在后台把
     * 这条链路的「目录 → 模型元数据 → 候选排序」提前重做一遍，让用户打第二条
     * 消息时命中热缓存（冷 3.98s / 热 0.65s）。
     */
    prewarmTimer = null;
    /** 在飞的预热（单飞）：键 = 虚拟模型 id。 */
    prewarmInFlight = new Set();
    /** 最近一次真正成功完成派发的虚拟模型 id。 */
    prewarmModel = null;
    /** 最近一次**真实请求**做准备的时刻（预热据此避让，见 `warmNow`）。 */
    lastRealPrepareAt = 0;
    /**
     * 「临期排序」的快照缓存 —— 键 = 虚拟模型 id，值 = `{ at, order: [{provider, realId}] }`。
     *
     * ## 为什么不能用 `choiceCache` 顶替
     *
     * `choiceCache` 缓存的是**完整 targets**（含 efforts / imageCapable 等能力探测结果），
     * TTL 固定 60 秒。用户要的是**排序本身**10 分钟才刷新一次，而能力探测不必跟着变。
     * 两者生命周期不同，合成一个会让「改了排序缓存时长就顺带改了能力缓存」。
     *
     * ⚠️ 缓存的是**排序结果**（provider+realId 序列），不是余额数值：冷却、关闭、
     * 账号失效这些「此刻是否可用」的判据**仍然实时生效**（下方按它重排）。
     * 这正是用户要的两条并存语义：排序稳定 + 出错立刻排后。
     */
    rankCache = new Map();
    /**
     * 「上次**实际**转发成功的渠道」——按虚拟模型分别记录（P3，供用量徽标显示）。
     *
     * ## ⚠️ 语义是**真实历史**，不是预测
     *
     * 只在**产出可见内容时**写入（= 这个候选真的成功了）。**不做预测**：
     * 预测的胜者可能因失败切换而实际未被使用，徽标显示一个错的渠道比不显示更误导。
     *
     * ## ⚠️ 纯内存、进程内
     *
     * 插件重启即清空 ⇒ 徽标「无历史 ⇒ 不渲染」（规格 §6.3 的 P4）。
     * ⚠️ **不落盘**：这是展示用的瞬时状态，写盘只会带来无谓的 IO 与陈旧值
     *（重启后显示一个早已不用的渠道，反而误导）。
     *
     * ⚠️ 与 `choiceCache` 的区别：那个缓存的是**候选序**（可预测），
     * 本表记录的是**实际结果**（已发生）——两者不可互相推导。
     */
    activeProviderByModel = new Map();
    /**
     * 与 `activeProviderByModel` **同键同刻**写下的真实模型 id（`target.realId`）。
     *
     * 为什么不是「再调一次候选序推导」：那要重算余额/冷却，而徽标是**同步渲染路径**；
     * 而且推导出的是「下次会选谁」，不是「这次实际用了谁」——两者不等价。
     */
    activeModelByModel = new Map();
    /**
     * 每个候选（`provider\0realId`）的**能力**缓存：窗口 / 档位 / 图片。
     *
     * ## 为什么需要它
     *
     * 窗口推导（{@link contextWindowFor}）与派发前的能力解析（{@link capabilityOf}）
     * 问的是**同一件事**，而两者都会被高频调用：
     * - DSH 的 `buildModelCatalog` 对**目录里每个模型**都调一次 `resolveModelInfo`
     *   （`dsh-api-session-controller/lib/index.js:506`）⇒ 窗口推导会在用户每次打开
     *   模型选择器时对全部虚拟模型的全部候选各问一次；
     * - `prepareCall` 每次请求都会对本次候选逐个解析能力。
     *
     * 没有缓存时同一份元数据会被反复解析（对**远端目录**类适配器是本地查表，
     * 但对目录尚未拉全的适配器会重试拉取）。缓存让两者共用一次结果。
     *
     * ## ⚠️ 只缓存**成功**的结果，绝不缓存失败
     *
     * 失败时 `capabilityOf` 返回保守默认值（无档位 / 不支持图片 / 无窗口）。
     * 把「这一次没问出来」缓存 60 秒会把**瞬时**故障固化成单向门 —— 那正是
     * 本仓库反复修过的缺陷形态（见 `AGENTS.md` 的「`refreshable` 单向门」）。
     * ⇒ 失败不写本缓存；**失败记录进 {@link capabilityFailureCache}，只有 30 秒**，
     * 见那里的注释（完全不缓存会让持续故障的候选每轮都被重试一遍）。
     *
     * ⚠️ 与目录同生命周期：{@link refreshCatalog} 重建目录时清空 —— 目录变了，
     *    「哪些候选存在」就变了，缓存必须跟着失效。
     */
    capabilityCache = new Map();
    /** 上次见到的用户覆盖修订号（{@link overridesRevision}）；`-1` = 还没比对过。 */
    overridesRevisionSeen = -1;
    /**
     * **失败**的能力解析记录（`provider\0realId` → 失败时刻）。
     *
     * ## ⚠️⚠️ 为什么需要它（用户报障 2026-10-20 实测）
     *
     * 只有 {@link capabilityCache}（只存成功）时，候选池里**任何一个**持续故障的
     * 渠道都会让每一轮请求都重新等它超时：
     *
     * ```
     * 第1次 prepareCall = 16015 ms   第2次 = 8001 ms   第3次 = 8009 ms
     * contextWindowCache 命中? ★否 —— 永不记忆化
     * ```
     *
     * 而 `buildModelCatalog` 对目录里**每个虚拟模型**各调一次 `resolveModelInfo`
     * ⇒ 坏候选的代价被乘以虚拟模型数（实测 1/5/10 个 = 508/2551/5102 ms）。
     *
     * ## 与「不得缓存失败」的关系
     *
     * 本表**不是**把失败当成成功缓存：命中时返回的仍是 `resolved: false` 的保守值，
     * 且 TTL 只有 {@link AGGREGATE_CAPABILITY_FAILURE_TTL_MS}（30 秒，目录 TTL 的一半）。
     * 它解决的是「同一轮内反复问同一个坏候选」，不是「永远不再问」。
     *
     * ⚠️ **解析成功时立刻 `delete` 该键**：上游恢复后不必等 TTL 到期。
     * ⚠️ **中止（`isAbortLike`）不写本表**：中止不是「候选坏了」，写进去会让用户
     *    取消一次请求后，该候选在 30 秒内被当成故障候选（真实缺陷形态，见
     *    `capabilityOf` 的 catch 分支注释）。
     * ⚠️ 与目录同生命周期：{@link refreshCatalog} 重建目录时一并清空。
     */
    capabilityFailureCache = new Map();
    /**
     * **在飞**的能力解析（`provider\0realId` → 该次解析的 Promise）。
     *
     * ## ⚠️⚠️ 为什么必须有它（2026-10-20 独立审计实测的重复扇出）
     *
     * {@link capabilityCache} 只在 `await` **之后**才写 ⇒ 同一拍的重复询问全部穿透：
     *
     * - 宿主 `buildModelCatalog` 对**每个虚拟模型**并行调 `resolveModelInfo`，而一个
     *   候选常常**同时**挂在多个虚拟模型下（同一个 realId 在多渠道归一成一个键）；
     * - `auto` 的池与具名模型的候选表**重叠**。
     *
     * 实测（18 渠道 × 40 模型、41 个虚拟模型并行）：**738** 次 `resolveModelInfo`
     * 调用、单候选最多被重复解析 **2** 次；改前（无封顶、无在飞合并）峰值 720。
     *
     * ⇒ 本表把「同一个候选的并发询问」合并成**一次**底层解析（`Promise` 共享）。
     * ⚠️ **不得缓存失败的 Promise**：`finally` 里无条件删（成功/失败都删），否则
     * 一次失败会像「失败短缓存」那样被固化 —— 那只由
     * {@link capabilityFailureCache} 按 30 秒显式控制。
     * ⚠️ 与目录同生命周期：{@link refreshCatalog} 一并清空（`Map.clear()` 只丢引用，
     * 已在飞的 Promise 仍会跑完并各自写 `capabilityCache`，无害）。
     */
    capabilityInFlight = new Map();
    /**
     * 每个虚拟模型（含 `auto`）的**窗口声明值**缓存。
     *
     * ⚠️ 判决结果是「候选集的最大值」，是个**纯函数**（同一份目录 + 同一份能力缓存
     * 必然得到同一个值）⇒ 记忆化不改变语义，只是避免每次 `resolveModel` 都重算。
     * ⚠️ 同样在 {@link refreshCatalog} 里清空（目录变了 ⇒ 候选集变了 ⇒ 最大值可能变）。
     * ⚠️ 值是 {@link ContextWindowEntry} 而不是裸 `number`：**退化判决**（有候选没解析
     * 成功）的 TTL 必须比正常判决短得多，见那里的注释。
     */
    contextWindowCache = new Map();
    /**
     * **各渠道的「免费模型 id 集合」缓存**（键 = provider，值 = `{ at, set }`）。
     *
     * ## 为什么需要
     *
     * 排序的第一判据是「免费优先」（用户 2026-12-17 要求：免费的不花积分，先用）。
     * 而判「免费」的唯一权威是**各渠道自己的模型目录**：展示名带「免费」
     * （如 `Deepseek-V4.1-Flash · x0.00→免费`、`SenseNova-6.9-Flash · 免费`），
     * 或适配器显式给的 `isFree: true`。链路成员只存 `{provider, model}`，
     * 不含展示名 ⇒ 必须回查目录。
     *
     * ## 为什么可以放在热路径上
     *
     * 各渠道的 `listModels` 在目录型适配器上是**内存读**（`createModelCatalog` 的
     * 20 分钟闸门），不是每轮打上游。这里再加一层 10 分钟缓存，避免同一渠道
     * 在一次派发里被问多遍。
     *
     * ⚠️ 失败**不静默成「免费」**：拿不到目录时沿用上一次的集合（没有就空集），
     *    于是判定退化为「这一轮不优先它」—— 宁可不优先，也不能把收费的当免费先烧。
     */
    freeModelCache = new Map();
    constructor(ctx, options) {
        super();
        this.ctx = ctx;
        this.options = options;
        /**
         * 派发时间线在**这里**建（而不是写成类字段）：类字段的初始化器**看不到
         * 构造函数的形参**，写 `options.traceFile ?? defaultTraceFile(ctx)` 会当场
         * `ReferenceError: options is not defined`（实测）。
         */
        /**
         * ⚠️ **`path` 只认显式传入**（`options.traceFile`），刻意**不**回落到
         * `defaultTraceFile(ctx)` —— 那会让任何 `new AggregateAdapter(...)`（含 18 个
         * 闸门）默认往真实 `$DSH_HOME` 写派发记录，实测把 `combo:x` 假轮次和一条
         * 测试用的 `replayState` 报错混进了用户的诊断面板。
         * 生产装配由 `registerAggregateLlm` 显式注入路径。
         */
        this.dispatchTracer = new DispatchTracer({
            now: () => this.options.now?.() ?? Date.now(),
            path: options.traceFile,
            logger: ctx?.logger,
        });
        // 跨轮次的失败记忆（目标级冷却，纯内存，重启即忘）。
        // 键 = `${provider}\u0000${realId}`，值 = 到期时刻。见 lib/failure-memory.js。
        this.failureMemory = new Map();
        /* ⚠️ **账号级冷却已废弃**（2026-11-30 巡查修正）：
           1.7.20 引入的 `failureMemoryByAccount` 依赖 `failure._accountId`，
           而该字段**从未被适配器设置** ⇒ 恒不生效。
           现改为在 `dispatch` 里**直接查询账号池**判断「是否所有账号都坏」，
           只在确实全坏时记渠道级冷却。保留字段声明以免破坏既有引用，但不再写入。 */
        /**
         * **round-robin 轮转状态**（2026-11-30 巡查修正：`strategy` / `stickyLimit` 此前从未被使用）。
         *
         * 键 = 虚拟模型 id（`modelKey`），值 = `{ provider, realId, stick }`：
         * - `provider` / `realId`：上次成功使用的候选（用 provider+realId 定位，
         *   避免候选序重排后索引错位）；
         * - `stick`：该候选已连续成功多少次（达到 `stickyLimit` 后轮转到下一个）。
         *
         * ⚠️ 只在 `strategy === 'round-robin'` 时使用；`fallback` 策略不读不写（保持原有行为）。
         * ⚠️ 重启即忘（纯内存，与 `failureMemory` 同生命周期）。
         */
        this.rotationState = new Map();
        /* ⚠️ 「收下请求却零输出」的**目标级**冷却表（键 = `provider\u0000realId`，值 = 到期时刻）。
           与 `failureMemory` 分开：那张表记「额度/鉴权/限流」这类**账号态**事实（T1），
           本表记「这家在这个模型上会吐空轮」这类**目标态**事实 —— 越墙换账号无用，换目标才有用。
           判据与冷却时长全部复用 `zero-output-guard.js`（与 auto-adapter 同一份实现）。 */
        this.zeroOutputCooldowns = new Map();
        /* 「首字超时」的**目标级**冷却表（与上表同形、同原语，但**分开存**）。
           语义：这家在这个目标上「刚被等满了超时还没开口」⇒ 接下来的
           {@link AGGREGATE_FIRST_TOKEN_COOLDOWN_MS} 内不再**首发**它，
           顺位让给下一家。与 `zeroOutputCooldowns` 分表的理由见常数注释
           （两张表的失败形态不同，混表会让报错文案说假话）。 */
        this.firstTokenCooldowns = new Map();
        /* 「临时故障软降级」表：`provider\u0000realId` → 降级到期时刻。
           ⚠️ **与上面三张冷却表的语义完全不同，别合并**：
             那三张写的是「别选它」（折算成 `UNUSABLE`），本表写的是「**往后排**它」。
             合并会让一次 503 变成「该渠道对路由消失」，而用户明确要求
             「不要一次不响应就彻底禁了，过五六分钟它又好了」(2026-12-03)。
           判据与取值见 {@link TRANSIENT_DEMOTION_TTL_MS}。 */
        this.transientDemotions = new Map();
        /* ⚠️ **必须在这里初始化**（真实缺陷，2026-12-01 实测）：上面那两个
           `class field` 形式的声明（`candidateLocks = new Map()` / `rankCache = new Map()`）
           **没有生效** —— 本类的构造函数显式给 `this.options` 赋值，而实例化后
           `Object.getOwnPropertyNames(adapter)` 里根本没有这两个键（实测输出：
           `choiceCache: object, candidateLocks: undefined`）⇒ 读它得到 `undefined`
           ⇒ `this.candidateLocks.get(...)` 直接 `TypeError`。
           ⇒ 与其余状态一样在构造函数里显式初始化，不依赖 field initializer。
           （`firstTokenCooldowns` 当初就是按这个纪律写的，故它一直好使。） */
        this.candidateLocks = new Map();
        this.rankCache = new Map();
        /* 本轮**实际派发顺序**快照（用户 2026-12-13 要求）：键 = 虚拟模型 id，
           值 = `{ at, rows: [{provider, model}] }`。
           ⚠️ 与 `rankCache` 分工不同：那张表是「排序**规则**算出的顺序」，
              本表是「上一轮**真的**按这个顺序派发」—— 轮转 / 锁座 / 临时降级
              都会改最终序，只有这里记的才是用户看到的那个先后。
           ⚠️ 同样必须在构造函数里初始化（见下方那条 class field 失效的注释）。 */
        this.lastOrder = new Map();
        // 自定义命名链路（combo）的持久化后端：`this.catalog` 的唯一来源。
        // 传入的 options.comboStore 优先（单测替身/自定义装配用），否则用
        // `createComboStore(ctx)` 落盘到 `$DSH_HOME/jet-hub/combos.json`。
        // ⚠️ 后端只提供 `load()`（同步读）与 `save()`（异步写）；本适配器是
        //    只读消费方（链路的增删改走 JY First! RPC / 面板），故这里只调用 `load`。
        this.comboStore = options.comboStore ?? createComboStore(ctx);
    }
    /**
     * 选择器里的分组名。
     *
     * ⚠️ 别再写「跨渠道临期优先」（用户 2026-12-19 指出不准确）：
     * 临期升序只是**其中一种排序**，链路还能设成「严格按你排的顺序」，
     * 也还有「免费优先」。名字里钉死一种排序，会让用户以为改不了。
     * ⇒ 改成中性的「顺序可调」，真实顺序由链路自己的排序开关决定。
     */
    providerInfo(provider) {
        return { id: provider, name: '聚合（跨渠道 · 顺序可调）' };
    }
    /**
     * 清空选型缓存。
     *
     * ⚠️ **改了拒绝表之后必须调它**：`choiceCache` 的 TTL 是 60 秒，而面板上的开关
     * 是「立刻生效」的语义 —— 不清缓存的话，用户在面板上关掉的候选在 60 秒内仍会被
     * 尝试（用户会以为开关坏了）。RPC 的 `aggregate.setRejected` / `clearRejected`
     * 负责调用。
     */
    clearChoiceCache() {
        this.choiceCache.clear();
    }
    /**
     * 清空**临期折算缓存**（领取成功后由 RPC 调用）。
     *
     * ## ⚠️⚠️ 为什么领取之后必须清（真实缺陷，对抗审计实测证伪，2026-10-07）
     *
     * 折算缓存**也缓存 `UNUSABLE`**，而 `zcodeExpiry` 现在把「余额为 0」判成
     * `UNUSABLE`（修掉「额度已尽仍被 auto 选中」的真实缺陷）。zcode 的每日赠送额度
     * **要先领取才进 `balances` 桶** ⇒ 「先撞额度尽（写 `UNUSABLE`）→ 去签到 → 立刻用
     * auto」时，**最长 60 秒内 auto 仍说没有候选**，用户会以为签到没用。
     *
     * ⚠️ 已有的两个清理入口（`pool.onAccountAdded` / 拒绝表变更）**都不覆盖领取**。
     *
     * ⚠️ 必须清**共享的**那一份探针（装配层 `src/index.ts` 把同一个实例同时给
     * aggregate 与 auto）—— 只清一份会让 auto 仍看到旧的 `UNUSABLE`。
     * 故这里清的是注入进来的 `options.expiryProbe`（与 auto 同一个对象）。
     */
    clearExpiryCache() {
        // ⚠️ 类型是 `ExpiryProbe`（不含 `clear`），故按结构化判据探测 ——
        //    单测注入的替身通常没有 `clear`，那时静默跳过（不报错）。
        const probe = this.options.expiryProbe;
        probe?.clear?.();
    }
    /**
     * 「上次**实际**转发成功的渠道」（P3，供用量徽标）。
     *
     * ⚠️ **纯内存读、零网络零余额查询** —— 徽标在**门控阶段**就要拿到它
     *（规格 §6.3 的 P2：重定向必须发生在门控之前），查网络会让外层渲染抖动。
     *
     * @param canonicalId - 虚拟模型 id。**省略时返回「最近一次任意虚拟模型的转发渠道」**
     *   （规格 §8.4：徽标只关心「当前在跑的是哪个渠道」，不必区分模型）。
     *   实现上「最近一次」取 `Map` 的**最后一个插入项** —— 但 `Map` 的迭代顺序是
     *   **插入顺序**而非「最近写入顺序」（覆盖已存在的键**不改变**其位置）。
     *   ⚠️ 故这里**显式维护一个「最近写入」指针**，而不是依赖迭代顺序
     *   （否则「切回一个之前用过的渠道」时顺序会错，徽标显示旧渠道）。
     * @returns 渠道 id；无历史时 `null`（调用方据此**不渲染**徽标）。
     */
    activeProvider(canonicalId) {
        if (typeof canonicalId === 'string' && canonicalId.length > 0) {
            return this.activeProviderByModel.get(canonicalId) ?? null;
        }
        return this.lastActiveProvider;
    }
    /**
     * 最近一次实际转发成功的**渠道 + 真实模型**（2026-12-24 用户报障）。
     *
     * 用户原话：「顶上是渠道，然后下面是跟着那个渠道**正在用的模型**」。
     * `activeProvider()` 只回了渠道，于是徽标那行只能印出虚拟模型 id
     * （`combo:xxx`）—— 那正是用户看到的 `combo:1`。
     * ⇒ 这里把真实模型一起给出来，徽标才有东西可显示。
     *
     * @returns {{ provider: string, model: string|undefined }|null}
     */
    activeTarget(canonicalId) {
        const provider = this.activeProvider(canonicalId);
        if (typeof provider !== 'string' || provider.length === 0) return null;
        const model = typeof canonicalId === 'string' && canonicalId.length > 0
            ? this.activeModelByModel.get(canonicalId)
            : this.lastActiveModel;
        return { provider, ...model === undefined ? {} : { model } };
    }
    /** 最近一次（任意虚拟模型）实际转发成功的渠道；无历史时 `null`。 */
    lastActiveProvider = null;
    /** 与 `lastActiveProvider` 同一时刻写下的真实模型 id；无历史时 `null`。 */
    lastActiveModel = null;
    /**
     * 「按临期排序」用的候选到期时刻（面板的可选按钮，用户 2026-10-07 选定方案 C）。
     *
     * ## ⚠️⚠️ 这是**唯一**会做余额探测的面板端点 —— 且**只在用户显式点击时**调用
     *
     * 为什么必须单独一个方法而不是给 `describeCatalog` 加参数：那个方法的契约是
     * **零余额查询**（规格 §8.3，且有专门用例断言 `expiryProbe` 零调用）。
     * 面板一打开就打十几次上游请求是不可接受的；而「按临期排序」**必须**探测才知道顺序。
     * ⇒ 两者分开：默认零探测，用户点按钮才走这里。
     *
     * ## 为什么需要它（用户报障）
     *
     * 面板标题写「临期优先」，但候选列表来自 `aggregate-catalog.ts` 的
     * `candidates.sort(...)` —— 那是按 `provider` **字母序**
     * （用户原话：「codearts 的 4.1 flash 没有显示在最后」）。
     * ⇒ 标题与列表**矛盾**（面板没说真话）。
     *
     * ## 返回形状
     *
     * `{ <provider>: expiry }` —— 按渠道去重（同一渠道的多个候选共享一次探测，
     * 与 `candidatesFor` 的 `seen` 表同一口径，避免重复打上游）。
     * ⚠️ 探测失败（`UNUSABLE`）也如实返回该值，由客户端决定怎么显示/排序
     *（`sortCandidatesByExpiry` 把非有限值排最后）。
     *
     * ⚠️ **只读**：不改拒绝表、不写缓存、不落盘。
     *
     * @param force - `true` 时绕过探针自己的折算缓存（`EXPIRY_CACHE_TTL_MS` 60 秒）。
     *   面板的「每 5 分钟自动重探」与用户手动点击都传 `true`（那两种情形要的是**新鲜**值）；
     *   进入模式时那次传 `false`（省一次上游请求）。
     */
    async describeExpiryOrder(signal, force = false) {
        await this.ensureCatalog();
        signal?.throwIfAborted();
        const probe = this.expiryProbe();
        // ⚠️ 探针的缓存失效入口是**可选**的（`ExpiryProbeWithCache.clear`）：单测注入的替身
        //    没有它 ⇒ 用可选链。⚠️ 缺 `clear` 时**静默不生效**而不是报错：`force` 只是
        //    「尽量拿新鲜值」的优化，不该因为替身没有缓存而让面板报错。
        if (force)
            probe.clear?.();
        const out = {};
        // ⚠️ 按渠道去重：同一渠道在多个 combo 下重复出现，只探一次。
        for (const virtual of this.catalog) {
            for (const candidate of virtual.models) {
                // ⚠️ **只探「已接入临期折算」的渠道** —— 这是**刻意**的，不是漏改（2026-10-15 复核）：
                //    未接入的渠道**没有折算原语可调**，探测它只会白打一次上游请求，而结果
                //    必然是 `UNUSABLE`（`credentialExpiry` 对未接入渠道短路返回 `UNUSABLE`）。
                //
                // ⚠️ 它**不是**「第 4 个漏改的可见性过滤点」：本方法只影响面板的**排序展示**
                //   （「按临期排序」模式下给候选算位次），不决定任何东西的**可见性** ——
                //    手工打开的未接入候选在**手工模式**下由手工位次排序，**不需要**临期值
                //   （见 `manualRankOf`：未排过的尾巴回落 `NEVER`，与这里的跳过自洽）。
                if (!WIRED_EXPIRY_PROVIDERS.includes(candidate.provider))
                    continue;
                if (Object.hasOwn(out, candidate.provider))
                    continue;
                signal?.throwIfAborted();
                try {
                    out[candidate.provider] = await probe(candidate.provider, signal);
                }
                catch (error) {
                    // ⚠️ **中止不得被吞成默认值**（与 `candidatesFor` 同一口径）：
                    //    用户取消时应该立刻以 AbortError 结束，而不是把每个渠道都记成
                    //    「查不到」后返回一份全错的有序表。
                    if (isAbortLike(error, signal))
                        throw error;
                    out[candidate.provider] = UNUSABLE;
                }
            }
        }
        return out;
    }
    /**
     * 组装给设置面板的目录（**只读、零余额查询**，规格 §8.3）。
     *
     * ⚠️⚠️ **不得调用 `expiryProbe` / `resolveModelInfo`** —— 面板一打开就会对每个
     * 与余额无关。实时余额仍由各渠道自己的面板负责。
     *
     * ⚠️ 「按临期排序」需要探测 ⇒ 它走**单独的** {@link describeExpiryOrder}，
     * 不在这里加参数（那会破坏本方法的零查询契约，且有专门用例断言）。
     *
     * ⚠️ 也**不得**改动拒绝表（纯读）。
     *
     * @param force - **绕过目录 TTL 缓存**（面板的「刷新」按钮用）。
     *   ⚠️ 真实缺陷（对抗审计实测证伪）：初版**不传 force**，而 `refreshCatalog` 有
     *   60 秒缓存 ⇒ 面板的「刷新」按钮实际是「读缓存」，用户在渠道侧新增/关闭模型后
     *   点刷新**看不到任何变化**，会以为聚合坏了。同时 `refreshCatalog` 的 `force`
     *   参数在**全仓零调用点**（死参数）—— 两处都是这条缺陷的一部分。
     *   ⚠️ 只有**用户显式点刷新**时才传 `true`：`listModels` 等高频路径必须继续走缓存，
     *   否则每次打开模型选择器都会重推整个目录。
     */
    async describeCatalog(force = false, signal) {
        const catalog = await this.refreshCatalog(force, signal);
        const models = catalog.map((combo) => ({
            comboId: combo.id,
            name: combo.name,
            strategy: combo.strategy,
            stickyLimit: combo.stickyLimit,
            order: combo.order,
            enabled: combo.enabled,
            expiryOnly: combo.expiryOnly === true,
            firstTokenTimeoutMs: combo.firstTokenTimeoutMs ?? 20_000,
            rankCacheMs: combo.rankCacheMs ?? 600_000,
            accountLockRounds: combo.accountLockRounds ?? 3,
            accountRankCacheMs: combo.accountRankCacheMs ?? 600_000,
            lockRounds: combo.lockRounds ?? 3,
            demoteOnError: combo.demoteOnError !== false,
            models: combo.models.map((member) => ({
                provider: member.provider,
                model: member.model,
            })),
        }));
        return { models };
    }
    /**
     * 该 combo 是否**当前生效**（`enabled` 且成员非空）。
     *
     * ⚠️ 目录（`this.catalog`）只保留「启用且有效」的链路；`listModels` /
     *   `listAllModels` 因此不会再看到被关闭或成员已清空的链路。成员非空由
     *   `normalizeCombos` 落盘时保证（`models.length === 0` 的条目会被丢弃），
     *   这里再判一次是**纵深防御**（combo-store 之外的替身可能给脏数据）。
     */
    comboIsActive(combo) {
        return combo.enabled === true && Array.isArray(combo.models) && combo.models.length > 0;
    }
    /**
     * 重新推导虚拟模型表（**带 TTL 缓存**，理由见 {@link AGGREGATE_CATALOG_TTL_MS}）。
     *
     * ⚠️ 逐个渠道 `try/catch`：某一个渠道目录读取失败**不得**让整个聚合目录变空
     * （那会让用户在别的渠道都正常时突然看不到任何模型）。
     *
     * @param force - 绕过缓存（设置页手动刷新用）。
     */
    async refreshCatalog(force = false, signal) {
        const now = this.options.now?.() ?? Date.now();
        // ⚠️ TTL **是 aggregate 自己的既有配置**（默认 {@link AGGREGATE_CATALOG_TTL_MS}
        //    = 60s，`options.catalogTtlMs` 可覆盖），**不是**各渠道的 20 分钟
        //    （`CATALOG_REFRESH_INTERVAL_MS`）—— 两者是不同的量，不要顺手改。
        //    `catalogAt === 0`（从未成功推导过）由 `isCatalogFresh` 恒判陈旧，
        //    与原先的 `this.catalogAt !== 0` 一格等价。
        //
        // ⚠️ 用 `isCatalogFreshFor(AGGREGATE_PROVIDER, …)`（多一个**正交**的「用户主动
        //    失效」输入）。它仍是「要不要重读 combo-store」的判据：链路是用户手搭的
        //    持久化文档，读一次即可；重读的触发点（TTL / 面板 force / 改表失效）沿用
        //    既有的「凡是写入目录相关表的端点都失效」规则，不破例。
        //    ⚠️ 刻意**不**把 `this.catalogAt` 置 0：那个字段另有第三个读者
        //    `catalogReadyForBulkWrite`（判 `catalogAt === 0` 为「从未成功推导过」的冷帧）
        //    ⇒ 置 0 会让「改完面板开关马上点『关闭聚合供应商』」被误拒。
        if (!force && isCatalogFreshFor(AGGREGATE_PROVIDER, this.catalogAt, now, this.options.catalogTtlMs ?? AGGREGATE_CATALOG_TTL_MS)) {
            return this.catalog;
        }
        // ⚠️ **中止必须在最前面查**（真实缺陷，对抗审计实测证伪 —— 这是同型缺陷的**第四处**）：
        //    与模块头铁律一致：「中止 **立刻抛 `AbortError`**，绝不折算」。
        signal?.throwIfAborted();
        // ⚠️ 先记下**上一次**的全量目录（下面的判据要用它判断「用户关的是整个 provider」）。
        const previousIds = [...this.catalog.map((m) => m.id)];
        // ⚠️⚠️ 从 combo-store 读**启用且有效**的链路（不再逐渠道 `listModels` 推导虚拟模型）。
        //   - 链路文档是用户手搭的唯一路由形态：`load()` 同步读盘、归一化后返回
        //     `{ id, name, models, strategy, stickyLimit, order, enabled }` 数组。
        //   - 只保留「启用且成员非空」的链路（`comboIsActive`），`enabled === false`
        //     或成员为空的链路不进目录（与「候选全被拒 ≠ 关闭模型」的旧口径不同：
        //     这是**链路层**的开关，用户显式禁用即从目录消失，与渠道模型的拒绝对齐）。
        //   - 读失败时 combo-store 返回空数组（其内部已记 warn）⇒ 目录为空，不抛错。
        let derived = [];
        try {
            derived = (this.comboStore?.load?.() ?? [])
                .filter((combo) => this.comboIsActive(combo));
        }
        catch (error) {
            this.ctx.logger?.warn?.(`[aggregate] 读取链路目录失败，本次按空目录处理：${String(error)}`);
        }
        // ⚠️ 判断「目录是否真的变了」用的是**读到的链路文档**而不是「这次是否真读了盘」
        //   （`refreshCatalog` 也会被 `force` 或 TTL 过期触发，而重读的可能是同一份链路）。
        const changed = !this.sameCatalogAs(derived);
        this.catalog = derived;
        this.catalogAt = now;
        // ⚠️⚠️ **目录变了 ⇒ 能力缓存与窗口缓存必须一起失效**（与目录同生命周期）。
        //
        // 为什么不能留着：
        // - 窗口缓存的键是 combo id，而**成员集会变**（用户改链路成员）⇒ 留着旧值会让
        //   某个 combo 一直按「当时那批成员的最小值」声明，即使后来只挂了一个窗口更小的成员；
        // - 能力缓存的键是 `provider\0model`，**跨目录也仍然指向同一个真实模型**，
        //   但它记录的是「上一次解析时远端下发的能力」。上游改窗口（或某次解析赶在
        //   远端目录就绪之前、拿到了较旧的值）同样需要重取一次。
        this.capabilityCache.clear();
        this.contextWindowCache.clear();
        this.capabilityFailureCache.clear();
        this.capabilityInFlight.clear();
        // ⚠️⚠️ **维持「整个 provider 已关闭」的语义**（真实缺陷，实测复现）。
        //
        // ## 机制（本适配器的**动态目录**与宿主「一键关闭」的**快照**假设相撞）
        //
        // 宿主的「供应商一键关闭」（`jet-hub-rpc.ts` 的 `provider.setEnabled`）把**当时的**
        // 全量目录 id 写进黑名单；而 `provider.status` 的判据是
        // `closed = total > 0 && disabled === total`，`total` 取自 `listAllModels()`。
        //
        // ⚠️ 用户新增一条链路就会长出新的目录 id ⇒ 旧黑名单**盖不住**新 id ⇒
        //    `disabled < total` ⇒ **开关自动翻回「已打开」**，且新链路**可被选中**
        //    （用户明明关了聚合）。
        //
        // ## 判据（只在「整个 provider 已关闭」时补写）
        //
        // 「整个 provider 已关闭」= 黑名单非空，**且**它覆盖了**上一次**的全量目录
        //（`previousIds` 里每个 id 都被标记为关闭）。那说明用户关的是**整个 provider**。
        //
        // ⚠️ **不得无条件补写**：
        //   - 用户从未关闭过（黑名单为空）⇒ 凭空补写会**静默关闭整个 provider**（灾难且难察觉）；
        //   - 用户只是**逐个**关了某几条链路（黑名单没覆盖上快照）⇒ 不该被升级成整 provider 关闭。
        //
        // ⚠️⚠️ **必须 `await`**（2026-11-05 三审并发 P2-1）。原实现是
        // fire-and-forget（`void writeDisabled(...).catch(...)`），于是「读黑名单
        // → 算 missing → 写黑名单」这三步与用户操作**交错**：用户在看到补写完成前
        // 打开某个链路，会被这次补写**重新关掉**（窗口秒级，且无任何提示）。
        // 代价是目录返回晚一次写盘（`setModelsDisabled` 走池的串行队列）；
        // 正确性优先 —— 用户报障的正是「开关状态自己变」。
        await this.maintainProviderClosedState(previousIds);
        // ⚠️⚠️ **目录落地后必须广播**（与其余 12 家适配器的 `onCatalogLoaded` 同一口径）。
        //
        // 不广播的后果：客户端 `ModelCatalogDirectory` 在 `status === 'ready'` 时
        // **短路返回缓存**，只认四个宿主事件；后台那一轮刷新是**异步落地**的
        // （不在任何一次 `listModels` 的调用栈上）⇒ 无论它多久落地，客户端都**不会**
        // 自动重读 ⇒ 用户必须自己再开一次选择器才能看到新链路。
        //
        // ⚠️ **只在目录真的变了时广播**：`refreshCatalog` 也会被 TTL 过期或 `force`
        // 触发，而重读的往往是同一份链路 —— 每轮都广播会让客户端反复重读（广播风暴）。
        if (changed)
            this.onCatalogLanded();
        return this.catalog;
    }
    /**
     * 通知「目录已落地」——**唯一**出口（`broadcastCatalogChanged` 与 12 家适配器同源）。
     *
     * ⚠️ **失败只记日志**：目录已经写好了，因通知失败而抛错会让调用方
     *（`listModels` 的宿主路径）以为目录加载失败 —— 与 `catalog-broadcast.ts`
     * 自己的约定、以及 `jet-hub-rpc.ts` 的「通知失败不能反噬已落盘的开关」同一条。
     */
    onCatalogLanded() {
        try {
            this.options.onCatalogLanded?.();
        }
        catch (error) {
            this.ctx.logger?.warn?.(`[aggregate] 广播目录变更失败（目录已落地，不影响可用性）：${String(error)}`);
        }
    }
    /**
     * 两份目录是否**逐条相同**（判定「目录真的变了」用）。
     *
     * ⚠️ 判据必须比到**成员表**，不能只比 combo id 的数量：成员增减、顺序调整、
     *   策略/粘滞/排序档变化同样改变目录语义，而 id 集合可能不变。
     * ⚠️ 顺序也要比：链路文档的数组顺序就是用户的编排顺序，同内容必然同序；不同序即不同内容。
     */
    sameCatalogAs(next) {
        if (next.length !== this.catalog.length)
            return false;
        for (let i = 0; i < next.length; i += 1) {
            const a = next[i];
            const b = this.catalog[i];
            if (a.id !== b.id || a.name !== b.name)
                return false;
            if (a.strategy !== b.strategy || a.stickyLimit !== b.stickyLimit || a.order !== b.order)
                return false;
            if (a.enabled !== b.enabled)
                return false;
            if (a.models.length !== b.models.length)
                return false;
            for (let j = 0; j < a.models.length; j += 1) {
                const ma = a.models[j];
                const mb = b.models[j];
                if (ma.provider !== mb.provider || ma.model !== mb.model)
                    return false;
            }
        }
        return true;
    }
    /**
     * 若聚合 provider 处于「整个已关闭」态，则把**新增的**虚拟模型补进黑名单。
     *
     * ⚠️ 详见 {@link refreshCatalog} 末尾的长注释：这是为了弥补宿主
     * 「一键关闭写快照」与「聚合目录动态推导」之间的语义缺口。
     *
     * @param previousIds - **上一次**推导出的全量目录（含 `auto`）——
     *   用它判断「用户关的是整个 provider」而不是逐个关了某几个模型。
     */
    async maintainProviderClosedState(previousIds) {
        // ⚠️ **防御性取值**：`listDisabledModels` 是 `AccountPool` 的方法，而单测的池桩
        //    往往只实现被测到的那几个（`disabledModelsFor` / `getAvailableAccount`…）。
        //    这里缺方法时**直接跳过**（而不是抛）—— 否则本方法会把 67 条既有用例全打红
        //    （实测：`TypeError: this.options.accountPool.listDisabledModels is not a function`）。
        //    ⚠️ 语义上也正确：拿不到黑名单就无从判断「是否整 provider 关闭」，
        //    保守地什么都不做（不写任何状态）。
        const readDisabled = this.options.accountPool.listDisabledModels;
        if (typeof readDisabled !== 'function')
            return;
        const disabled = readDisabled.call(this.options.accountPool, AGGREGATE_PROVIDER);
        // 从未关闭过 ⇒ 什么都不做（凭空补写会静默关闭整个 provider）。
        const hasAnyDisabled = Object.values(disabled).some((flag) => flag === true);
        if (!hasAnyDisabled)
            return;
        // ⚠️ 关键判据：上一次的全量目录**是否全被标记为关闭**。
        //    是 ⇒ 用户关的是**整个 provider** ⇒ 新长出来的模型也要补上。
        //    否 ⇒ 用户只是逐个关了某几个模型 ⇒ 不碰（不该升级成整 provider 关闭）。
        const closedWholeProvider = previousIds.length > 0
            && previousIds.every((id) => disabled[id] === true);
        if (!closedWholeProvider)
            return;
        // 本次**新增**的（尚未被标记的）链路。
        const missing = [...this.catalog.map((m) => m.id)]
            .filter((id) => disabled[id] !== true);
        if (missing.length === 0)
            return;
        // ⚠️ 同理防御：写方法也来自池，缺了就跳过。
        const writeDisabled = this.options.accountPool.setModelsDisabled;
        if (typeof writeDisabled !== 'function')
            return;
        // ⚠️ 失败只记 warn（下次目录推导会再试），但**必须 `await`**：
        // 不 await 时「读黑名单 → 算 missing → 写黑名单」会与用户操作交错，
        // 把用户刚打开的模型重新关掉（2026-11-05 三审并发 P2-1）。
        try {
            await writeDisabled.call(this.options.accountPool, AGGREGATE_PROVIDER, missing);
        }
        catch (error) {
            this.ctx.logger?.warn?.(`[aggregate] 补写「整个 provider 已关闭」的黑名单失败（下次目录推导会再试）：${String(error)}`);
        }
    }
    /**
     * 参与聚合的渠道 id 白名单 —— **只含本插件注册的渠道**。
     *
     * ## ⚠️ 为什么必须是白名单，不能用 `listProviders()`
     *
     * 初版直接 `ctx.llm.listProviders()` 并注释成「本插件注册的全部渠道」，但那个 API
     * 返回的是**宿主全部**存活路由 —— 它会纳入 `deepseek-account`、`pi-ai` 等
     * **别的插件**的 provider（真实缺陷，全分支终审 I1）。后果：
     *
     * 1. **广告出无法路由的虚拟模型**：那些渠道的临期折算没接入（`createExpiryProbe`
     *    只接了 buddy / workbuddy / loomy / codearts / zcode），一律折算成 `UNUSABLE`
     *    ⇒ 它们的虚拟模型**永远没有可用候选**。用户选中后拿到的是
     *    「没有任何可用候选（渠道被关闭、模型被关、或所有渠道都无可用账号）」——
     *    把「该渠道尚未接入」**谎报成「你没登录」**，正是本仓库反复修的误导性报错。
     * 2. **跨渠道归一被污染**：宿主自带 provider 的模型会被并进聚合目录
     *    （实测 `deepseek-account:deepseek-flash` 与 `qoder:dfmodel` 会被合并成同一个
     *    虚拟模型），使「跨渠道归一」把**非本插件渠道**也算成候选。
     *
     * ⚠️ 用字面量而非 import 各 `product.ts` 的常量：那要引入 12 个模块，显著加重本文件
     * 的依赖；而这些 id 是**稳定契约**（`index.ts` 的 `modelAdapters` 表同样用字面量）。
     * 新增 provider 时**两处都要加**。
     *
     * ## ⚠️ 本清单**有守卫**（2026-10-12 补）
     *
     * 原先本行写的是「（与 `modelAdapters` 同一约定）」—— 那句是**误导**：`modelAdapters`
     * 当时已有两条守卫（源码文本抓多余键 + 行为抓漏键），而**本数组一条都没有**。
     * 实测（对抗性审计）：从本数组删掉 `'gemini'` 后全量测试**依然全绿**，而线上后果是
     * 该渠道的模型**永不进聚合目录**、用户看不到、`auto` 也不用，**无报错无日志**。
     *
     * 现由 `tests/unit/aggregate-adapter.spec.ts` 的
     * 「★★ 聚合渠道白名单与 registry 对齐」守：它用 `listModels` 的**调用记录**反推本
     * 数组（该常量是私有的，行为路径才拿得到），与 `PROVIDER_REGISTRY.filter(d => d.channel)`
     * 做**集合**比对，漏一家即红并点名。
     * ⚠️ 判据是**集合**不是有序：本数组与 registry 的尾部顺序**本来就不同**
     *（本数组 `… gemini, zcode, opencode`，registry `… zcode, opencode, gemini`），
     * 故不能要求有序相等；顺序本身在本数组内有语义，由下面的排列体现。
     */
    static AGGREGATE_CHANNELS = Object.freeze([
        'codearts',
        'buddy',
        'workbuddy',
        'lobsterai',
        'qoder',
        'qodercn',
        'trae',
        'cline',
        'loomy',
        'raccoon',
        'minimax',
        // ⚠️ MiniMax Code 国际版（2026-10-15）：与 `minimax` 是**两个 provider**
        //    （账号不互通、API 主机不同）⇒ 必须各自登记，否则它的模型
        //    **永不进聚合目录、静默不可见**（同款陷阱已复发三次：cline → accio → officeace）。
        //
        //    ⚠️⚠️ **但本行只是第 ① 层（模型层归并）**：决定候选表可见性的还有第二道
        //    闸门 —— `WIRED_EXPIRY_PROVIDERS`（`aggregate-expiry.ts`）。minimax 系
        //    （含国际版）**未接入临期折算**（`ProviderRuntime.expiry` 为 `undefined`）
        //    ⇒ 折算恒 `UNUSABLE` ⇒ 它们的候选**仍被本文件那 4 处
        //    `WIRED_EXPIRY_PROVIDERS` 过滤剔掉**。这与国内站**行为一致**（既有设计），
        //    本次不改变它 —— 登记本数组只是让「目录层」两站都在，与国内站同款。
        'minimaxintl',
        'gemini',
        'zcode',
        'opencode',
        // ⚠️ **本 fork 独有**（modelscope，2026-10-16）：`channel: true` ⇒ 必须进聚合目录，
        //    否则它的模型**永不进聚合、静默不可见**。
        //    ⚠️ 2026-10-17（用户明确要求）**已接入 `WIRED_EXPIRY_PROVIDERS`**（折算原语
        //    `modelscopeExpiry`）：此前那句「不接，因没有额度 API ⇒ 折算恒 UNUSABLE」
        //    **已被证伪** —— 真端点是 `/openapi/v1/magicubes/balance`（带 API Key 返
        //    200、随消耗下降）。它属「有余额但不下发到期时间」那一类：有余额即
        //    `NEVER`、烧光即 `UNUSABLE`。
        //    ⚠️⚠️ **代价（用户已知并接受）**：魔粒烧光时**不会被提前剔出轮换**
        //    （平台既不下发重置时刻，也没有别的额度端点）⇒ 耗尽后仍会被选中、失败一次。
        //    ⚠️ **不许用「猜一个每日 UTC+8 零点」消除它** —— 那是凭空造一个上游从未
        //    承诺的重置时刻（本仓库红线「绝不编造数字」）。
        'modelscope',
        // ⚠️ qiniu（七牛云，2026-10-29）：`channel: true` ⇒ 必须进聚合目录，否则它的
        //    模型**永不进聚合、静默不可见**。
        //
        // ⚠️⚠️ **本数组只是第一道门**（模型层归并）。决定「在不在候选表里」的是
        //    `aggregate-expiry.ts` 的 `WIRED_EXPIRY_PROVIDERS` —— 而 qiniu **刻意不进
        //    那张表**：七牛云**没有余额端点**（用量只在控制台可见）⇒ 折算恒
        //    `UNUSABLE`，与 cline / raccoon / gemini 同格。它已登记在
        //    `expiry-runtime-parity.spec.ts` 的 `NOT_EXPIRY_WIRED` 豁免表里，
        //    由「豁免理由被验证」那条用例钉住。
        'qiniu',
        // ⚠️ monkeycode（MonkeyCode，2026-11-02）：`channel: true` ⇒ 必须进本清单，
        //    否则它的模型**永不进聚合目录、静默不可见**。
        //
        // ⚠️⚠️ **本数组只是第一道门**（模型层归并）。决定「在不在候选表里」的是
        //    `aggregate-expiry.ts` 的 `WIRED_EXPIRY_PROVIDERS`。
        //
        //    📌 **2026-11-02 三审 F🟡-1 更正**：这段注释原写「monkeycode **刻意不
        //    进**那张表」，**已过期** —— 三家（`monkeycode` / `monkeycodeintl` /
        //    `baizhi`）早已补进 `WIRED_EXPIRY_PROVIDERS`（`aggregate-expiry.ts:259-261`）
        //    与 `provider-expiry.ts` 的 `createProviderExpiry()`（折算原语
        //    `monkeycodeExpiry`）。当时的理由「wallet 报文只有标量、没有到期时刻」只对
        //    一半：真正接入的是**每日额度的重置时刻**（次 UTC+8 零点，`nextUtc8DayStartMs`），
        //    不是积分包的到期时间 ⇒ 属「有余额但不下发到期时间」那一类：有额度即
        //    `NEVER`、烧光即 `UNUSABLE`。
        //    ⚠️ 该陷阱（只改本数组、忘了那张表 ⇒ 候选层被静默剔掉）在本仓库已复发 5 次。
        'monkeycode',
        // ⚠️ monkeycodeintl（MonkeyCode 国际站，2026-11-02 拆站）：与 `monkeycode`
        //    **逐字同构** —— 同一套代码的另一部署（`proxy.monkeycode-ai.net` 实测
        //    与 .com 一样对 `GET /v1/models` 回 405），`channel: true` ⇒ 必须进本清单。
        //    ⚠️ **已进** `WIRED_EXPIRY_PROVIDERS`（同上，2026-11-02 三审 F🟡-1 更正），
        //    折算原语与国内站共用（`monkeycodeExpiry`），但必须传 `MONKEYCODE_INTL`
        //    —— 两站账号池不互通、域名不同（国际站 cookie 打国内站回 401）。
        'monkeycodeintl',
        // 百智云（2026-11-02）：`channel: true` ⇒ 必须进本清单，否则它在聚合目录里
        // 永远不可见（**静默**）。它是 `x-api-key: sk-…` 的按量付费网关，
        // 与 MonkeyCode 两站的 oma_ 凭据/每日额度完全无关，只是同源上游。
        'baizhi',
        // officeace（2026-10-12）：华为 MaaS 云端直连渠道，`channel: true`
        // ⇒ 必须进聚合目录，否则它的模型**永不进聚合、静默不可见**。
        // ⚠️ 本数组**只是第一道门**（模型层归并）。真正决定「在不在候选表里」的是
        //    `aggregate-expiry.ts` 的 `WIRED_EXPIRY_PROVIDERS`：
        //      ① **轮换候选**的闸门 = `aggregate-expiry.ts` 的「未接入 ⇒ `UNUSABLE`」短路
        //         （下面 `candidatesFor` 的建池处**不**按它过滤 —— 未接入渠道由那条短路
        //          折算成 `UNUSABLE`，再由 `rankCandidates` 剔除）；
        //      ② 本文件另有 **4 处**按它过滤（探测排序 / 面板候选 / 虚拟模型播报 /
        //         选择器价格后缀），管的是面板与元数据面。
        //    只加本数组是**无效接线**，症状静默；且「渠道会进聚合目录」**只在它的模型
        //    与已接入渠道共用规范名时成立** —— **独有模型**会被 `refreshCatalog` 的
        //    `.some(...)` 过滤整个剔掉，连目录都进不去。
        // ✅ officeace 白名单**已于 2026-10-13 补齐**（`026a7db` "feat(officeace):
        //    接入聚合轮换"）：折算原语 `officeaceExpiry`（与 buddy 系同形，逐包
        //    `expiresAt`）+ `WIRED_EXPIRY_PROVIDERS` + `provider-expiry.ts` 的
        //    `createProviderExpiry()` 三处同改，后两者的一致性由
        //    `expiry-runtime-parity.spec.ts` 真跑 `apply()` 锁住。
        //    ⚠️ 本注释此前写着「officeace **未接入**……可接而未接」，那句在
        //    2026-10-13 之后**已过期**（同类陷阱再次出现，见 accio 那条）——
        //    留着它会让人以为聚合里看不到 officeace，故更正。
        'officeace',
        // ⚠️⚠️ accio（阿里 Accio Work，2026-10-13）—— 两件事**都要**做，缺一即静默：
        //    ① 加进本数组（进聚合目录）；
        //    ② 加进 `aggregate-expiry.ts` 的 `WIRED_EXPIRY_PROVIDERS`（进**候选表**）。
        //
        //    ⚠️ **只做 ① 是无效接线**（2026-10-13 合并审计实测）：决定候选可见性的
        //    是 `WIRED_EXPIRY_PROVIDERS` —— 本文件有 4 处按它过滤（探测/候选/虚拟模型/
        //    价格）。当时 accio 的 `PRIMARY_CHANNEL` 与 `CANONICAL_OVERRIDES` 都配对了
        //    （`canonicalKeyFor` 返回 `via: 'patch'` ⇒ 归并到 `qwen3-8-flash`），
        //    但候选层被那道闸门剔掉 ⇒ **用户要的「轮换列表里要有 accio」并没有实现**，
        //    且症状静默（无报错、无日志）。现两处都补齐。
        'accio',
        'autoclaw',
        // ⚠️ AutoClaw 国际版（2026-10-20）：`channel: true` ⇒ 必须进聚合目录，
        //    否则它的模型**永不进聚合、静默不可见**（同款陷阱已复发四次：
        //    cline → accio → officeace → autoclaw）。
        //    与 `autoclaw` 一样**已接入** `WIRED_EXPIRY_PROVIDERS`（三处同改：
        //    本数组 + `aggregate-expiry.ts` 的清单 + `provider-expiry.ts` 的条目）。
        //    ⚠️ `provider-expiry.ts` 里必须传 `AUTOCLAW_INTL` —— 传国内版会用国内
        //    基址查国际账号余额（410000）⇒ 折算恒 `UNUSABLE` ⇒ 又回到静默不可见。
        'autoclawintl',
        // ⚠️ **AStudio**（讯飞 AstronStudio，2026-10-20 **改判**）
        //
        // 原注释（2026-10-16 定案）写着「有意**不进** AGGREGATE_CHANNELS」，三条理由
        // 在 2026-10-20 用户报障后逐条复核，**全部不成立或已不适用**：
        //
        // | 原理由 | 复核结论 |
        // |---|---|
        // | 「模型目录来自上游动态 catalog」 | 与是否接入聚合无关 —— `aggregate-adapter` 读的是 `listModels()`（本家适配器已实现），不关心它内部怎么取 |
        // | 「额度语义不同」 | **当时是没查证**。实测 `/points/balance` 三池各带 `*NextExpireTime`（赠送池实测 `"2026-11-20T01:50:14"`），与 buddy 系同形，`sharedPackageExpiry` 直接适用 |
        // | 「失效语义不同（HTTP 200 + code 80000 = 需重登）」 | 只影响**额度读数失败时**的文案分流（`fetchAstudioBalanceDetailed` 的 terminal 判定），与「该渠道何时作废」的折算无关 |
        //
        // ⚠️ 第 4 条原理由是「两处均未补齐」—— 那是**当时的实现状态**，不是设计约束。
        //    本次三处同时补齐：本数组 + `WIRED_EXPIRY_PROVIDERS` + `createProviderExpiry()`
        //    的 `astudioExpiry`（缺任一处都静默失效，见上面 accio/autoclaw 的教训）。
        //
        // ⚠️⚠️ **只加本数组是无效接线**（2026-10-13 合并审计实测）：决定候选可见性的
        //    是 `WIRED_EXPIRY_PROVIDERS` —— 本文件有 4 处按它过滤。用户报障
        //    「astudio 缺永久/长期/临期三档」的直接成因之一就是这条「有意不接入」。
        'astudio',
        // ⚠️ **Codely**（Unity，2026-10-22 A6）：推理 / 目录 / 余额 / 签到 / 续期全部已接线，
        //    `channel` 已翻 `true` ⇒ **必须进本数组**，否则它的模型**永不进聚合目录**。
        //    ⚠️ 但**不进** `WIRED_EXPIRY_PROVIDERS`：它的余额端点**不下发任何到期时间**
        //    （`expiredTime` 是空串），而候选表的第一判据就是临期档 ⇒ 它的候选
        //    会被那 4 处 `WIRED_EXPIRY_PROVIDERS` 过滤剔掉（**与 minimax 系列当前行为一致**）。
        //    ⇒ 目录层有它、轮换候选层没它；上游一旦开始下发到期时间，
        //    补一个折算原语 + 两处登记即可。
        'codely',
        // ⚠️ Magicrew（超级麦吉，2026-10-29）：与 accio / officeace / autoclaw 同款，
        //    **只加本数组不够** —— 决定候选表可见性的是 `aggregate-expiry.ts` 的
        //    `WIRED_EXPIRY_PROVIDERS`，漏了它 ⇒ 折算恒 UNUSABLE ⇒ 该渠道静默消失。
        'magicrew',
        // ⚠️ **MagiCrew 国际版**（`magicrewintl`，2026-11-01）：与 `magicrew` 是
        //    **两个 provider**（host 不同、账号体系物理隔离）⇒ 必须各自登记，
        //    否则国际站的模型**永不进聚合目录、静默不可见**
        //    （同款陷阱已复发五次：cline → accio → officeace → autoclaw → magicrew）。
        //    ⚠️ 与 `magicrew` 一样**不只加本数组**：还要进 `aggregate-expiry.ts` 的
        //    `WIRED_EXPIRY_PROVIDERS` 与 `provider-expiry.ts` 的条目，
        //    且后者必须传 `MAGICREW_INTL`（传国内版会拿国内基址查国际账号余额）。
        'magicrewintl',
        // ⚠️ 腾讯 Marvis（2026-11-09，本 fork 独有）：`channel: true` ⇒ 必须进本数组，
        //    否则它的模型**永不进聚合目录、静默不可见**。
        //    ⚠️⚠️ **本数组只是第一道门**（模型层归并）。决定「在不在候选表里」的是
        //    `aggregate-expiry.ts` 的 `WIRED_EXPIRY_PROVIDERS` —— Marvis 已接入
        //    （折算原语 `marvisExpiry`，属「有余额但不下发到期时间」那一类：
        //    有余额即 `NEVER`、烧光即 `UNUSABLE`）。
        'marvis',
    ]);
    /**
     * 本插件注册的渠道 id（`aggregate` 与 `jet-hub-auto` 自身除外）。
     *
     * ⚠️ 先取 `listProviders()` 的**存活路由**再与白名单取交集：这样宿主没装载的渠道
     * 不会进目录（否则会广告出连适配器都没有的模型），同时**排除**别的插件的 provider。
     */
    providerIds() {
        let alive;
        try {
            alive = new Set(this.ctx.llm.listProviders().map((info) => info.id));
        }
        catch {
            // `listProviders` 缺席或抛错时退回空表 —— 目录为空比崩溃好（调用方会看到
            // 只有 auto 的聚合目录，用户仍可用 auto 与其它 provider 直连）。
            alive = new Set();
        }
        return AggregateAdapter.AGGREGATE_CHANNELS
            .filter((id) => alive.has(id) && id !== AGGREGATE_PROVIDER && id !== 'jet-hub-auto');
    }
    /**
     * 对外播报虚拟模型（含 `auto`），**套用户黑名单**。
     *
     * ## ⚠️⚠️ 2026-10-16：另加一条「**全部候选都是「无临期积分且没打开」**⇒ 不播报」
     *
     * 用户验收反馈原话：「默认不参与轮换的无临期模型（没有一个打开轮换）则**不显示在
     * 选择模型的列表中的聚合模型下属的列表中**」。
     *
     * ### 为什么这条**不违反**「候选全被拒 ≠ 关闭模型」的成文不变式（判据是**分档**）
     *
     * 两种「没有任何候选在轮换」必须分开对待 —— 这是本次改动的**全部要害**：
     *
     * | 情形 | 选择器 | 理由 |
     * |---|---|---|
     * | 用户**主动**把候选全拒（`rejected`） | **仍播报** | 那是既有成文不变式（`jet-hub-store.ts` 的「候选全被拒 ≠ 关闭模型」）。模型留在选择器里，用户选中它拿到**如实**报错，回面板重新打开即恢复 —— 若藏起来，恢复入口就消失了 |
     * | 候选**全是**「无临期积分且用户没打开」（`default-rejected`） | **不播报** | 用户**从未**对该模型做过任何决定，它进选择器只会得到「没有任何可用候选」（第 4 种原因的报错）。⚠️ 它**仍在聚合面板里**（那才是唯一的打开入口），故**恢复路径没有丢** |
     * | 混合（一部分被拒、一部分默认） | **仍播报** | 里面含用户**主动**做的决定 ⇒ 归第一档 |
     *
     * ⇒ 判据是「**所有**候选都 `default-rejected`」，**不是**「没有候选在轮换」。
     * ⚠️ 别把它简化成后者 —— 那会把「用户主动全拒」的模型也藏掉，正是上面那张表第一行禁止的。
     *
     * ⚠️ **只作用于本方法（模型选择器）**：
     *   - `describeCatalog`（聚合面板）**不受影响** —— 面板必须能看到并打开它们；
     *   - `listAllModels`（设置页的开关清单）与 `provider.status` 的 `total` **不受影响**
     *     —— 目录身份保持稳定（`this.catalog` 不随门控漂移，这是上面那份不变式的另一半）。
     */
    async listModels(provider) {
        // ⚠️⚠️ **「聚合供应商整体关闭」必须在这里短路**（Gitee issue IKP8OF）。
        //
        // 本家手写 `listModels`（不走 `model-catalog.ts` 的共享骨架），故必须显式判一次。
        // 实测遗漏形态：关闭聚合后新增一条链路 ⇒ 目录长出新的 combo ⇒
        // 它**不在**旧黑名单里 ⇒ 仍可选。本文件虽有 `maintainProviderClosedState`
        // 异步补写黑名单，但那条路有**两个前置条件**（黑名单非空 + 覆盖上一次全量目录），
        // 且补写是 fire-and-forget（落盘失败只记 warn）⇒ 存在「补写落地之前」
        // 的窗口，窗口内新链路**可被选中**。意图判据没有这个窗口。
        //
        // ⚠️ 放在 `catalogForListModels()` **之前**：关闭态下连目录读取都不必等。
        if (this.options.accountPool.providerClosedFor?.(AGGREGATE_PROVIDER) === true)
            return [];
        const models = await this.catalogForListModels();
        const disabled = this.options.accountPool.disabledModelsFor(AGGREGATE_PROVIDER);
        const entries = [];
        for (const combo of models) {
            if (disabled.has(combo.id))
                continue;
            /**
             * issue #36：把**已经算出来**的窗口带上（供 OpenAI 网关 `/v1/models`
             * 使用）。这里**刻意不触发新的解析** —— `contextWindowFor()` 可能要打
             * 全部成员的上游，放在目录列表里会拖慢每一次 `listModels`；只读缓存，
             * 未命中就不声明（与「未知」同义，不猜）。
             */
            const contextWindow = this.cachedContextWindowOf(combo.id);
            const entry = {
                provider,
                id: combo.id,
                name: combo.name,
                inputModalities: ['text', 'image'],
                ...contextWindow === undefined ? {} : { contextWindow },
            };
            entries.push(entry);
        }
        return entries;
    }
    /**
     * 模型选择器用的目录：**缓存新鲜就同步返回；不新鲜就先返旧目录、后台补算**。
     *
     * ## ⚠️⚠️ 为什么不能在这里 `await refreshCatalog()`（2026-10-18，实测 7 秒）
     *
     * 实测排障日志：
     * ```
     * [buildModelCatalog] provider=aggregate 全部完成：listModels=…ms，总耗时=7028ms
     * [buildModelCatalog] provider=loomy     全部完成：…              总耗时=6852ms
     * ```
     * 两者**同步出现且数值相近** ⇒ 共享同一个下游。真实机制（核对代码得出）：
     * `refreshCatalog` 会**逐渠道 `await ctx.llm.listModels(provider)`**，即每个渠道
     * 一次**远端目录读取**（`loomy` 的 `listModels` → `loadModels()` →
     * `fetchRemoteModels()` 真发网络请求）。聚合的总耗时 = 各渠道目录读取之和，
     * loomy 那 6852ms 是其中最大的一项 ⇒ 宿主 `buildModelCatalog` 里
     * `provider=aggregate` 这一个分组就把它的选择器拖住整 7 秒，而 `auto` 这类
     * 不需要目录的东西也被一起拖住。
     *
     * ⇒ `listModels` **不再等**：先播报**已知**目录（冷启动时可能只有 `auto`），
     * 折算/读取交给后台，落地后下一次 `listModels` 自然带上它。
     *
     * ## 三条口径（缺一条都会让某条既有行为漂移）
     *
     * 1. **缓存新鲜 ⇒ 完全同步返回**（`isCatalogFresh`，与 `refreshCatalog` 的短路
     *    **是同一个判据**）—— 常见路径（60 秒内重复打开选择器）行为与改前逐字相同；
     * 2. **不新鲜 ⇒ 返回已知目录 + 起一次后台刷新**，**不 await**；
     * 3. ⚠️ **后台任务必须复用 {@link refreshCatalog}**，不另写折算+读取逻辑 ——
     *    它已经是「重新推导 + 清缓存 + 补写关闭态」的**唯一**入口，另写一份会让两条路
     *    的上游行为分叉。
     *
     * ## ⚠️ 为什么**不传 signal**
     *
     * 后台任务没有调用方要通知（`listModels(provider)` 的契约里根本没有 signal 通道），
     * 传了反而是错的。而不传**不会**破坏 `refreshCatalog` 里那段 abort 铁律：
     * 那段逻辑由 `signal?.throwIfAborted()` 与 `isAbortLike(error, signal)` 组成，
     * `signal` 为 `undefined` 时两者都**静默不做任何事** ⇒ 逐渠道真实的读取失败仍照旧
     * 只记 warn 并跳过（既有语义），AbortError 也不会被误吞成目录缓存 —— 因为**没有**
     * AbortError 可言（没有 signal 就没有取消源）。
     *
     * ## ⚠️ 单飞（不得并发两次）
     *
     * 选择器可能在后台那一轮还没跑完时被再开一次（宿主对目录的调用是高频的）。
     * 若每次不新鲜都起一轮，就会对**十几个渠道**并发扇出（正是
     * `AGGREGATE_CATALOG_TTL_MS` 注释里要防的形态）⇒ 必须靠 {@link catalogRefreshInFlight}
     * 合并成一轮。
     *
     * ## 行为代价（如实登记）
     *
     * 冷启动（或距上次成功读取超过 60 秒）后的**第一次**打开选择器，聚合分组里
     * 可能**只有 `auto`**，虚拟模型会在后台读取完成后出现（用户再开一次即见）。
     * 这是「目录不再同步等上游」的必然代价，与 `auto-adapter.ts` 的
     * `resolveModel` 那次修复（实测 70 秒）同一取舍。
     */
    async catalogForListModels() {
        const now = this.options.now?.() ?? Date.now();
        // ⚠️ 与 `refreshCatalog` **同一个判据**（含 `isCatalogFreshFor` 的失效腿）——
        //    两处若不一致，用户改完面板开关后 `refreshCatalog` 想去重推、而这里却
        //    认为「还新鲜、不必起后台那一轮」⇒ 失效形同虚设。
        //    ⚠️ 本方法**无论新鲜与否都返回旧目录**（`this.catalog`）⇒ 用带失效的判据
        //    不会让用户看到内容变少，只是多起一次后台推导。
        if (isCatalogFreshFor(AGGREGATE_PROVIDER, this.catalogAt, now, this.options.catalogTtlMs ?? AGGREGATE_CATALOG_TTL_MS)) {
            return this.catalog;
        }
        this.startBackgroundCatalogRefresh();
        return this.catalog;
    }
    /**
     * 起一轮后台目录刷新（幂等：已有在跑的一轮就**不**再起）。
     *
     * ⚠️ 见 {@link catalogForListModels}：**必须复用** {@link refreshCatalog}。
     * ⚠️ **必须 `.catch()`**：这是 fire-and-forget，未捕获的 rejection 会变成
     *    unhandled rejection 并可能打崩进程（与注册预热同一口径）。
     * ⚠️ 清在飞标记：失败后下一轮 `listModels` 必须仍能再试一次
     *    （否则一次瞬时失败会把目录**永久**冻在空目录上 —— 那是本仓库反复修过的
     *    「单向门」形态）。
     *
     * ## ⚠️⚠️ 「清标记」必须有**两条**路径：settle 与**预算到期**
     *
     * 初版只有 `.finally`，即假设「一轮刷新**总会结束**」。上游会**永不 resolve**
     * （实测 `loomy` 的目录读取挂住）⇒ `.finally` 永不执行 ⇒ 标记永不清 ⇒
     * 此后**所有** `listModels` 都不再起后台刷新 ⇒ 目录永久冻在冷帧，零报错。
     *
     * ⇒ 这里同时 arm 一份放弃等待预算（{@link withBackgroundDeadline}）：
     * - **settle**（成功或失败）⇒ 清标记、正常返回；
     * - **预算到期** ⇒ 清标记、记一条 warn、**保留旧目录**。被放弃的那一轮若日后
     *   真的落地，仍会正常写 `this.catalog` 并广播（不丢结果）。
     *
     * ⚠️ 清标记时比对 {@link catalogRefreshTicket}：被放弃那一轮的 `.finally` 迟到时，
     *   绝不能把**新那一轮**的单飞闸门提前打开（那会重新引入扇出）。
     */
    startBackgroundCatalogRefresh() {
        if (this.catalogRefreshInFlight)
            return;
        this.catalogRefreshInFlight = true;
        const ticket = ++this.catalogRefreshTicket;
        /** 只有「我这一轮仍是在飞那一轮」时才清标记（见方法头最后一段）。 */
        const releaseIfCurrent = () => {
            if (this.catalogRefreshTicket !== ticket)
                return;
            this.catalogRefreshInFlight = false;
        };
        const budgetMs = this.options.backgroundRefreshTimeoutMs ?? AGGREGATE_BACKGROUND_REFRESH_TIMEOUT_MS;
        void withBackgroundDeadline(this.refreshCatalog(), budgetMs).then(
        // ⚠️ `.then(onOk, onErr)` 而不是 `.then().catch().finally()`：后者的 `finally`
        //    在「预算到期」时**也会**跑到（那正是我们要的「两条路径都清」），但也意味着
        //    迟到的真实结果会在标记已清之后再写一次 —— 那是**无害**的（目录本就该更新）。
        //    这里显式分开两条，是为了让「到期」与「失败」的日志可区分。
        () => { releaseIfCurrent(); }, (error) => {
            // ⚠️ 到期时**不**把旧目录清空（后台刷新失败保留旧值，这是本适配器的既有口径）。
            if (isBackgroundDeadlineError(error)) {
                this.ctx.logger?.warn?.(`[aggregate] 后台刷新目录超过 ${budgetMs}ms 仍未返回，本轮放弃等待`
                    + '（保留当前已知目录；上游若稍后返回，其结果仍会被采用并广播）');
            }
            else {
                this.ctx.logger?.warn?.(`[aggregate] 后台刷新目录失败（不影响本次目录播报）：${String(error)}`);
            }
            releaseIfCurrent();
        });
    }
    /**
     * **记录「刚发完一条」**，并排一次后台预热。
     *
     * 只在**派发真的成功**时调用（见 `dispatch` 的成功出口）。这样预热只在用户
     * 正在用这条链路时跑，避免离线几天还一直在打上游。
     */
    notePrewarm(modelKey) {
        this.prewarmModel = modelKey === undefined || modelKey === null ? null : String(modelKey);
        this.schedulePrewarm();
    }

    /**
     * 排一次预热（单飞：已有在等的就重排，不叠表）。
     *
     * ⚠️ 每次发完消息都会重排 ⇒ 连续对话时**永远不会真正触发**（下一次发消息把
     *    定时器重置了）—— 这正是想要的：连续对话时缓存本来就是热的
     *    （`lastRealPrepareAt` 那半 TTL 内直接跳过），预热只服务于「用户停下来了，
     *    过一会儿才会再发」这个间隙。
     */
    schedulePrewarm() {
        if (this.prewarmTimer !== null)
            clearTimeout(this.prewarmTimer);
        const timer = setTimeout(() => {
            this.prewarmTimer = null;
            void this.warmNow();
        }, PREPARE_PREWARM_DELAY_MS);
        /* ⚠️ 后台常驻任务，与 `withBackgroundDeadline` 同约定：必须 unref，
           否则这个定时器会**撑住事件循环**、让引擎无法干净退出。 */
        timer.unref?.();
        this.prewarmTimer = timer;
    }

    /**
     * **后台重做一次准备阶段**（不阻塞、不抛错、单飞）。
     *
     * ⚠️ 三步与 `prepareCall` **逐字对应**（目录 → 模型元数据 → 候选排序）——
     *    预热的价值就是把这三步的**结果缓存**提前填热，步骤必须与真实发消息时
     *    完全相同，少一步就等于预热了个空的。
     * ⚠️ **失败只记一条 warn**：预热是锦上添花，不能把真实发消息的报错搞复杂，
     *    也不能让它抛成 unhandledRejection。
     */
    async warmNow() {
        const model = this.prewarmModel;
        if (model === null || model === '' || this.prewarmInFlight.has(model))
            return;
        /* ⚠️ 距上次**真实**请求不到半个 TTL（30 秒）⇒ 缓存仍新，跳过。
           否则连续对话时预热会和真实请求重复打上游余额探测。 */
        const now = this.options.now?.() ?? Date.now();
        if (now - this.lastRealPrepareAt < AGGREGATE_TTL_MS / 2)
            return;
        this.prewarmInFlight.add(model);
        try {
            await this.ensureCatalog();
            await this.resolveModel(AGGREGATE_PROVIDER, model);
            await this.candidatesFor(model);
        }
        catch (error) {
            this.ctx.logger?.warn?.(`[aggregate] 预热「${model}」失败（不影响发消息，下次会自动重试）：${String(error?.message ?? error)}`);
        }
        finally {
            this.prewarmInFlight.delete(model);
        }
    }

    /**
     * **不套黑名单**的全量目录 —— 设置页要用它渲染开关。
     *
     * ⚠️ 与其余 14 个适配器的同名方法同约定：被用户关闭的链路也必须出现在这里，
     * 否则用户在设置页**连开关都摸不着**（`jet-hub-rpc.ts` 对 `model.list` 的
     * 注释记录了该缺陷）。
     * ⚠️ 必须是**同步**方法（`jet-hub-rpc.ts` 的 `ModelCatalogSource` 契约要求），
     * 故只读上一次读取结果（由 {@link listModels} 刷新）。
     */
    listAllModels() {
        return this.catalog.map((model) => ({ id: model.id, name: model.name }));
    }

    /**
     * 链路诊断快照（用户 2026-12-06 要求）：四类冷却 + 最近几轮的派发时间线。
     *
     * ## 为什么把四张表合成一个结构
     *
     * 它们语义不同（失败记忆 / 零输出 / 首字超时 / 临时软降级），但用户要回答的是
     * **同一个问题**：「这个渠道现在为什么没被用、还有多久恢复」。
     * 分四块显示等于让用户自己去拼，所以统一成 `{provider, model, kind, label, remainMs}`。
     *
     * ## ⚠️ `failureMemory` 只存到期时刻，丢了失败类型
     *
     * `noteFailure` 写的是 `Map<key, untilMs>`，没记「是限流还是额度用尽」
     * ⇒ 面板对该表只显示「冷却中 / 还剩多久」，**不猜原因**（猜错比不说更糟）。
     * 其余三张表本身带语义，如实标注。
     */
    diagnostics(modelKey) {
        const now = this.options.now?.() ?? Date.now();
        const rows = [];
        const push = (map, kind, label) => {
            if (!map || typeof map[Symbol.iterator] !== 'function') return;
            for (const [key, until] of map) {
                if (typeof until !== 'number' || until <= now) continue;
                const parts = String(key).split('\u0000');
                rows.push({
                    provider: parts[0] ?? '',
                    model: parts.slice(1).join('\u0000'),
                    kind,
                    label,
                    untilMs: until,
                    remainMs: until - now,
                });
            }
        };
        push(this.failureMemory, 'failure', '失败冷却');
        push(this.zeroOutputCooldowns, 'zero-output', '零输出冷却');
        push(this.firstTokenCooldowns, 'first-token', '首字超时冷却');
        push(this.transientDemotions, 'transient', '临时降级（只排后）');
        rows.sort((a, b) => a.remainMs - b.remainMs);
        /* 候选构成（用户 2026-12-07 要求）：「8 个成员 → 6 个进候选，另外 2 个为什么没进」。
           ⚠️ 只回传**指定链路**的构成；`modelKey` 未指定时回空（面板总是带着 modelKey 来问）。 */
        const audit = modelKey === undefined ? undefined : this.candidateAudit.get(modelKey);
        /* 「正在排序」那张表（用户 2026-12-13 要求）：只回**指定链路**的候选序；
           没有 `modelKey` 时没有「哪个链路」可言，故不给（返回 `undefined`）。 */
        const order = modelKey === undefined ? undefined : this.#orderSnapshotOf(modelKey, now);
        return {
            cooldowns: rows,
            trace: this.dispatchTracer.snapshot(modelKey),
            ...(audit === undefined ? {} : { candidates: audit }),
            ...(order === undefined ? {} : { order }),
            now,
        };
    }

    /**
     * 某成员此刻的冷却状态（**只读**，四张表合成一个判据）。
     *
     * 三张「别选它」的表 ⇒ `frozen`（`applyCooldown` 会折算成 `UNUSABLE`，离开轮换）；
     * 软降级表 ⇒ `demoted`（只排到队尾，仍可被选中）。
     * ⚠️ 顺序即优先级：同时命中多张表时按上面的顺序取第一条，与 `diagnostics()` 的
     *    `push` 顺序一致（同一个成员不会在两张表里同时有意义，但顺序必须确定）。
     */
    #cooldownStateOf(provider, model, now) {
        const key = `${provider}\u0000${model}`;
        const tables = [
            [this.failureMemory, 'failure', '失败冷却'],
            [this.zeroOutputCooldowns, 'zero-output', '零输出冷却'],
            [this.firstTokenCooldowns, 'first-token', '首字超时冷却'],
        ];
        for (const [map, kind, label] of tables) {
            const until = map?.get?.(key);
            if (typeof until === 'number' && until > now)
                return { state: 'frozen', kind, label, untilMs: until, remainMs: until - now };
        }
        const demoteUntil = this.transientDemotions?.get?.(key);
        /* ⚠️ 软降级与前三张表合并成**一个** `frozen` 状态（用户 2026-12-13 要求）：
           「假设某个渠道被冻结了，就把它排在最下面…有冷却的话加上冷却时间」——
           对他而言「别选它」和「先别选它」都是「现在轮不到它」，只是 `label` 说清区别。
           排序表因此只有「正常（不带时间）/ 冻结（带时间并在最后）」两种行。 */
        if (typeof demoteUntil === 'number' && demoteUntil > now)
            return { state: 'frozen', kind: 'transient', label: '临时降级（只排后）', untilMs: demoteUntil, remainMs: demoteUntil - now };
        return { state: 'ready' };
    }

    /**
     * 「正在排序」快照：把这条链路的候选按**实际派发顺序**列出来（用户 2026-12-13 要求）。
     *
     * ## 顺序从哪来（优先级从高到低）
     *
     * | 来源 | 何时用 | 说明 |
     * |---|---|---|
     * | `lastOrder` | 这条链路派发过 | 上一轮**真的**按它发出去的顺序（含轮转/锁座/降级） |
     * | `rankCache` | `order === 'expiry'` 且算过临期序 | 与 `#applyRankCache` 同一张表 |
     * | `combo.models` | 其余情况 | 链路成员的声明序（= `manual` 模式下真正的派发序） |
     *
     * ⚠️ 成员表变了（用户增删成员）时，旧顺序里已经不存在的成员**丢掉**、新成员
     *    **按声明序追加**，绝不让面板显示一个已经不在链路里的候选。
     * ⚠️ 冻结/降级的成员**排到最后**：与派发时的语义一致 —— `frozen` 的三张表会把候选
     *    折算成 `UNUSABLE`（离开轮换），`demoted` 只是挪到队尾。面板上它们照样在，
     *    并带上剩余冷却时间；正常成员不带时间（用户明确要求）。
     */
    #orderSnapshotOf(modelKey, now) {
        const combo = this.catalog?.find?.((entry) => entry.id === modelKey);
        if (combo === undefined || !Array.isArray(combo.models) || combo.models.length === 0)
            return undefined;
        const keyOf = (row) => `${row.provider}\u0000${row.model}`;
        const members = combo.models.map((member) => ({ provider: member.provider, model: member.model }));
        const declared = members.map(keyOf);
        const known = new Set(declared);
        /** 把一份「顺序表」对齐到当前成员表：不在链路里的丢掉、重复的丢掉。 */
        const align = (rows) => {
            const seen = new Set();
            const out = [];
            for (const row of rows) {
                const key = keyOf(row);
                if (!known.has(key) || seen.has(key))
                    continue;
                seen.add(key);
                out.push(key);
            }
            return { order: out, missing: declared.filter((key) => !seen.has(key)) };
        };
        let base = declared;
        let source = 'declared';
        let at;
        const last = this.lastOrder.get(modelKey);
        if (last !== undefined && Array.isArray(last.rows)) {
            const aligned = align(last.rows);
            if (aligned.order.length > 0) {
                base = [...aligned.order, ...aligned.missing];
                source = 'dispatch';
                at = last.at;
            }
        }
        if (source === 'declared' && combo.order === 'expiry') {
            const hit = this.rankCache.get(modelKey);
            if (hit !== undefined && Array.isArray(hit.order)) {
                const aligned = align(hit.order);
                if (aligned.order.length > 0) {
                    base = [...aligned.order, ...aligned.missing];
                    source = 'rank';
                    at = hit.at;
                }
            }
        }
        const rows = [];
        const frozen = [];
        /* 冷却表能答的「为什么轮不到」只有四张（失败 / 零输出 / 首字超时 / 软降级）。
           另外几种**与冷却无关**的不可用不会进那四张表，只能从候选构成记账里取：
           渠道被关闭 / 模型被关 / 查不到账号 / 额度查不出 / 额度用尽 / 只用临期模式下被剔。 */
        const audit = this.candidateAudit.get(modelKey);
        const auditWhy = new Map();
        if (audit !== undefined && Array.isArray(audit.excluded)) {
            for (const row of audit.excluded) {
                if (typeof row?.provider !== 'string' || row.kind === undefined)
                    continue;
                auditWhy.set(`${row.provider}\u0000${row.model}`, row);
            }
        }
        /**
         * **本地就能判的两种「用不了」**：不必等一次派发，也不必打网络。
         *
         * 用户 2026-12-14 的原话说的是「**还没开始使用模型的时候**就列出来」——
         * 而 `candidateAudit` 只在 `candidatesFor` 跑过之后才有值（那是派发/预热路径）。
         * 只靠它等于把「没开始用」这个前提又说回原样。
         *
         * 这两条判据都是**纯本地同步**的（账号池内存表 + 关闭表），零网络、零时序：
         * - `providerClosedFor`：渠道被关（卡片开关）或冻结（管理渠道 → 冻结）；
         * - `listAccountsByProvider`：这个渠道一个账号条目都没有。
         *
         * ⚠️ 只查这两种。**余额 / 临期额度必须打上游**，不能在这里做 ——
         *    那会把一次面板打开变成十几个网络请求（正是 `availableByModel` 要串行
         *    探测、`prepareBudgetMs` 要兜底的那笔开销）。查不到额度的那种，
         *    等派发一次之后由 `candidateAudit` 补上。
         */
        const accountPool = this.options.accountPool;
        const localWhyOf = (provider) => {
            try {
                if (accountPool?.providerClosedFor?.(provider) === true)
                    return { kind: 'channel-closed' };
                const rows = accountPool?.listAccountsByProvider?.(provider);
                if (Array.isArray(rows) && rows.length === 0)
                    return { kind: 'no-account' };
            }
            catch {
                // 账号池查询失败 ⇒ 不猜（当作可用来展示，与 availableByModel 的取舍一致）。
            }
            return undefined;
        };
        for (const key of base) {
            const [provider = '', model = ''] = key.split('\u0000');
            const cooldown = this.#cooldownStateOf(provider, model, now);
            /* 用户 2026-12-14 要求：**没开始用链路时就该列出来**。
               原先只标「冷却中」的成员，而「渠道关了 / 模型关了 / 没账号 / 额度没了」
               这些成员在**第一次用之前**根本不出现在表里 —— 等到第一次用过、候选构成
               记账写下来才现身。那样面板对「这条链路现在到底能不能跑」是哑的。
               ⇒ 冷却表优先（它有准确到期时刻）；没有冷却时才回落到候选构成记账。 */
            if (cooldown.state !== 'frozen') {
                /* 先看派发记账（它含余额类原因、更准），没有再退回本地判据。 */
                const why = auditWhy.get(key) ?? localWhyOf(provider);
                if (why !== undefined) {
                    const label = ORDER_UNAVAILABLE_LABELS[why.kind];
                    if (label !== undefined) {
                        frozen.push({
                            provider,
                            model,
                            state: 'frozen',
                            kind: why.kind,
                            label,
                            ...(typeof why.untilMs === 'number' ? { untilMs: why.untilMs, remainMs: why.untilMs - now } : {}),
                        });
                        continue;
                    }
                }
            }
            const row = { provider, model, ...cooldown };
            if (row.state === 'frozen')
                frozen.push(row);
            else
                rows.push(row);
        }
        /* 冻结的在最下面，按「最快恢复」排（与冷却表同一口径：用户关心还要等多久）。
           ⚠️ 没有到期时刻的（渠道关闭 / 没账号这类）本身不会自己恢复 —— 排在有时间的后面。 */
        frozen.sort((a, b) => (a.remainMs ?? Number.POSITIVE_INFINITY) - (b.remainMs ?? Number.POSITIVE_INFINITY));
        const ordered = [...rows, ...frozen];
        return {
            ...(typeof at === 'number' ? { at } : {}),
            source,
            strategy: combo.order === 'expiry' ? 'expiry' : 'manual',
            total: ordered.length,
            frozenCount: frozen.length,
            rows: ordered,
        };
    }

    /**
     * **手动恢复冷却**（用户 2026-12-13 要求）：「点一下可以恢复所有渠道的冷却」，
     * 以及每行自己的「只恢复这个渠道」。
     *
     * ## 清的是哪几张表
     *
     * 与 {@link diagnostics} 透出的四张表**逐一对齐**（失败 / 零输出 / 首字超时 / 临时降级），
     * 一张不少也一张不多。这是**用户显式要求**的重置：他遇到「明明已经好了还一直不派发」
     * 时唯一的出路原本是重启 App（冷却表是纯内存，重启即忘）。
     *
     * ## ⚠️ 必须顺带清 `choiceCache`
     *
     * `candidatesFor` 的结果缓存 60 秒，里面**已经剔掉了**冷却中的候选 ⇒ 只清冷却表
     * 而不清它，用户点完「恢复」仍会看到「这个渠道还是不用」直到缓存过期
     * ⇒ 按钮看起来是坏的（本仓库反复踩过「改了状态但缓存没清」这个坑）。
     * 顺带清 `lastOrder` 里该链路的记录？**不清** —— 那是「上一轮真的怎么发的」，
     * 是历史事实，不该因为恢复冷却而被抹掉。
     *
     * @param {{provider?: string, model?: string}} [filter] 省略 = 恢复**所有**渠道；
     *   给 `provider` = 只恢复该渠道（`model` 再细到单个模型；面板按渠道清）。
     * @returns {{cleared: number, rows: Array<{provider: string, model: string, kind: string}>}}
     */
    resetCooldowns(filter) {
        const now = this.options.now?.() ?? Date.now();
        const wantProvider = typeof filter?.provider === 'string' && filter.provider !== '' ? filter.provider : undefined;
        const wantModel = typeof filter?.model === 'string' && filter.model !== '' ? filter.model : undefined;
        const cleared = [];
        const tables = [
            [this.failureMemory, 'failure'],
            [this.zeroOutputCooldowns, 'zero-output'],
            [this.firstTokenCooldowns, 'first-token'],
            [this.transientDemotions, 'transient'],
        ];
        for (const [map, kind] of tables) {
            if (map === undefined || typeof map?.delete !== 'function')
                continue;
            /* ⚠️ 先展开成数组再删：边遍历边删 Map 会跳过相邻项。 */
            for (const [key] of [...map]) {
                const parts = String(key).split('\u0000');
                const provider = parts[0] ?? '';
                const model = parts.slice(1).join('\u0000');
                if (wantProvider !== undefined && provider !== wantProvider)
                    continue;
                if (wantModel !== undefined && model !== wantModel)
                    continue;
                map.delete(key);
                cleared.push({ provider, model, kind });
            }
        }
        if (cleared.length > 0)
            this.choiceCache.clear();
        return { cleared: cleared.length, rows: cleared, now };
    }

    /** 虚拟模型的展示名 —— **设置页与解析路径用**（不带倍率，见 {@link pickerNameOf}）。
     *
     * ⚠️ **不加「（单渠道）」之类的后缀**（与 brief 初版的 `nameOf` 不同）：
     * 设计文档 §12.1（`docs/superpowers/specs/2026-10-06-aggregate-provider-design.md`
     * 的「关于 `auto-adapter.ts` 的三处名字」一节）把新 provider
     * 定成「目录展示规范名 + 运行期渠道后缀」**单一形态**，并逐字写死三处的名字都是
     * 规范名（`listModels` / `resolveModel` → `DeepSeek V4.1 Flash`；`prepareCall`
     * → `DeepSeek V4.1 Flash · buddy`）。加后缀会让选择器与服务端目录名不一致，
     * 且 `prepareCall` 会拼出 `…（单渠道） · buddy` 这类双重后缀。
     * 「有没有冗余渠道」是**设置页**的信息（§7.3：按厂商分组、组内按候选渠道数降序、
     * 展开看逐条候选），不该混进模型展示名。
     *
     * ⚠️ 本方法**保持无倍率**：`resolveModel` 与 `describeCatalog` 的返回值被三处
     * 既有断言逐字钉住（`aggregate-adapter.spec.ts:88`、`aggregate-rejections.spec.ts:251`、
     * `aggregate-catalog.spec.ts:21` 全是 `'DeepSeek V4.1 Flash'`），且 `describeCatalog`
     * 的候选子列表**逐条**显示倍率（`candidateRowLabel`）—— 在模型名上再叠一次
     * 会出现「两个倍率」的重复展示。倍率只加在**模型选择器**那一条路径上，
     * 即 {@link pickerNameOf}。
     */
    nameOf(model) {
        return model.name;
    }
    /**
     * 聚合目录**此刻是否可用于「关闭整个供应商」这类写操作**（同步、零 IO）。
     *
     * ## ⚠️⚠️ 为什么必须有这个探测（Critical：`provider.setEnabled` 的冷帧假成功）
     *
     * Task 7 之后 `listModels` **不再同步等上游** ⇒ 冷启动时它立刻返回 `['auto']`。
     * 而 `jet-hub-rpc.ts` 的 `fullCatalogIds` 判据是「远端读到即可」（`remoteError`
     * 为空 ⇒ 认为成功）⇒ 用户在冷帧点「关闭聚合供应商」，黑名单只写进 `auto` 一条，
     * `provider.setEnabled` 返回 `ok:true` / `changedCount:1`，而另外两个虚拟模型
     * **仍然可选**。改前它必然 2000ms 超时 ⇒ `remoteError` ⇒ 走拒绝分支，所以这是
     * **Task 7 重新打开**的 IKJW33 缺陷形态（该文件 `:6298` 的注释明文禁止它）。
     *
     * 同一份冷帧数据还让 `provider.status` 把 `closed` 从**安全方向**（`false`）
     * 翻成危险方向（`true`）—— 两个端点同一个根因，故判据只留**这一处**。
     *
     * ## 判据：**只认「从未成功推导过」**（`catalogAt === 0`）
     *
     * 这是「读到的是不是完整目录」唯一**权威**的本地事实：`catalogAt` 只由
     * `refreshCatalog` 在**跑完一轮逐渠道读取之后**写（与 `this.catalog` 同一处赋值，
     * 两者锁定），而冷帧下上游挂住时它**永远**是 0（那正是本次要防的形态）。
     *
     * ### ⚠️ 为什么**不**把另两个信号算进来（都试过，都会造成更坏的误判）
     *
     * | 候选判据 | 看起来能挡冷帧 | 实际后果 |
     * |---|---|---|
     * | `catalogRefreshInFlight` | ✅ 冷帧必在飞 | 也覆盖「TTL 过期后的稳态」：`listModels` 在目录**非空**时同样会起后台刷新 ⇒ 用户点「关闭聚合」被无故拒绝，而那次关闭本来是完全正确的（旧目录里的模型全都写进黑名单了，新增的由 `maintainProviderClosedState` 补写） |
     * | `catalog.length === 0` | ✅ 冷帧必为空 | 也覆盖「**所有渠道都未登录**」：此时聚合确实一个虚拟模型都没有，用户却再也关不掉聚合供应商（与 `provider.setEnabled` 注释里「无账号供应商永远关不掉」那条既有取舍直接冲突）；而且 `maintainProviderClosedState` 已保证「关掉后新长出来的模型会被自动补写」 |
     *
     * ⇒ 那些更严的判据换来的是**误报**（安全但不可用），而 `catalogAt === 0`
     * 精确命中「读到的必然残缺」这一种状态。
     *
     * ⚠️ 三个条件都只读本适配器自己的内存状态：**零网络、零 await** ⇒
     * `provider.status` 那些「常见路径零网络」的承诺不受影响。
     *
     * ⚠️ 不实现成 `describeCatalogHealth`：那是 cline 专用的「目录**来源**健康度」
     *    诊断（多外部站点拼装），语义与「有没有读到」不同，混用会让两件事的判据漂移。
     */
    catalogReadyForBulkWrite() {
        // ⚠️ 两个字段永远同时写（见 `refreshCatalog`），这里仍显式判两次：
        //    将来若有人只改其中一处的赋值顺序，这条探测也不会静默放行。
        if (this.catalogAt === 0 || this.catalog.length === 0) {
            return {
                ready: false,
                reason: this.catalogAt === 0
                    ? '聚合目录尚未成功推导过（冷启动 / 上游目录读取尚未返回）'
                    : '聚合目录当前为空',
            };
        }
        return { ready: true };
    }
    /**
     * 解析一个 combo —— **目录已有就用它；目录为空时立刻回保守元数据、绝不等待**。
     *
     * 目录**命中**时（热路径）的三条既有口径不变：
     * - `provider`/`id` 必须**按入参回填**（DSH 的 `normalizeModelInfo` 逐字校验，
     *   不符即 `INVALID_MODEL_INFO`）；
     * - `inputModalities` 恒含 `image`：聚合是整池，池里有能看图的渠道，如实声明；
     *   「这次选中的渠道收不收得了图」由分发阶段改道保证；
     * - **档位**声明规范化档位的并集（不是候选集交集，见 {@link aggregateReasoningInfo}）；
     * - **窗口**声明候选集的<u>最大值</u>（不是写死、也不是取小）——
     *   理由与失效形态见 {@link AggregateAdapter.contextWindowFor}。
     *
     * ## ⚠️⚠️ 为什么本方法**不得** `await ensureCatalog`（2026-10-18 复审 + 控制方实测）
     *
     * Task 7 把 `listModels` 改成「先返已知目录、读取转后台」后，排障日志里的
     * `listModels=` 那一格确实降到 1ms —— 但**总耗时仍是 7 秒级**。原因是 DSH 的
     * `buildModelCatalog`（`dsh-api-session-controller/lib/index.js`）的形状是：
     *
     * ```js
     * const models = await ctx.llm.listModels(provider.id)          // ← 1ms（Task 7）
     * const entries = await Promise.all(models.map(async (model) =>
     *   ctx.llm.resolveModelInfo(provider.id, model.id)))           // ← 7 秒全在这里
     * ```
     *
     * 而 `resolveModelInfo` 落到本方法，本方法原先首行就是 `await this.ensureCatalog()`
     * ⇒ 耗时只是从 `listModels=` 那格**搬到了总耗时那格**，用户感知**没有任何改善**。
     * 控制方实测：`listModels` 返回 `["auto"]` 用 1ms，`resolveModel` 仍跑满 407ms
     * （上游卡住时是 7 秒）。
     *
     * ⇒ 与 Task 6 的 `auto-adapter.ts:393` **同构**：目录命中就用；未命中立刻返回
     * 一份**保守元数据**并把读取转后台（复用 {@link startBackgroundCatalogRefresh}）。
     *
     * ## ⚠️ `prepareCall` 路径**不受影响**（发消息必须拿真实目录）
     *
     * `prepareCall` 自己在首行 `await this.ensureCatalog(signal)`（见该方法注释）——
     * 那条路径有 abort 铁律，必须拿到真实目录；本方法只负责**目录加载路径**的
     * 非阻塞。⚠️ 行为差异因此只落在「选择器首次渲染的能力元数据」上（真实代价如实
     * 登记：冷帧下窗口声明的是 {@link AGGREGATE_COLD_CONTEXT_WINDOW} 而不是候选集的
     * 最大值，档位暂不声明）。
     *
     * ## 保守元数据的三条「不撒谎」规则（见 {@link coldModelInfo}）
     *
     * 1. `provider`/`id` 按**入参**回填（DSH 逐字校验，否则 `INVALID_MODEL_INFO`）；
     * 2. **不声明 `reasoning`** —— 档位表要等目录落地才知道，此刻编一份等于替用户
     *    承诺一个可能不存在的档位；
     * 3. 窗口给一个**具名常量**（{@link AGGREGATE_COLD_CONTEXT_WINDOW}），不声称
     *    「目标模型的窗口是多少」。DSH 要求必须声明（`dsh-compaction-basic` 在
     *    `info.context === undefined` 时抛 `TargetPressureConfigError`）⇒ 不能省略。
     *
     * ## ⚠️ abort 语义不变
     *
     * 原先那条 `signal?.throwIfAborted()` 在 `refreshCatalog` 的首行；冷帧**不再进**
     * `refreshCatalog` ⇒ 必须在入口保留一次，否则「已取消的请求仍能拿到元数据」。
     * 热路径的取消仍由 `contextWindowFor` → `capabilityOf` 的
     * `signal?.throwIfAborted()` + `isAbortLike` 逃逸负责（未改动）。
     */
    async resolveModel(provider, model, signal) {
        // ⚠️ 中止必须在最前面查（理由见方法头最后一段）。
        signal?.throwIfAborted();
        // ⚠️⚠️ **目录为空 ⇒ 冷帧**：立刻回保守元数据 + 触后台读取，**不 await**。
        //    这条判据（`this.catalog.length === 0`）与 `ensureCatalog` 的短路判据
        //    **逐字同源** ⇒ 「已有目录」的两条路径不会给出两套答案。
        if (this.catalog.length === 0) {
            this.startBackgroundCatalogRefresh();
            return this.coldModelInfo(provider, model);
        }
        const combo = this.catalog.find((entry) => entry.id === model);
        if (combo === undefined) {
            const available = this.catalog.slice(0, 5).map((entry) => entry.id).join('、');
            throw new LlmError(`aggregate: 未知链路「${model}」。当前可用：${available === '' ? '（无）' : available}`
                + '（完整清单见模型选择器里的「聚合」分组）', 'INVALID_REQUEST');
        }
        return {
            provider,
            id: model,
            name: combo.name,
            inputModalities: ['text', 'image'],
            context: { contextWindow: await this.contextWindowFor(model, combo.models, signal) },
            reasoning: aggregateReasoningInfo(),
        };
    }
    /**
     * **冷帧**（目录尚未推导出来）时 `resolveModel` 的保守元数据。
     *
     * ## ⚠️⚠️ 「保守」的三条硬约束：**可辨识、不撒谎、不编造**
     *
     * | 字段 | 冷帧给什么 | 为什么是这个 |
     * |---|---|---|
     * | `provider` / `id` | **按入参原样回填** | DSH 的 `normalizeModelInfo` 逐字校验；不符即 `INVALID_MODEL_INFO`（整个 provider 分组变成 failure） |
     * | `name` | 该虚拟模型的**规范化展示名** | 用与目录**同一份** `canonicalDisplayName` ⇒ 同一个模型在冷帧与热帧**同名**，不会出现「先是 `glm-5-3`、后是 `GLM-5.3`」的跳变 |
     * | `inputModalities` | `['text', 'image']` | 与热路径同口径：聚合是整池，池里有能看图的渠道；**真正能不能收图由分发阶段改道保证**（`dispatch` 的 `imageTargets`） |
     * | `context.contextWindow` | {@link AGGREGATE_COLD_CONTEXT_WINDOW} | DSH **强制**要求正整数（`dsh-compaction-basic` 在 `context === undefined` 时抛 `TargetPressureConfigError`）⇒ 不能省略；给一个**具名常量**且**不声称**它是目标模型的真实窗口 |
     * | `reasoning` | **不声明**（字段缺席） | 档位表要等目录落地才知道。编一份等于替用户承诺一个可能不存在的档位（`auto-adapter.ts` 的降级路径同一取舍） |
     * | `description` | **不给** | 同上：任何「目标是 xxx」的描述在冷帧都是编造 |
     *
     * ⚠️ **`auto` 与具名虚拟模型走同一份冷帧元数据**（只差 `name`）：冷帧时
     * `this.catalog` 是空的，`auto` 的候选池也就无从谈起 —— 此时若给 `auto` 一个
     * 更「丰富」的元数据，那只能是编的。
     *
     * ⚠️ **不要把本方法当成「永久降级」**：目录落地后（最长 60 秒 TTL，通常远短于
     * 一次选择器的打开时长）下一次 `resolveModel` 就走热路径，窗口与档位都变成真值。
     */
    coldModelInfo(provider, model) {
        return {
            provider,
            id: model,
            /**
             * ⚠️⚠️ **冷帧的展示名必须自己拼，不能直接用 id**（用户 2026-12-08 报障）。
             *
             * 用户原话：「为什么有时候它的链路名字会变成这个？Combo:deepseek 4 1 Flash。」
             *
             * 原来这里 `name: model` ⇒ 冷帧时显示的是**模型 id 原文**
             *（`combo:deepseek-4-1-flash`），而目录落地后同一模型显示「Deepseek 4.1 Flash lian」
             * ⇒ 同一个模型**两个名字来回跳**，用户看到的就是「有时候变成那样」。
             *
             * ⇒ 用与热路径**同一份**展示名规则（`comboNameFromId`）：
             *   去掉 `combo:` 前缀、连字符换空格、每段首字母大写。
             *   它与 `combo-store` 的 `name` 缺省值**逐字同源**
             *   （`normalizeCombos` 在 `row.name` 为空时也是 `id.slice(COMBO_PREFIX.length)`），
             *   故冷帧与「用户没起名」的热帧显示一致，不会再跳。
             *
             * ⚠️ 仍然**不是**编造：这只是 id 的排版，不声称任何「目标渠道」信息。
             */
            name: comboNameFromId(model),
            inputModalities: ['text', 'image'],
            context: { contextWindow: AGGREGATE_COLD_CONTEXT_WINDOW },
        };
    }
    /**
     * `auto` 的候选池：所有虚拟模型的候选**并集**（按 `provider\0realId` 去重）。
     *
     * ⚠️ 与 `candidatesFor` 的 `auto` 分支同语义（那边还要叠加拒绝表过滤；本方法
     *    **不过滤拒绝** —— 窗口声明是「这个池里最大能到多少」，被拒的候选仍在池的
     *    物理能力范围内，且拒绝表随时可能被改回来）。
     * ⚠️ 去重是必要的：同一候选可能归属多个虚拟模型（如同一 realId 同时归入两个
     *    规范名），重复解析虽被 `capabilityCache` 吸收，但会让循环做无用功。
     */

    /**
     * 目录为空时先推导一次（避免 `prepareCall` / 面板在 `listModels` 之前被调用时找不到模型）。
     *
     * ⚠️⚠️ **必须接收并透传 `signal`**（真实缺陷，独立审计实测证伪）：
     *   本方法原先调 `this.refreshCatalog()` **不传 signal** ⇒ **真实请求路径**
     *  （`prepareCall` → 本方法）的中止**不生效** ——
     *   实测「取消于 50ms 仍跑满 312ms 的 `listModels` 才抛错」。
     *   此前只有 `describeCatalog`（面板路径）串了 signal，故 `refreshCatalog`
     *   自己的中止逃逸是对的，但**调用它的真实路径拿不到取消信号**。
     *
     * ⚠️ **2026-10-18 起本方法不再是 `resolveModel` 的调用方**（那会让目录加载
     *    路径同步等上游 7 秒，见 `resolveModel` 的方法头）。现在的调用方只有
     *    **发消息**与**面板**两条路径 —— 它们都**必须**拿到真实目录，故仍同步等待。
     */
    async ensureCatalog(signal) {
        if (this.catalog.length === 0)
            await this.refreshCatalog(false, signal);
    }
    /** 当前的临期探针：注入优先，否则保守返回 UNUSABLE。 */
    expiryProbe() {
        return this.options.expiryProbe ?? (() => Promise.resolve(UNUSABLE));
    }
    /**
     * 绑定「本次候选序」到一次分发。
     *
     * ⚠️ 候选序必须在**这里**算好（`prepareCall` 是异步的）：返回的 `stream` 闭包
     * 契约是**同步返回 AsyncIterable**（`PreparedAdapterCall`），闭包里拿不到
     * `await` 的机会 ⇒ 临期折算、档位表都得在这之前备齐。
     */
    async prepareCall(_provider, model, signal) {
        // ⚠️⚠️ **发消息路径必须显式拿真实目录**（2026-10-18）。
        //
        // 以前这一行**不存在**：`resolveModel` 自己在首行 `await this.ensureCatalog(signal)`，
        // 于是 `prepareCall` 顺带拿到了目录。现在 `resolveModel` 为了「目录加载不得同步等
        // 上游」**不再等待**（见其方法头），⇒ 若这里不补，`prepareCall` 会拿到**冷帧元数据**
        // （无 `reasoning`、窗口是保守常量），而那是**请求真正要发出去的**元数据。
        //
        // ⇒ 这里显式等一次，且必须排在 `resolveModel` **之前**：目录没落地时
        // `resolveModel` 走冷帧分支、直接返回保守元数据，那正是本条要避免的。
        //
        // ⚠️ **`signal` 必须透传**（真实缺陷，独立审计实测证伪）：`refreshCatalog` 里
        // 逐渠道读取之间靠 `signal?.throwIfAborted()` 中止；不透传 ⇒ 用户取消后仍会把
        // 所有渠道读完（实测「取消于 50ms 仍跑满 312ms」），且截断目录会被缓存 60 秒。
        //
        // ⚠️ 既有行为不变：`ensureCatalog` 只在目录**为空**时真刷新 ⇒ 热缓存下零成本。
        const prepareBudgetMs = aggregatePrepareTimeoutMs();
        const prepareT0 = Date.now();
        /* 预热据此避让：真实请求刚做过准备，缓存是热的，不必再打一遍上游。 */
        this.lastRealPrepareAt = prepareT0;
        this.ctx.logger?.info?.(`[aggregate] 派发准备开始：${model}（每步上限 ${prepareBudgetMs}ms）`);
        await withPrepareDeadline(this.ensureCatalog(signal), prepareBudgetMs, '目录读取（ensureCatalog）', model);
        // ⚠️ 关于「目录刷新后是否会服务陈旧缓存」（第 5 轮审计实测）：
        // **不会**，但**不是**因为这两行的先后顺序 —— 而是因为 `candidatesFor` **自己也调
        // `ensureCatalog()`**（其首行），故无论谁先跑都会先刷新目录。
        // 实测：把两者调换顺序，行为不变（我最初据此写了一条「顺序保证」用例 + 注释，
        // 但交换顺序后该用例**仍通过** ⇒ 它是同义反复，已删除；注释也就此订正）。
        //
        // 真正的保证是：`ensureCatalog` 一旦刷新，`this.catalog` 即**当前**目录，于是
        // 已下架的模型既过不了 `resolveModel`（抛 `INVALID_REQUEST`）、也进不了
        // `candidatesFor` 的候选序。
        // ⚠️ 唯一残留的陈旧面是 `choiceCache`（60 秒）：它可能在 TTL 内仍含**某个候选**
        //（该虚拟模型的一个已下架 realId）。但它是在 `resolveModel` 通过**之后**才被读，
        // 而那时该虚拟模型已确认**当前存在** ⇒ 最坏情况是「发一个已下架候选、失败、切换」，
        // 由 `dispatch` 的失败切换兜住。
        const resolved = await withPrepareDeadline(this.resolveModel(AGGREGATE_PROVIDER, model, signal), prepareBudgetMs, '模型元数据解析（resolveModel）', model);
        const { targets, expiryOnlyExhausted, rejectedWhy } = await withPrepareDeadline(this.candidatesFor(model, signal), prepareBudgetMs, '候选排序（candidatesFor）', model);
        this.ctx.logger?.info?.(`[aggregate] 派发准备完成：${model}，候选 ${targets.length} 个，耗时 ${Date.now() - prepareT0}ms`);
        if (targets.length === 0) {
            /* ⚠️ **「只用临期额度」模式把临期烧完了**（用户 2026-11-30 要求）：
               原因与「渠道被关闭 / 无可用账号」完全不同 ⇒ 必须单独说真话，
               否则用户会去检查账号和开关，方向全错（本仓库反复修的误导性报错）。 */
            if (expiryOnlyExhausted === true) {
                throw new LlmError(`aggregate: 「${model}」的临期额度已全部用完`
                    + '（该链路开启了「只用临期额度」，永久的额度不会被使用）。'
                    + '要动永久额度，请在 JY First! 的链路面板里关掉「只用临期额度」开关，'
                    + '或等临期额度刷新后再试。', 'QUOTA_EXCEEDED');
            }
            // ⚠️ **不要指向不存在的 UI**（第 3 轮审计实测）：初版说「请在 JY First! 设置页的
            //  「聚合」面板检查」，但那个面板当时**不存在** ⇒ 那样写是骗用户。
            //  ⚠️ 2026-10-15 更新：那个面板**现在真的存在**了（标题逐字是「聚合」，
            //  见 `plugin-src/client/jet-hub.js` 的 `AggregatePanel`）⇒ 可以（也应该）指向它。
            //
            // ⚠️⚠️ **必须列出第 4 种原因**「候选在聚合面板里未参与轮换」（用户 2026-10-15 的新功能）：
            //    未接入临期折算渠道的候选**默认不参与**，而它们现在**会出现在目录里** ⇒
            //    用户能选中一个「没有任何候选在轮换」的模型。若文案不提这一种，
            //    用户会把它读成「我明明登录了渠道却报没账号」（本仓库反复修的误导性报错）。
            //    ⚠️ 错误码保持 `MISSING_CREDENTIAL` **不变**：改码会翻转宿主的错误分类与既有用例，
            //    本处要的只是让 message 说真话。
            /* ⚠️⚠️ **第 5 种原因：候选全部处于「零输出冷却」**（用户 2026-11-30 报障）。
               这一种的真相是「渠道都活着、刚才某家吐了空轮」，与「没登录 / 被关掉」完全不同，
               用同一句文案会把用户引去检查账号和开关（方向全错）。故单独说真话，并给出
               真正的恢复路径：等冷却自然结束（10 分钟），或直接换链条上的其它渠道。 */
            /* ⚠️ 只在真的查证过「全链路成员都在零输出冷却」时才改口 —— 本方法内**没有** `combo`
               变量（它在 `candidatesFor` 里是局部量），故从 `this.catalog` 现取；取不到时
               成员表为空 ⇒ `isTargetCooldownEvery` 返回 false，仍走原来的「没有任何可用候选」
               文案（既有用例锁着这句话）。 */
            const comboRow = this.catalog.find((entry) => entry.id === model);
            const cooledMembers = comboRow?.models ?? [];
            const cooledNow = isTargetCooldownEvery(this.zeroOutputCooldowns, cooledMembers, Date.now());
            if (cooledNow) {
                const cooled = cooledMembers
                    .map((m) => `${m.provider}（${m.model}）`)
                    .slice(0, 8)
                    .join('、');
                throw new LlmError(`aggregate: 「${model}」的候选刚才都「收下请求却零输出」被临时冷却了`
                    + '（推理型模型的思考与正文共用 max_tokens，预算不足时上游回 length 且正文为空）。'
                    + `涉及：${cooled}。冷却 10 分钟后自动恢复，期间可直连其中任一渠道，`
                    + '或把输出上限（max_tokens）调大后重发。', 'EMPTY_RESPONSE');
            }
            /* 同一条纪律用在**首字超时**冷却上（2026-12-01）：全链路成员都在超时冷却时，
               真相是「刚才每一家都等满了没开口」，既不是没登录也不是零输出。 */
            const firstTokenCooledNow = isTargetCooldownEvery(this.firstTokenCooldowns, cooledMembers, Date.now());
            if (firstTokenCooledNow) {
                const cooled = cooledMembers
                    .map((m) => `${m.provider}（${m.model}）`)
                    .slice(0, 8)
                    .join('、');
                throw new LlmError(`aggregate: 「${model}」的候选刚才都「等满首字超时还没开口」被临时冷却了`
                    + `（涉及：${cooled}；冷却 ${Math.round(AGGREGATE_FIRST_TOKEN_COOLDOWN_MS / 60_000)} 分钟后自动恢复，`
                    + '期间可直连其中任一渠道）。'
                    + '若它们其实一直很慢但能用，把链路展开页的「首字超时」调大（0 = 关闭）再试。', 'TIMEOUT');
            }
            /* ⚠️⚠️ **先按 `rejectedWhy` 记账逐条说真话**（真实故障，2026-12-02 实测）。
               上面三个分支（临期烧完 / 零输出全员 / 首字超时全员）都用
               `isTargetCooldownEvery` —— 要求**全部**成员落在**同一张**表里。
               而实测那次 7 个成员**同时**出局，原因却是**混的**：
               1 个首字超时、1 个零输出、4 个上游限流/额度、1 个账号为空 ⇒
               没有任何一张表覆盖全员 ⇒ 上面全部落空 ⇒ 掉到第 4 条通用文案。
               
               ⇒ 这里改用 `candidatesFor` 当场记下的**逐条原因**（不反推），
                 让报错直接说出「谁、因为什么、什么时候恢复」。 */
            const reasons = [...(rejectedWhy?.values() ?? [])];
            const cooling = reasons.filter((r) => r.kind === 'zero-output' || r.kind === 'first-token');
            const cooldown = reasons.filter((r) => r.kind === 'cooldown');
            const transient = cooling.length + cooldown.length;
            const reasonText = (r, member) => {
                const at = typeof r.untilMs === 'number' && Number.isFinite(r.untilMs)
                    ? `，约 ${Math.max(1, Math.ceil((r.untilMs - Date.now()) / 60_000))} 分钟后恢复`
                    : '';
                switch (r.kind) {
                    case 'channel-closed': return `${member}：渠道已被关闭`;
                    case 'zero-output': return `${member}：刚才零输出，临时冷却${at}`;
                    case 'first-token': return `${member}：刚才首字超时，临时冷却${at}`;
                    case 'cooldown': return `${member}：上一轮失败（限流/额度/鉴权）冷却中${at}`;
                    /* ⚠️⚠️ **必须说清是哪一种**（用户 2026-12-03 报障）。
                       
                       改前这一格写的是「额度已用尽或**余额查询失败**」—— 把两个完全
                       不同的事实塞进一句含糊的话：一个是「真没额度」（用户该去充值/等
                       重置），另一个是「我们查不到」（用户该查网络/凭据，与额度无关）。
                       
                       实测：qodercn 两个号各有 1017 / 600 credits，却被报成
                       「额度已用尽」—— 用户当场质疑「它明明有额度，为什么用不了」。
                       
                       ⇒ 拆成两条：`no-balance` 只在**确认余额为 0** 时才出现；
                         查不到（探针超时 / 凭据不可用 / 上游不给数）走 `balance-unknown`。 */
                    case 'no-balance': return `${member}：额度已确认用尽（余额为 0）`;
                    case 'balance-unknown': return `${member}：余额查不到（探针超时或上游未返回余额，**不是**额度用尽）`;
                    case 'balance-downgraded': return `${member}：余额查不到，已降级排在最后（不是额度用尽）`;
                    case 'no-account': return `${member}：该模型上没有可用账号`;
                    default: return `${member}：不可用`;
                }
            };
            /* ⚠️ **逐条记账必须落日志**（2026-12-02）：这类剔除原先**零日志**，
               用户只能靠肉眼在 155 行代码里反推「为什么全空」。 */
            if (rejectedWhy !== undefined && rejectedWhy.size > 0) {
                this.ctx.logger?.warn?.('[aggregate] 候选全部出局，逐条原因：'
                    + [...rejectedWhy.entries()]
                        .map(([key, r]) => reasonText(r, key.replace('\u0000', '（') + '）'))
                        .join('；'));
            }
            /* 全部成员都是**临时性**原因（冷却 / 限流）⇒ 真相是「等一会儿就自己好了」，
               既不是没登录也不是被关掉。这条必须排在通用文案**之前**。 */
            if (transient > 0 && transient === reasons.length && transient === cooledMembers.length) {
                const soonest = Math.min(...[...cooling, ...cooldown]
                    .map((r) => r.untilMs)
                    .filter((t) => typeof t === 'number' && Number.isFinite(t)));
                const waitMin = Number.isFinite(soonest)
                    ? Math.max(1, Math.ceil((soonest - Date.now()) / 60_000))
                    : undefined;
                const named = cooledMembers
                    .map((m) => `${m.provider}（${m.model}）`)
                    .slice(0, 8)
                    .join('、');
                throw new LlmError(`aggregate: 「${model}」的候选**全部处于临时冷却**`
                    + `（上游限流 / 额度 / 首字超时 / 零输出，都不是账号或开关问题）`
                    + `${waitMin === undefined ? '' : `，最快约 ${waitMin} 分钟后自动恢复`}。`
                    + `涉及：${named}。`
                    + '期间可直接使用其中任一渠道的**直连**模型（它们在选择器里仍在），'
                    + '或换用其它链路。这条链路本身没有坏，不必重新登录或改开关。', 'RATE_LIMIT');
            }
            /* 原因**混着**的时候同样必须说真话：逐条列出来，别让用户只看到一句
               「可能是这四种之一」的清单去挨个排查。 */
            if (rejectedWhy !== undefined && rejectedWhy.size > 0) {
                const detail = [...rejectedWhy.entries()]
                    .map(([key, r]) => reasonText(r, key.replace('\u0000', '（') + '）'))
                    .slice(0, 8)
                    .join('；');
                throw new LlmError(`aggregate: 「${model}」当前没有可用候选，逐条原因：`
                    + `${detail}。`
                    + '可在链路面板的「高级模式」里放宽首字超时、或临时关掉「只用临期额度」，'
                    + '或换用「聚合（跨渠道 · 顺序可调）」分组下的其它模型、或直连对应渠道使用该模型。', 'MISSING_CREDENTIAL');
            }
            throw new LlmError(`aggregate: 「${model}」当前没有任何可用候选`
                + '（渠道被关闭、模型被关、或所有渠道都无可用账号）。'
                + '可在链路面板的「高级模式」里放宽首字超时、或临时关掉「只用临期额度」，'
                + '或换用「聚合（跨渠道 · 顺序可调）」分组下的其它模型、或直连对应渠道使用该模型。', 'MISSING_CREDENTIAL');
        }
        return {
            /**
             * ⚠️ 模型名后缀附的是「**首选**渠道」（候选序第一个 = 临期最早的那个），
             * **不是**「本次实际发往的渠道」。
             *
             * ## 为什么做不到「实际发往」（架构约束，不是疏忽）
             *
             * `prepareCall` 是**同步返回元数据 + 一个 stream 入口**的函数，而 DSH 在
             * **发起请求之前**就要拿到 `model.name`（它用于 UI 展示与账目归属）。
             * 而「实际发往哪个渠道」只有在 {@link dispatch} 真正尝试成功之后才确定
             *（候选序第一个可能失败并切换）。两者是**不同时刻**的信息。
             *
             * ⚠️ 我用 `· <渠道>` 加 `title` 说明它是**首选**（而不是改文档去承诺做不到的事）。
             * 真实历史由 `activeProvider()` 记录，由用量徽标显示（那条链路是准确的）。
             * ⚠️ README 原写「本次实际发往的渠道」—— **那是过度承诺**，已同步订正。
             */
            model: {
                ...resolved,
                // 后缀明确标「首选」：名称是请求**发出前**就定下的，实际落到哪家只有
                // dispatch 成功之后才知道（台账 P6）。不写「首选」会被读成「这次用了它」。
                name: `${resolved.name} · 首选 ${targets[0].provider}`,
                description: `聚合路由：首选 ${targets[0].provider}（临期最早）；失败会按候选序自动切换`,
            },
            stream: (options) => {
                // 带图判定必须在闭包里做：`prepareCall` 只拿到 provider/model，拿不到
                // `options.messages`。⚠️ 用与宿主 capability 同一函数（含 tool-result 递归）。
                const hasImage = options.messages.some((message) => contentHasImage(message.content));
                if (!hasImage)
                    return this.dispatch(targets, options, model);
                /* ⚠️⚠️ **每次带图时重新过滤**，不预解析（2026-11-30 巡查修正，台账 P3）。
                   原实现在 `prepareCall` 里一次性算出 `imageTargets` 并固化在闭包里，
                   整个流生命周期内不再重算 ⇒ 账号限流/失效后，带图候选不会更新。
                   ⇒ 改为在闭包里现算：`targets` 本身可能因能力缓存变化而更新，
                   现算才能跟上。成本极低（纯本地 filter，无网络请求）。 */
                const imageTargets = targets.filter((target) => target.imageCapable);
                if (imageTargets.length === 0) {
                    // 全池都不支持图片：**如实报错**，不把图降级成文字占位（后者会让模型
                    // 「看到一张图被抹掉」却不知道用户发了什么，属静默丢数据）。
                    throw new LlmError(`aggregate: 「${model}」的候选渠道都不支持图片输入。`
                        + '请换一个支持图片的模型，或去掉图片后重试。', 'INVALID_REQUEST');
                }
                // 带图时只用声明支持图片的候选（顺序仍是临期升序）。
                this.ctx.logger?.warn?.(`[aggregate] 带图请求：改用支持图片的 ${imageTargets.length} 个候选`
                    + `（共 ${targets.length} 个），首个为 ${imageTargets[0].provider}（${imageTargets[0].realId}）`);
                return this.dispatch(imageTargets, options, model);
            },
        };
    }
    /**
     * 构造本次请求的候选序（免费优先 → 临期升序），并备好每条的档位表。
     *
     * ⚠️ **带按虚拟模型的 TTL 缓存**（规格 §9）—— 否则每次 `prepareCall` 都要对每个
     * 候选渠道重跑一次上游余额查询（见 {@link choiceCache} 的长注释）。
     */
    /**
     * 取某渠道的**免费模型 id 集合**（带 10 分钟缓存）。
     *
     * 判据（两者任一成立即免费）：
     * 1. 适配器显式给了 `isFree === true`；
     * 2. 展示名解析出的倍率为 **0** —— `priceFactorFromName` 把「带『免费』字样」
     *    直接判 0，也覆盖 `· x0.00→免费` 这种促销箭头形态。
     *
     * ⚠️ 只用「倍率 === 0」而不是「倍率最小」：用户明确不要跨渠道比倍率
     *    （各家 1 积分的口径不同，比大小没有意义）。这里要的是「花不花积分」这个
     *    **布尔**事实。
     *
     * ⚠️ 失败**不抛**：拿不到目录时返回上一次的集合（没有就空集），排序退化成
     *    「这一轮不优先它」。—— 反过来（猜成免费）会把收费模型先烧掉，代价更大。
     *
     * @param provider 渠道 id
     * @param signal 中止信号（中止时立刻抛 `AbortError`，不折算）
     */
    async freeModelIdsOf(provider, signal) {
        const now = this.options.now?.() ?? Date.now();
        const hit = this.freeModelCache.get(provider);
        if (hit !== undefined && now - hit.at < AGGREGATE_FREE_CACHE_TTL_MS)
            return hit.set;
        try {
            // ⚠️ 目录读取可能慢（宿主 `listModels` 有挂住史）⇒ 给独立预算，
            //    超时按「问不出来」处理，不拖垮整轮派发。
            const models = await withPrepareDeadline(Promise.resolve(this.ctx.llm.listModels(provider)), AGGREGATE_FREE_LOOKUP_TIMEOUT_MS, `读取 ${provider} 目录以判定免费模型`, provider);
            signal?.throwIfAborted();
            const set = new Set();
            for (const model of models ?? []) {
                const id = typeof model?.id === 'string' ? model.id : '';
                if (id === '')
                    continue;
                const name = typeof model?.name === 'string' && model.name !== '' ? model.name : id;
                if (model?.isFree === true || priceFactorFromName(name) === 0)
                    set.add(id);
            }
            this.freeModelCache.set(provider, { at: now, set });
            return set;
        }
        catch (error) {
            // 中止必须原样抛（与模块头铁律一致），其余失败按「问不出来」处理。
            if (isAbortLike(error, signal))
                throw error;
            this.ctx.logger?.warn?.(`[aggregate] 判定 ${provider} 的免费模型失败，本轮不优先免费：${String(error?.message ?? error)}`);
            return hit?.set ?? new Set();
        }
    }
    async candidatesFor(model, signal) {
        this.syncOverridesRevision();
        await this.ensureCatalog();
        signal?.throwIfAborted();
        const now = this.options.now?.() ?? Date.now();
        const ttl = this.options.ttlMs ?? AGGREGATE_TTL_MS;
        // ⚠️ 缓存键含「combo 定义指纹」：链路成员序列 / 排序档 / 轮换策略任一变化，
        //    候选序（含次序）都不再成立，必须让缓存失效。
        const combo = this.catalog.find((entry) => entry.id === model);
        if (combo === undefined)
            return [];
        const closedOf = (provider) => {
            try { return this.options.accountPool?.providerClosedFor?.(provider) === true; }
            catch { return false; }
        };
        const comboFingerprint = combo.models.map((m) => `${m.provider}\u0000${m.model}`).join('\u0001')
            + '\u0002' + (combo.order ?? 'manual')
            + '\u0003' + (combo.strategy ?? 'fallback')
            + '\u0004' + (combo.stickyLimit ?? 1)
            + '\u0006' + (combo.firstTokenTimeoutMs ?? 20_000)
            /* ⚠️ 高级模式字段也纳入指纹：用户一改排序缓存/锁定轮数，候选序的
               计算依据就变了，必须让选型缓存失配重算（否则改了 60 秒内不生效）。 */
            + '\u0007' + (combo.rankCacheMs ?? 600_000)
            + '\u0008' + (combo.lockRounds ?? 3)
            + '\u000b' + (combo.accountLockRounds ?? 3)
            + '\u000c' + (combo.accountRankCacheMs ?? 600_000)
            + '\u0009' + (combo.demoteOnError === false ? '0' : '1')
            /* ⚠️ 2026-11-26：把**每个成员渠道的关闭状态**纳入指纹。
               否则开关翻转后 60 秒 TTL 内仍命中旧 targets（旧候选含刚关掉的渠道）⇒
               「关了还在用」。纳入后关/开当次请求即失配重算。 */
            + '\u0005' + combo.models.map((m) => (closedOf(m.provider) ? '1' : '0')).join('')
            /* ⚠️⚠️ **`expiryOnly` 必须进指纹**（真实缺陷，2026-12-06 定位）。
               它决定「没有临期额度的候选是否被剔除」，直接改变候选集；漏进指纹时
               切换开关后 60 秒 TTL 内仍命中旧 targets：
               - 打开后：仍派发 NEVER（永久额度）候选 ⇒ **偷偷烧掉用户想保住的永久积分**；
               - 关闭后：仍报「临期额度已全部用完」。
               而 `lib/index.js` 的 `patchRoute` 改这个字段时**不通知任何缓存失效**
               ⇒ 指纹是唯一防线，必须完整。 */
            + '\u000a' + (combo.expiryOnly === true ? '1' : '0');
        const cacheKey = `${model}\u0000${comboFingerprint}`;
        const cached = this.choiceCache.get(cacheKey);
        // ⚠️ 命中缓存**不查 signal**（与旧 auto 的注释同因）：`prepareCall` 每次都会
        // 调本方法，若命中分支也查 signal，同一个取消事件在 60 秒窗口的不同位置会产出
        // 两种不同结果（极难复现）。真正的中止由入口处的 `throwIfAborted()` 与
        // `dispatch` 的逐候选检查负责。
        if (cached !== undefined && now - cached.at < ttl) {
            /* ⚠️ 缓存命中**也要**记构成：否则 60 秒窗口内进面板会看到「没有构成信息」，
               而用户正是在「刚发完消息」时最可能去看它。 */
            this.#noteCandidateAudit(model, combo, cached);
            return cached;
        }
        const probe = this.expiryProbe();
        // 建池：combo 成员是用户显式指定的有序序列，**不做**拒绝表 / 白名单 / 手工排序
        //（那些是旧虚拟模型的产物，combo 的成员本身就是排序语义）。成员序 = models 存储序。
        /**
         * ⚠️⚠️ **已关闭 / 冻结的渠道不进候选池**（2026-11-26 用户要求）。
         *
         * 卡片开关与冻结都统一落到 `providerClosedFor(provider) === true`（见 setChannelOn /
         * setChannelFrozen）。它们按设计**不停用账号**（为了照常签到），所以
         * `candidateAccounts` / `availableByModel` 都看不出「这家被关了」——
         * 链路上一个被关渠道的成员照样会被派发请求，与「不进路由」的承诺矛盾。
         *
         * 这里在建池时就把关闭渠道的成员剔除：**显式 `expiry = UNUSABLE`**，
         * 而不是从数组里删掉 —— 原因见下方长注释：`rankCandidates` 只剔除 UNUSABLE，
         * `NEVER` 是合法值（会留在候选序里、失败时回落）。
         * 若链路所有成员都被关，pool 全为 UNUSABLE ⇒ 排序后为空 ⇒ `prepareCall`
         * 给出「没有可用候选」的明确错误，而不是偷偷调用已关渠道。
         */
        /**
         * 「本成员这轮**为什么**没进候选序」的记账表（键 = `provider\u0000realId`）。
         *
         * ## 为什么必须有（真实故障，2026-12-02 用户报障）
         *
         * 原先所有剔除都只落到 `UNUSABLE` 哨兵上，**原因本身被丢掉了** ⇒
         * `prepareCall` 在「候选全空」时只能凭几张冷却表**反推**，而反推用的是
         * `isTargetCooldownEvery`（要求**全部**成员落在**同一张**表里）。
         *
         * 实测（19:38 那次）：7 个成员**同时**出局，但原因是**混的** ——
         * 1 个首字超时冷却、1 个零输出冷却、4 个上游限流/额度、1 个查账号为空。
         * 没有任何一张表覆盖全员 ⇒ 两个分支都不触发 ⇒ 掉到第 4 条通用文案
         * 「渠道被关闭、模型被关、所有渠道都无可用账号、或未参与轮换」——
         * **四种原因一个都不对**，用户被指去查账号和开关，方向全错。
         *
         * ⇒ 剔除时**当场**把原因记下来（不反推），报错时逐条说真话。
         */
        const rejectedWhy = new Map();
        const pool = combo.models.map((member) => {
            const closed = closedOf(member.provider);
            if (closed)
                rejectedWhy.set(`${member.provider}\u0000${member.model}`, { kind: 'channel-closed' });
            return {
                provider: member.provider,
                realId: member.model,
                expiry: closed ? UNUSABLE : NEVER,
                /* ⚠️ `price` 保留给面板/徽标展示，**不再参与排序**（用户 2026-12-17：
                   各家 1 积分口径不同，跨渠道比倍率没意义）。链路这里没有可靠的
                   跨渠道倍率来源，故恒 0。 */
                price: 0,
                /* 「是否免费」由下面的 `freeModelIdsOf` 回查目录后填，这里先给保守初值
                   （false = 不优先），避免拿不到目录时把收费模型当免费先烧。 */
                free: false,
            };
        });
        // ⚠️⚠️ **先按候选自己的 `realId` 复核账号可用性，再折算临期**（真实缺陷，2026-10-07）。
        //    顺序是刻意的：本地过滤先于上游余额探测 —— 被剔除的候选不必再打一次余额接口
        //    （与上方「拒绝轮换在建池时就排除」同一取舍）。
        //
        // ⚠️⚠️ **被剔除的候选必须显式置 `expiry = UNUSABLE`，不能只把它从折算循环里拿掉**
        //（真实缺陷，对抗审计实测证伪，2026-10-07 —— 我自己上一版正是这么错的）。
        //
        // 机制：建池时每个候选的 `expiry` 初值是 `NEVER`（见上方 `pool.push({…, expiry: NEVER})`），
        // 而 `rankCandidates`（`aggregate-core.ts`）**只剔除 `UNUSABLE`** ——
        // `NEVER` 是合法排序值（语义是「可用、只是不临期」）。于是「只把候选从
        // `usable` 里拿掉」时，它的 `expiry` 仍是 `NEVER` ⇒ **照样进入候选序**，
        // 只是排在最后 ⇒ 当前面的候选失败时**回落到它**（`targets` 是逐个尝试的）。
        //
        // 实测（探针）：buddy 可用、codearts 在该模型上额度已尽 ⇒ 候选序
        // `[buddy, codearts]`；buddy 失败后请求**发往 codearts**，即那个额度已尽的
        // 渠道仍被尝试 —— 缺陷只是被**推迟**而非消除。
        //
        // ⇒ 判据必须落到 `expiry` 上（那才是 `rankCandidates` 读的字段）。
        // 已因渠道关闭而 UNUSABLE 的成员不必再查账号（关掉的渠道连账号查询都不该发）。
        const needProbe = pool.filter((candidate) => candidate.expiry !== UNUSABLE);
        const available = await this.availableByModel(needProbe, signal);
        const usable = pool.filter((candidate) => {
            if (candidate.expiry === UNUSABLE)
                return false;
            if (available.get(candidate) !== false)
                return true;
            // ⚠️ 关键一行：显式标记为不可用，否则它会以 `NEVER` 的身份留在候选序里。
            candidate.expiry = UNUSABLE;
            // 记账：这一步的 false 有**两个**来源（账号池查询 / 目标级冷却），
            // 必须分开记 —— 前者要用户去查账号，后者只要等冷却。
            const key = `${candidate.provider}\u0000${candidate.realId}`;
            if (isTargetCoolingDown(this.zeroOutputCooldowns, candidate.provider, candidate.realId, now)) {
                rejectedWhy.set(key, { kind: 'zero-output', untilMs: this.zeroOutputCooldowns.get(key) });
            }
            else if (isTargetCoolingDown(this.firstTokenCooldowns, candidate.provider, candidate.realId, now)) {
                rejectedWhy.set(key, { kind: 'first-token', untilMs: this.firstTokenCooldowns.get(key) });
            }
            else {
                rejectedWhy.set(key, { kind: 'no-account' });
            }
            return false;
        });
        // 逐候选折算临期（同一渠道只探一次）。
        const seen = new Map();
        for (const candidate of usable) {
            // ⚠️⚠️ **未接入临期折算的渠道：不探针，直接 `NEVER`**（本功能最容易做错、
            //    做错了**完全静默**的一处）。
            //
            // ## 为什么不能让它走 probe
            // `credentialExpiry` 对未接入渠道**恒返回 `UNUSABLE`**（`aggregate-expiry.ts` 的短路）
            // ⇒ `rankCandidates` 会再次把它剔除 ⇒ 症状是「我明明在面板上打开了，它还是不参与」，
            //   **零报错、零日志**。而它恰好是 issue IKL7F9 要解决的场景。
            //
            // ## 为什么这个分支成立
            // 能走到这里的未接入候选，必然是白名单里**显式放行**的那几条
            //（未放行的已在上面 `gateOf` 的建池过滤里剔除）⇒ 它们是「可用、只是没有临期信息」，
            //  正是 `NEVER` 的定义。
            //
            // ⚠️ **用例必须两个方向都覆盖**（未放行 ⇒ 不在池里且**零探针**；放行 ⇒ 在池里且
            //    探针**没被调用**），否则把门控整段删掉那些用例仍然全绿（本任务实测过这一点）。
            if (!WIRED_EXPIRY_PROVIDERS.includes(candidate.provider)) {
                candidate.expiry = NEVER;
                continue;
            }
            let expiry = seen.get(candidate.provider);
            if (expiry === undefined) {
                try {
                    expiry = await probe(candidate.provider, signal);
                }
                catch (error) {
                    // ⚠️⚠️ **中止不得被吞成 `UNUSABLE`**（与 `aggregate-expiry.ts` 的
                    // `createExpiryProbe` 同一口径，见那里的长注释）。
                    //
                    // 探针在「探测途中被取消」时会**刻意重抛** `AbortError`；若这里直接
                    // `expiry = UNUSABLE`，取消请求的用户会看到「没有任何可用候选」而不是
                    // 中止 —— 且因为**每个**渠道都被这样折算，整池候选会被全部剔除，
                    // 该报错与「真的没登录」无法区分。
                    // ⚠️ 真实缺陷（Task 7 复审 M4）：本处是同一缺陷的**第二实例** ——
                    // `aggregate-expiry.ts` 已修，这里漏了。
                    //
                    // ⚠️⚠️ **判据必须与 `isAbortLike` 逐格同构（2026-10-12 审计实测补全）**：
                    // 本处原先只认 `name === 'AbortError'`，于是同一份 499 报文在
                    // `dispatch` 里归**中止**、在这里却被折算成 `UNUSABLE` ⇒ 用户取消后
                    // 看到的是「当前没有任何可用候选」而不是中止（正是 M4 那个形态的
                    // 新实例）。故改为直接复用共享判据，杜绝再次分叉。
                    signal?.throwIfAborted();
                    if (isAbortLike(error, signal))
                        throw error;
                    expiry = UNUSABLE;
                }
                seen.set(candidate.provider, expiry);
            }
            candidate.expiry = expiry;
            /* 记账：折算出 `UNUSABLE` ⇒ 说清是「确认没额度」还是「查不到」（用户 2026-12-03 报障）。
               
               ⚠️ 归因由探针自己上报（`expiryProbe.lastReasonOf`），**不在这里反推**：
                  本层看不到探测过程（有没有抛错 / 有没有超时），反推一定会猜。
               ⚠️ 拿不到归因（老探针 / 未实现 `lastReasonOf`）时退回 `'no-balance'` 保守文案，
                  不臆断成 `'exhausted'` —— 那正是原本文案在 qodercn 上犯的错。 */
            if (expiry === UNUSABLE) {
                /* ⚠️ 默认必须是 `balance-unknown` 而不是 `no-balance`（2026-12-17 修）：
                   拿不到归因（老探针 / 未实现 lastReasonOf）时**不能**声称「确认用尽」——
                   那正是注释里说要避免的「把不知道说成用尽」。只有探针明确上报
                   `exhausted` 时才用 `no-balance`。
                   ⚠️ 旧实现只认 `unknown` / `no-account`，**把 `exhausted` 丢掉了**
                   （落到默认值），两处文案又互相矛盾 —— 用户看到「查不到额度（可能已用尽）」
                   却分不清是没额度还是查不到。 */
                let kind = 'balance-unknown';
                let reason;
                try {
                    reason = this.expiryProbe()?.lastReasonOf?.(candidate.provider);
                    if (reason === 'exhausted') kind = 'no-balance';
                    else if (reason === 'unknown') kind = 'balance-unknown';
                    else if (reason === 'no-account') kind = 'no-account';
                }
                catch {
                    // 探针没提供该能力 ⇒ 保守用「查不到」文案（不臆断成用尽）。
                }
                /**
                 * ★★ **「余额查不到」不降级为「不可用」**（2026-12-20 用户报障）。
                 *
                 * ## 症状
                 *
                 * > 「通常是在我关手机的时候……DSH 都在正常运行」
                 * > 报错：7 家渠道全是「余额查不到（探针超时或上游未返回余额）」
                 *
                 * ## 根因
                 *
                 * 手机锁屏后 Android 限后台联网 ⇒ 8 秒探针预算内没有一个渠道能返回
                 * ⇒ 全部 `UNUSABLE` ⇒ 候选表空 ⇒ 整条链路一瞬间「没有任何可用候选」。
                 * 更糟的是 `UNUSABLE` 会被 `cacheAndReturn` **缓存 60 秒**
                 *（`EXPIRY_CACHE_TTL_MS`）⇒ 解锁后立刻重发仍撞上那 60 秒。
                 *
                 * ## 语义上它本来就不该否决
                 *
                 * `balance-unknown` = 「**我们不知道**这家的额度」，它既不等于
                 * 「额度用尽」（`exhausted`），也不等于「没账号」（`no-account`）。
                 * 把它当硬拒绝，等于让一次网关抖动 / 一次锁屏把整条链路打掉。
                 * —— 这正是 `buddy-balance-selector.ts` 在 2026-11-04 已经修过的
                 * 同型问题（那里「锁定永久积分时遇 unknown 降级放行」）。
                 *
                 * ## 处置：降级为 `NEVER`（可用、无临期信息、排最后）
                 *
                 * `NEVER` 的既有语义恰好就是我们要的：**参与排序且可当选，排最后**。
                 * 这样：
                 *   - 探针正常的渠道仍按临期升序排在前面，烧法不变；
                 *   - 探针失败的渠道退到队尾，只有在前面都不行时才会被用到；
                 *   - 锁屏那一瞬间不再「全灭」，只是「这一轮按保守顺序排」。
                 *
                 * ⚠️ 只在 `balance-unknown` 上降级。`exhausted`（确认用尽）与
                 *    `no-account`（没账号）**仍然剔除** —— 那两种是确定事实。
                 * ⚠️ 降级**必须留痕**：`rejectedWhy` 里写一条 `balance-downgraded`，
                 *    报错/诊断时能看出「这家是猜的」，不假装它探针成功过。
                 */
                const downgrade = kind === 'balance-unknown'
                    && EXPIRY_UNKNOWN_POLICY === 'downgrade';
                if (downgrade) {
                    candidate.expiry = NEVER;
                    rejectedWhy.set(`${candidate.provider}\u0000${candidate.realId}`, {
                        kind: 'balance-downgraded',
                        reason,
                    });
                }
                else {
                    rejectedWhy.set(`${candidate.provider}\u0000${candidate.realId}`, { kind, reason });
                }
            }
        }
        signal?.throwIfAborted();
        // 失败记忆（读）：把「上一轮已证不可用且尚未到期」的候选折算成 UNUSABLE，
        // 由 rankCandidates 的既有过滤剔除（复用哨兵语义，不新造「不可用」概念）。
        // 冷却只对「本候选真的失败过」生效，不碰用户手动拒绝表 / 临期折算。
        //
        // ⚠️ 2026-11-30 巡查修正：**只看渠道级冷却**。1.7.20 引入的账号级冷却
        // （`failureMemoryByAccount` + `accountIdsOf`）依赖 `failure._accountId`，
        // 而该字段**从未被适配器设置** ⇒ 账号级冷却恒不生效。
        // 现在 `dispatch` 里**直接查询账号池**判断「是否所有账号都坏」，
        // 只在确实所有账号都坏时才记渠道级冷却，多账号渠道一个号失败不会拖累整个渠道。
        const poolAfterCooldown = applyCooldown(pool, this.failureMemory, now, UNUSABLE);
        /* ── 打「免费」标记（用户 2026-12-17 要求：免费的先烧）──────────────────
           ⚠️ 必须**在建池之后、排序之前**打：`rankCandidates` 的免费判据读的就是
              候选自己的 `free` 字段，晚一步就打不上。
           ⚠️ 只对**还活着**的候选查（`UNUSABLE` 的反正会被排序剔除，不必花预算）。
           ⚠️ 同一渠道只查一次（`freeModelIdsOf` 自带 10 分钟缓存 + 本轮去重）。
           ⚠️ 任何一家失败都不影响其它家（每个 provider 独立 try，见方法内注释）。 */
        const freeProviders = [...new Set(poolAfterCooldown
                .filter((candidate) => candidate.expiry !== UNUSABLE)
                .map((candidate) => candidate.provider))];
        if (freeProviders.length > 0) {
            const freeSets = new Map();
            await Promise.all(freeProviders.map(async (provider) => {
                freeSets.set(provider, await this.freeModelIdsOf(provider, signal));
            }));
            for (const candidate of poolAfterCooldown) {
                candidate.free = freeSets.get(candidate.provider)?.has(candidate.realId) === true;
            }
        }
        // 记账：这一步被打成 `UNUSABLE` 的是「上一轮真实失败过、冷却未到期」的候选。
        // 冷却时长由 `failure-memory` 的分级 TTL 决定（限流 15 分钟 / 额度 60 分钟 /
        // 鉴权与权限 30 分钟），把**解禁时刻**一并记下 —— 报错要给得出恢复时间。
        for (const candidate of poolAfterCooldown) {
            if (candidate.expiry !== UNUSABLE)
                continue;
            const key = `${candidate.provider}\u0000${candidate.realId}`;
            if (rejectedWhy.has(key))
                continue;
            const until = this.failureMemory.get(key);
            if (until !== undefined && until > now) {
                rejectedWhy.set(key, { kind: 'cooldown', untilMs: until });
            }
        }
        // 排序档：order=manual 保持 models 存储序（用户手排）；order=expiry 按临期优先
        //（快过期先烧，复用 rankCandidates 的 expiry 升序）。两者都要先剔除 UNUSABLE。
        let ranked = (combo.order === 'expiry')
            ? this.#applyRankCache(model, poolAfterCooldown, combo, now)
            : poolAfterCooldown.filter((candidate) => candidate.expiry !== UNUSABLE);
        /* ⚠️⚠️ **「只用临期额度」模式**（用户 2026-11-30 要求）：
           `expiryOnly === true` 时，把**没有临期额度**（`expiry === NEVER`）的候选剔除。

           为什么需要：`NEVER` 的语义是「可用、只是无临期额度」——它**参与排序且可当选**
           （`rankCandidates` 只剔除 `UNUSABLE`）。所以默认行为是「临期全烧完后回落到永久额度」，
           而用户想要的「只先把临期用完」需要一个开关把 `NEVER` 也剔掉。

           ⚠️ 剔除后如果为空，`prepareCall` 会走到「没有任何可用候选」的报错分支 ——
           但那条文案说的是「渠道被关闭 / 无可用账号」，**与这里的原因不同** ⇒
           单独标记一个原因，让报错说真话（本仓库反复修的误导性报错）。
           ⚠️ 只影响**本轮候选序**，不改 `pool` 本身（永久额度是用户的钱，不能被"删掉"）。 */
        /* ⚠️ **目标级零输出冷却**在这一层再剔一次（`availableByModel` 已剔过一轮，
           但那一轮发生在**临期折算之前**，而这里才是最终候选序）。
           语义与 `auto-adapter.ts` 的 `isTargetCoolingDown` 逐格一致：10 分钟内撞过
           「收下请求却零输出」的目标本轮直接出局，顺位换下一家。 */
        const noteCooldownDrop = (candidate, table, kind) => {
            const key = `${candidate.provider}\u0000${candidate.realId}`;
            if (rejectedWhy.has(key))
                return;
            rejectedWhy.set(key, { kind, untilMs: table.get(key) });
        };
        ranked = ranked.filter((candidate) => {
            if (isTargetCoolingDown(this.zeroOutputCooldowns, candidate.provider, candidate.realId, now)) {
                noteCooldownDrop(candidate, this.zeroOutputCooldowns, 'zero-output');
                return false;
            }
            return true;
        });
        /* 首字超时冷却同样在这一层再剔一次（两处都要过滤，只改一处会让
           `availableByModel` 的剔除在临期折算后被绕过）。 */
        ranked = ranked.filter((candidate) => {
            if (isTargetCoolingDown(this.firstTokenCooldowns, candidate.provider, candidate.realId, now)) {
                noteCooldownDrop(candidate, this.firstTokenCooldowns, 'first-token');
                return false;
            }
            return true;
        });
        let expiryOnlyExhausted = false;
        if (combo.expiryOnly === true) {
            const before = ranked.length;
            ranked = ranked.filter((candidate) => candidate.expiry !== NEVER);
            if (before > 0 && ranked.length === 0)
                expiryOnlyExhausted = true;
        }
        // 尝试上限 = **所有虚拟模型里最长候选表的长度**。
        //
        // ## 为什么这个值同时满足两个看似矛盾的要求
        //
        // | 场景 | 候选数 | 与 limit 的关系 | 结果 |
        // |---|---|---|---|
        // | 指定虚拟模型 | ≤ limit（limit 取的就是最长表） | 全部保留 | **末位候选轮得到** |
        // | `auto`（池 = 所有渠道所有模型） | 可达 100+，远大于 limit | 被截断 | **有封顶** |
        //
        // ⇒ 同一个值既保证「指定模型不漏候选」，又给 `auto` 的巨池封顶。这正是 issue
        // 记录的口径（「`MAX_ATTEMPTS` 必须 ≥ 最长候选表长度，否则末位候选永远轮不到；
        // 且要封顶」）。
        //
        // ⚠️⚠️ **不要写成 `Math.max(ranked.length, maxAttemptsFor(...))`**（初版的错误）：
        // 那会让 `limit ≥ ranked.length` 恒成立 ⇒ `slice(0, limit)` **永不截断** ⇒
        // 上限形同虚设、`maxAttemptsFor` 变成死代码。实测（Task 6 复审）：把
        // `maxAttemptsFor` 改成 `return 1` 对该路径**毫无行为影响** —— 那就是架空。
        // 真实代价：`auto` 全候选失败时会依次尝试 100+ 次（trae 一家就 32 个模型），
        // 每次都可能是网络超时 ⇒ 长时间挂起。
        const limit = maxAttemptsFor(this.catalog);
        // ⚠️⚠️ **并发解析，不是串行**（2026-10-20 审计补修 —— PR 的根因分析点名了这条路径
        //    却没改它）。
        //
        // 原实现是 `for (const candidate of ranked.slice(0, limit)) { await this.capabilityOf(...) }`
        // ⇒ 总耗时是**各候选之和**。而被 `slice` 截断后的长度是 `maxAttemptsFor(catalog)`
        // = **所有虚拟模型里最长候选表的长度**（实测 14，`auto` 池可达 182+）⇒ 只要其中
        // 有 k 个候选各自要等满 `AGGREGATE_CAPABILITY_TIMEOUT_MS`（默认 3 秒），
        // `prepareCall` 就要白等 `k × 3s`。
        //
        // 实测（`capabilityTimeoutMs: 120`、3 个挂死候选）：
        // ```
        // 串行：prepareCall = 130ms（≈ 1×预算，因为三者中只有一个真挂）
        //      换成 3 个全挂 ⇒ ≈ 3×预算；候选越多越线性放大
        // 并发：恒 ≈ 1×预算
        // ```
        // `contextWindowFor` 早已并发（同一轮里它先跑，故那条路径的耗时是 1× 预算），
        // 只改一半时 `prepareCall` 仍被本段拖回 `N×` —— 这正是「修了一半」的形态。
        //
        // ⚠️ 并发是安全的：每个候选的 `capabilityOf` 只读 `resolveModelInfo` 并写**自己的**
        // 缓存键（`provider\0realId`），彼此无依赖、无共享可变状态。
        // ⚠️ `Promise.all` 而非 `allSettled`：中止（`AbortError`）必须原样逃逸
        //（与 `contextWindowFor` 同口径）；非中止的失败已被 `capabilityOf` 折算成
        // `resolved: false` 的保守值，不会让 `Promise.all` reject。
        // ⚠️ **轮内保序**：`Promise.all` 的结果与输入同序 ⇒ `targets` 在**每一轮内**都是
        //   `rankCandidates` 给出的临期序（派发顺序是这个适配器的核心语义，绝不能乱）。
        //   ⚠️ 但 `auto` 池整体**不再是**临期序的子序列：`pickDiversified` 把同渠道超额的
        //   候选推迟到别家之后 ⇒ 依赖「`targets[0]` 就是临期最早」的逻辑只在链路上成立
        //   （auto 池上只保证「第一家」是临期最早的）。
        // ⚠️ **只有 auto 池做分散**：它的候选来自所有渠道，直接 `slice` 会让同一渠道占满
        //   名额（2026-11-14 NAS 生产故障：前 9 名全是 qoder，账号整体排队时 9 次切换全在
        //   qoder 内部打转、名额用完直接报错，别的渠道一个都没轮到）。
        //   ⇒ 第一轮每家最多 `min(2, limit - 1)` 个、名额有剩再按原序补齐。
        //   ⚠️ 为什么 `limit - 1`：`limit <= 2` 的部署（只登录两家时 `limit` 恰好是 2）
        //   若只按 `perProvider = 2` 收，会**完全不分散** —— 必须永远给别家留一个名额。
        //   ⚠️ **链路（具名模型）保持 `slice`**：链路的成员序是用户手搭的**显式意图**
        //   （「先试哪个、失败再试哪个」），在这里重排等于篡改用户决定；而且
        //   `limit = maxAttemptsFor(catalog)` = 「最长链路的成员数」⇒ 对本链路**一个都
        //   不截断**，`slice` 与「不截断」逐字节等价。两条分支的区别只在「池是不是全渠道」。
        //   ⚠️ **2026-11-22 现状**：目录只由 `combo-store` 产出（id 恒为 `combo:` 前缀）⇒
        //   本判据在现装配下不命中；保留它是为了让历史 `aggregate/auto` 全渠道池回来时
        //   不必再改一次派发路径（M3 把注释里承诺的 `pickDiversified` 真正实现出来）。
        const picked = model === AGGREGATE_AUTO_MODEL
            // ⚠️ 候选对象的 provider 字段名是 **`provider`**（建池处 `pool.push({ provider:
            //    member.provider, … })`），不是 `providerId`；显式传取值函数而不是在
            //    `aggregate-core` 里猜字段名（两处实现必然漂移）。
            ? pickDiversified(ranked, limit, (candidate) => candidate.provider)
            : ranked.slice(0, limit);
        const capabilities = await Promise.all(picked.map((candidate) => this.capabilityOf(candidate.provider, candidate.realId, signal)));
        const targets = picked.map((candidate, index) => {
            const capability = capabilities[index];
            // ⚠️ 只取 `DispatchTarget` 需要的两项：`capability` 上的 `contextWindow` /
            //    `resolved` 是本适配器内部的推导中间量，摊进目标对象只会在日志与
            //    序列化里留下无意义的字段（`resolved` 尤其容易被误读成「这次请求成功了」）。
            return { ...candidate, efforts: capability.efforts, imageCapable: capability.imageCapable };
        });
        // ⚠️ 只在**非空**时写缓存：空候选通常意味着「所有渠道都不可用」——那是**瞬时**
        // 状态（如额度刚好用尽、账号正在限流），缓存 60 秒会让用户在这期间即使恢复了
        // 也仍报「没有任何可用候选」。
        const result = { at: now, targets, expiryOnlyExhausted, rejectedWhy };
        if (targets.length > 0)
            this.choiceCache.set(cacheKey, result);
        this.#noteCandidateAudit(model, combo, result);
        return result;
    }
    /**
     * 逐个候选问账号池「该候选**自己的模型**上还有可用账号吗」。
     *
     * ## ⚠️⚠️ 为什么返回**映射**而不是「过滤后的数组」（真实缺陷，对抗审计实测证伪）
     *
     * 我上一版返回「过滤后的数组」，调用方拿它去折算临期 —— 但**建池时每个候选的
     * `expiry` 初值是 `NEVER`**，而 `rankCandidates`（`aggregate-core.ts`）
     * **只剔除 `UNUSABLE`**（`NEVER` 是合法排序值：「可用、只是不临期」）。
     * ⇒ 被过滤掉的候选 `expiry` 仍是 `NEVER`，**照样进入候选序**、只是排最后；
     * 当前面的候选失败时**回落到它**（`targets` 逐个尝试）。
     *
     * 实测：buddy 可用 + codearts 在该模型上额度已尽 ⇒ 候选序 `[buddy, codearts]`，
     * buddy 失败后请求**发往 codearts** —— 缺陷只是被推迟而非消除。
     *
     * ⇒ 必须让调用方**显式把 `expiry` 置 `UNUSABLE`**（那才是 `rankCandidates` 读的字段）。
     * 返回映射就是为了让「谁不可用」这个事实能落到调用方的赋值上。
     *
     * ## ⚠️⚠️ 为什么必须按 `realId` 复核，不能只靠临期折算
     *
     * 各 provider 的「额度耗尽」是按 **modelId** 记账的：
     * `AccountPool.getAvailableAccount` / `listAvailableCredentials` 都按
     * `entry.modelRateLimits[modelId]` 过滤候选（`account-pool.ts`），
     * 而 codearts 的 benefit（免费额度）耗尽正是写进那里的
     * （`llm-adapter.ts` 的三处 `updateModelRateLimit` 调用）。
     *
     * 但 `createExpiryProbe` 取号时用的模型键是**该渠道目录的第一个模型**
     * （`src/index.ts` 的 `firstModelIdOf`：`models[0]?.id`），而**聚合层要派发的是
     * 候选自己的 `realId`** —— 两者常常不是同一个模型（一个虚拟模型会挂多渠道多模型的
     * 候选表）。于是：
     *
     * | 场景 | 探测用的键 | 实际派发 | `modelRateLimits` 过滤 | 结果 |
     * |---|---|---|---|---|
     * | auto | `firstModelOf`（= 实际派发） | 同一个 | ✓ 生效 | 已覆盖 |
     * | **aggregate** | `models[0]` | **候选 `realId`** | ✗ **失效** | **缺口可达** |
     *
     * ## 返回值
     *
     * `Map<候选, 是否有可用账号>`：`false` = 明确查到「该模型上无可用账号」；
     * `true` = 有可用账号 / 池未实现该方法 / 查询异常（后两者是**保留**的取舍）。
     * ⚠️ 用 `Map` 而非 `Set` 是为了让「查过且为真」与「没查」在类型上可区分 ——
     * 虽然调用方按 `=== false` 判据处理，两者等价。
     *
     * ## 取舍
     *
     * - ⚠️ **只在池实现了 `getAvailableAccount` 时过滤**：它是既有 API，但大量单测桩
     *   只实现了 `disabledModelsFor`（见 `{@link refreshCatalog}` 的注释）。缺失时**跳过过滤**而不是
     *   判成不可用 —— 宁可少筛一层，不可把整池误剔除（与 `aggregate-expiry.ts` 对
     *   `listAvailableCredentials` 缺失时的降级同一取向）。
     * - ⚠️ 查询失败（抛错）时**保留该候选**：一次池查询异常不该让渠道整体消失。
     * - ⚠️ **中止必须原样逃逸**（与 `candidatesFor` / `capabilityOf` 同一口径，
     *   本仓库已在该缺陷上复发三次）。
     */
    async availableByModel(pool, signal) {
        const out = new Map();
        const accountPool = this.options.accountPool;
        if (typeof accountPool.getAvailableAccount !== 'function')
            return out;
        for (const candidate of pool) {
            signal?.throwIfAborted();
            try {
                const available = await accountPool.getAvailableAccount(candidate.provider, candidate.realId);
                out.set(candidate, available !== null && available !== undefined);
            }
            catch (error) {
                if (isAbortLike(error, signal))
                    throw error;
                // 查询异常 ⇒ 保留该候选（见方法注释的取舍）。
                out.set(candidate, true);
            }
        }
        /* ⚠️ **目标级零输出冷却过滤**（用户 2026-11-30 报障）：
           该候选 10 分钟内「收下请求却零输出」过一次 ⇒ 本轮直接判不可用（`false`）。
           判据/时长唯一权威在 `zero-output-guard.js`（`isTargetCoolingDown`）。 */
        for (const candidate of pool) {
            if (out.get(candidate) !== true)
                continue;
            if (isTargetCoolingDown(this.zeroOutputCooldowns, candidate.provider, candidate.realId, Date.now()))
                out.set(candidate, false);
            // 首字超时冷却：同一判据原语，另一张表（理由见常数注释）。
            if (isTargetCoolingDown(this.firstTokenCooldowns, candidate.provider, candidate.realId, Date.now()))
                out.set(candidate, false);
        }
        return out;
    }
    /**
     * 取目标模型的**三项**能力：**上下文窗口**、**思考档位 id**、**是否收得了图片**。
     *
     * ⚠️ 三项**共用同一次 `resolveModelInfo` 调用** —— 不额外发请求。这是把窗口与
     * 图片能力做成「顺带取回」而不是「另查一遍」的原因（选型路径上每次请求都会走这里，
     * 多一次解析就是多一次上游交互）。
     *
     * ⚠️ 失败时按**保守**方向回落：窗口 `undefined`（不编造，由调用方兜底）、
     * 档位为空（不下发该字段）、图片为 `false`（不把它当带图候选）。
     * 理由见 {@link DispatchTarget.imageCapable} 与 {@link AGGREGATE_FALLBACK_CONTEXT_WINDOW}。
     *
     * ⚠️ **成功的解析结果进 {@link capabilityCache}**（见那里的长注释：失败**不**缓存）。
     *
     * ⚠️⚠️ **每次解析都有独立预算**（{@link AGGREGATE_CAPABILITY_TIMEOUT_MS}，默认 3 秒）。
     * 没有它时，候选池里一个在 DNS/TCP 层挂住的渠道（实测 `autoclaw` 的目录端点
     * ETIMEDOUT 21.6 秒，它自己的 8 秒 `AbortController` 管不到）会让**每一轮**请求
     * 都白等一次；`buildModelCatalog` 又会把它乘以虚拟模型数。见常量处的实测数据。
     */
    /**
     * 用户改了「模型参数」（上下文 / 输出上限 / 识图 / 思考）⇒ 清掉**按旧参数算出来**的缓存。
     *
     * ## 为什么必须有（真实缺陷，用户报障 2026-11-29）
     *
     * 用户把小力孩 / toter 的上下文窗口改成 1,000,000 后：
     * - **直连**该模型立刻生效（`model-catalog.js` 每次 `resolveModelInfo` 现读覆盖）；
     * - **聚合链路**仍报 200,000（兜底值）—— 因为 `capabilityCache` 与 `contextWindowCache`
     *   **没有 TTL**，只在 `refreshCatalog` 时清空，而那次清空远早于用户改参数。
     *
     * ⇒ 用户看到的是「我明明改了 1M，它却没用」，且**没有任何报错**。
     *
     * ## 为什么用修订号而不是「通知」
     *
     * 覆盖表是模块级单例（30+ 家适配器共用），写入点是 `lib/index.js` 的一个 HTTP 处理器，
     * 它拿不到本适配器实例。让写方去通知读方需要一层装配期回连，容易漏（漏了就是静默失效）；
     * 修订号则是**读方自检**：每轮开头比一次数字，不一致就清。新增缓存也不会漏 ——
     * 清缓存的动作全在本方法里。
     *
     * ⚠️ 只做 `Map.clear()`，**不重算**：真正的重算由随后的正常路径按需触发，
     *    这里若主动重算等于在热路径上多打一轮上游。
     */
    syncOverridesRevision() {
        const current = overridesRevision();
        if (current === this.overridesRevisionSeen)
            return;
        this.overridesRevisionSeen = current;
        // 能力（含识图 / 档位 / 成员窗口）按旧参数算过 ⇒ 作废。
        this.capabilityCache.clear();
        this.capabilityFailureCache.clear();
        // 聚合窗口是成员窗口的交集 ⇒ 成员窗口变了，交集必须重算。
        this.contextWindowCache.clear();
        // 候选序与「参与轮换」判定也可能受影响 ⇒ 一并作废（成本只是一次重建）。
        this.choiceCache.clear();
    }
    /**
     * 「临期排序」快照：把 `combo.models` 的**顺序**按 `rankCacheMs` 缓存起来。
     *
     * ## 为什么需要（用户 2026-12-02 要求）
     *
     * > 「那个默认按临期排序的，也加一个排序时间，10 分钟刷新一次排序」
     *
     * `rankCandidates` 按余额到期时刻升序。两个到期接近的渠道（实测 toter 与 trae）
     * 每轮重算时会**来回交替**排在首位 —— 用户看到的就是「跳来跳去」。
     * 把**排序结果**缓存 10 分钟，候选序就稳定下来。
     *
     * ## 语义边界（很重要，别把缓存做过头）
     *
     * | 缓存 | 不缓存 |
     * |---|---|
     * | 成员之间的**先后顺序** | 该成员**此刻是否可用** |
     *
     * ⇒ 冷却（`failureMemory` / 零输出 / 首字超时）、渠道关闭、账号失效仍然
     * **实时**生效：本方法只给出「顺序表」，`rankCandidates` 之后照常剔除
     * `UNUSABLE`。这正是用户要的两条并存语义：排序稳定 + 出错立刻排后。
     *
     * ⚠️ 只对 `order === 'expiry'` 生效（`manual` 本来就是用户手排的固定序，
     *    不需要也不该被缓存改动）。
     * ⚠️ 缓存键含成员序列指纹：用户改了链路成员，顺序缓存立即失效。
     *
     * @param {string} model 虚拟模型 id
     * @param {Array<{provider: string, realId: string, expiry: number, price: number}>} pool 冷却后的候选池
     * @param {object} combo 链路配置
     * @param {number} now 当前时刻
     * @returns {Array} 按缓存顺序重排后的候选池
     */
    /**
     * 记下「这条链路一共几个成员、几个进了候选、其余的为什么没进」。
     *
     * 用户 2026-12-07 报障：
     * > 「我那个链路渠道是有 8 个模型，但是它为什么候选才 6 个？
     * >   如果说是因为余额用尽或者什么原因没有进候选的话，应该在那个冷却的地方有提醒吧？」
     *
     * 原先 `rejectedWhy` 只在「候选**全空**」时才被读来拼报错文案；部分成员被剔除时，
     * 那几条原因**直接丢掉** ⇒ 面板只显示「候选 6 个」，用户不知道另外 2 个去哪了。
     *
     * ⚠️ 只留**最近一次**（快照，不是历史）：它回答的是「此刻为什么这样」。
     * ⚠️ 缓存命中也必须记 —— 否则 60 秒 TTL 窗口内进面板会看到空构成。
     *
     * @param model 虚拟模型 id
     * @param combo 链路配置（要它的 `models.length` 作为成员总数）
     * @param result `candidatesFor` 的结果（含 `targets` 与 `rejectedWhy`）
     */
    #noteCandidateAudit(model, combo, result) {
        const members = Array.isArray(combo?.models) ? combo.models.length : 0;
        const entered = Array.isArray(result?.targets) ? result.targets.length : 0;
        const rejectedWhy = result?.rejectedWhy;
        const excluded = [];
        if (rejectedWhy !== undefined && typeof rejectedWhy[Symbol.iterator] === 'function') {
            for (const [key, reason] of rejectedWhy) {
                const parts = String(key).split('\u0000');
                excluded.push({
                    provider: parts[0] ?? '',
                    model: parts.slice(1).join('\u0000'),
                    kind: typeof reason?.kind === 'string' ? reason.kind : 'unknown',
                    ...(typeof reason?.untilMs === 'number' && Number.isFinite(reason.untilMs)
                        ? { untilMs: reason.untilMs } : {}),
                });
            }
        }
        this.candidateAudit.set(model, { at: Date.now(), members, entered, excluded });
    }

    #applyRankCache(model, pool, combo, now) {
        const cacheMs = combo.rankCacheMs ?? 600_000;
        // ⚠️ 关闭缓存时必须**照常排一次**再返回，不能把未排序的 pool 直接交出去：
        //    池是成员声明顺序，不是临期序（这个坑实测踩过：关掉缓存后顺序反而退回声明序）。
        if (cacheMs <= 0) return rankCandidates(pool, undefined);
        // 指纹：成员集合（**不含顺序** —— 池的顺序来自成员声明，与排序结果无关）。
        const fingerprint = `${model}\u0000${pool.map((c) => `${c.provider}\u0001${c.realId}`).sort().join('\u0002')}`;
        const hit = this.rankCache.get(model);
        if (hit !== undefined && hit.fingerprint === fingerprint && now - hit.at < cacheMs) {
            /* ⚠️⚠️ 命中时返回的是**最终序**，调用方**不得**再排一次（真实缺陷，2026-12-01 实测）：
               初版实现返回「按缓存顺序排好的池」，而调用方又套了一层 `rankCandidates`
               ⇒ 而它按 `expiry` 升序重排 ⇒ 缓存顺序被**当场覆盖**，功能等于没做
               （实测：两轮都按实时临期排序，缓存完全无效）。
               ⇒ 本方法现在对「cacheMs=0」也返回排序结果，调用方直接用它，不再叠加排序。
               ⚠️ 池里少了谁（被冷却）就跳过谁，多了谁就排最后（新成员按临期插后面）。 */
            const order = new Map(hit.order.map((key, index) => [key, index]));
            return pool.slice()
                /* ⚠️⚠️ **必须先剔除 `UNUSABLE`**（真实缺陷，2026-12-02 实测抓到）：
                   命中缓存的分支初版直接 `sort` 就返回，而 `rankCandidates` 的过滤
                   （`expiry !== UNUSABLE`）只发生在**未命中**那条路上 ⇒
                   处于冷却中的候选（`applyCooldown` 刚标成 `UNUSABLE`）被原样留下
                   ⇒ 用户要求的「报错的渠道排到后面」在这条路径上**完全失效**，
                   冷却中的渠道照样会被派发。
                   实测：`loomy` 记了 15 分钟冷却，第 2 轮 targets 里仍有 `loomy@-1`。
                   ⚠️ 这段过滤与 `rankCandidates` 是同一条判据（都用 `UNUSABLE` 哨兵），
                      不是另写一套「可用性」概念。 */
                .filter((candidate) => candidate.expiry !== UNUSABLE)
                .sort((a, b) => {
                    /* ⚠️ 免费优先必须**排在缓存序之前**：缓存序是按临期算出来的，
                       免费候选若在缓存里排第 8，光靠缓存会把它继续压在第 8。
                       （用户 2026-12-17：免费的先烧，与哪一天到期无关。）*/
                    const fa = a.free === true ? 0 : 1;
                    const fb = b.free === true ? 0 : 1;
                    if (fa !== fb) return fa - fb;
                    const ra = order.get(`${a.provider}\u0001${a.realId}`) ?? Number.POSITIVE_INFINITY;
                    const rb = order.get(`${b.provider}\u0001${b.realId}`) ?? Number.POSITIVE_INFINITY;
                    if (ra !== rb) return ra - rb;
                    // 两个都是新成员 ⇒ 退回收临期序，别让它们的相对次序变成随机。
                    // ⚠️ 末位不再比倍率（用户 2026-12-17：跨渠道比价无意义）。
                    if (a.expiry !== b.expiry) return a.expiry - b.expiry;
                    return 0;
                });
        }
        // 未命中 ⇒ 按临期排序算一次，把**顺序**记下来（数值本身不缓存，见上方语义边界）。
        /**
         * ⚠️⚠️ **「同一天到期」的成员之间必须保持稳定次序**（用户 2026-12-08 要求）。
         *
         * 用户原话：
         * > 「我想让它现在变成每日就是今日额度，临期的都是今天的，都一样的话，
         * >   它的排序是固定的，而不是一直换来换去的。」
         *
         * ## 问题
         *
         * `rankCandidates` 按 `expiry` **毫秒级**升序。而「今天到期」的那些成员，
         * 各自的到期时刻可能差几秒到几小时（不同渠道的「当日 24:00」算法、
         * 或资源包各自的 `deductionEndTime`）⇒ 每 10 分钟重排时顺序都可能翻一次，
         * 用户看到的就是「跳来跳去」，而且每次跳都可能换一个模型、白烧一份额度。
         *
         * ## 修法
         *
         * 把到期时刻**按天归并**后再排：同一天到期的成员之间，沿用**上一轮已有的相对次序**
         * （新出现的成员按原临期序插在该组末尾）。这样：
         * - 跨天的次序仍然实时跟着临期走（明天到期的永远排在今天到期之后）；
         * - 同一天内的次序**稳定**，不会因为几秒之差翻来覆去；
         * - 某个成员额度用完（`UNUSABLE`）⇒ 它被剔掉，同组下一个自然递补 ——
         *   正是用户要的「用完快过期的就跳下一个」。
         *
         * ⚠️ 与 `rankCacheMs`/`lockRounds` 的关系：那两者控制的是**多久重算/锁几轮**，
         *    本段保证的是**重算结果本身稳定**。三者叠加才是「排一次就稳住」。
         */
        const sorted = rankCandidates(pool, undefined);
        const dayKeyOf = (ts) => {
            const n = Number(ts);
            if (!Number.isFinite(n)) return 'never';
            // UTC+8 的自然日（与仓库其它地方的「当日 24:00」口径一致）。
            return String(Math.floor((n + 8 * 3600_000) / 86_400_000));
        };
        /** 上一轮同一天的相对次序（键 = 天 + 成员）。 */
        const previousOrder = new Map(
            (hit?.order ?? []).map((key, index) => [key, index]),
        );
        const withDayGrouping = sorted.slice().sort((a, b) => {
            /* ⚠️ 免费优先必须**排在「按天归并」之前**（用户 2026-12-17）。
               否则免费候选（通常 `expiry = NEVER` ⇒ dayKey='never'）会被
               「跨天时 never 永远排最后」那条规则压回末尾 —— 免费优先等于没做。 */
            const fa = a.free === true ? 0 : 1;
            const fb = b.free === true ? 0 : 1;
            if (fa !== fb) return fa - fb;
            const dayA = dayKeyOf(a.expiry);
            const dayB = dayKeyOf(b.expiry);
            if (dayA !== dayB) {
                /* 跨天：仍然按到期时刻升序（'never' 代表无限/永久，永远排最后）。 */
                if (dayA === 'never') return 1;
                if (dayB === 'never') return -1;
                return Number(a.expiry) - Number(b.expiry);
            }
            /* 同一天：沿用上一轮的相对次序；新成员退回收原临期序。 */
            const keyA = `${a.provider}\u0001${a.realId}`;
            const keyB = `${b.provider}\u0001${b.realId}`;
            const prevA = previousOrder.get(keyA);
            const prevB = previousOrder.get(keyB);
            if (prevA !== undefined && prevB !== undefined && prevA !== prevB) return prevA - prevB;
            if (prevA !== undefined && prevB === undefined) return -1;
            if (prevA === undefined && prevB !== undefined) return 1;
            // ⚠️ 末位不再比倍率（用户 2026-12-17：跨渠道比价无意义）。
            if (a.expiry !== b.expiry) return a.expiry - b.expiry;
            return 0;
        });
        this.rankCache.set(model, {
            at: now,
            fingerprint,
            order: withDayGrouping.map((c) => `${c.provider}\u0001${c.realId}`),
        });
        return withDayGrouping;
    }
    async capabilityOf(provider, realId, signal) {
        this.syncOverridesRevision();
        const key = `${provider}\u0000${realId}`;
        const cached = this.capabilityCache.get(key);
        if (cached !== undefined) {
            /* ⚠️⚠️ **必须检查 TTL**（2026-11-30 巡查发现）：原实现无 TTL，
               只在 `refreshCatalog` / `syncOverridesRevision` 时清空 ⇒ 上游能力变化后
               一直用旧值（识图 / 档位 / 窗口都可能过期），且完全静默。
               缓存值改为 `{at, value}`，到期即删并重探。 */
            const now = this.options.now?.() ?? Date.now();
            const ttl = this.options.capabilityTtlMs ?? AGGREGATE_CAPABILITY_TTL_MS;
            if (now - cached.at < ttl)
                return cached.value;
            // 到期即清：不留陈旧条目（否则下次还要再判一遍 TTL）。
            this.capabilityCache.delete(key);
        }
        // ⚠️ 失败短缓存（{@link capabilityFailureCache}）：TTL 内的重复询问直接回保守值，
        //    不再等一次超时。命中**不算**成功，返回的仍是 `resolved: false`。
        const now = this.options.now?.() ?? Date.now();
        const failedAt = this.capabilityFailureCache.get(key);
        if (failedAt !== undefined) {
            const ttl = this.options.capabilityFailureTtlMs ?? AGGREGATE_CAPABILITY_FAILURE_TTL_MS;
            if (now - failedAt < ttl)
                return { efforts: [], imageCapable: false, resolved: false };
            // 到期即清（不要留着陈旧时刻，否则下次再看还得重算一遍）。
            this.capabilityFailureCache.delete(key);
        }
        // ⚠️⚠️ **在飞合并**（{@link capabilityInFlight}）：同一候选的并发询问共享一次
        //    底层解析。实测宿主对 41 个虚拟模型并行 `resolveModelInfo` 时，同一候选会被
        //    重复解析 2 次（`capabilityCache` 在 `await` 之后才写，挡不住同一拍）。
        //    ⚠️ **只共享成功值**：失败不进 `capabilityInFlight`（`finally` 无条件删），
        //    失败固化只由 `capabilityFailureCache` 按 30 秒显式控制。
        const inFlight = this.capabilityInFlight.get(key);
        if (inFlight !== undefined)
            return await inFlight;
        const task = this.resolveCapability(provider, realId, key, now, signal);
        this.capabilityInFlight.set(key, task);
        try {
            return await task;
        }
        finally {
            // ⚠️ 无条件删（成功与失败都删）：失败**不得**在这里被记住 —— 那只由
            //    {@link capabilityFailureCache} 按 30 秒显式控制。
            if (this.capabilityInFlight.get(key) === task)
                this.capabilityInFlight.delete(key);
        }
    }
    /**
     * {@link capabilityOf} 的**单次**解析体（在飞合并的实际执行部分）。
     *
     * ⚠️ 抽出来是为了让「在飞合并」只包一层：`capabilityOf` 负责查两张缓存 + 登记/清除在飞表，本方法只做「问一次 + 折算」。
     */
    async resolveCapability(provider, realId, key, now, signal) {
        try {
            const info = await this.resolveWithBudget(provider, realId, signal);
            const efforts = (info.reasoning?.efforts ?? [])
                .map((effort) => String(effort.id))
                .filter((id) => id.length > 0);
            // ⚠️ DSH 已校验过 `context.contextWindow` 是**正整数**
            //（`dsh-llm/lib/index.js` 的 `normalizeModelInfo`：非整数或 ≤0 抛
            // `INVALID_MODEL_CONTEXT`），故这里不必重复校验；但仍按「不编造」口径
            // 只在**有值**时记录，缺省保持 `undefined`。
            const capability = {
                efforts,
                imageCapable: info.inputModalities?.includes('image') === true,
                resolved: true,
                ...info.context === undefined ? {} : { contextWindow: info.context.contextWindow },
            };
            // ⚠️ 写入时带时间戳：`capabilityOf` 读取处据此判 TTL（见那里的注释）。
            this.capabilityCache.set(key, { at: now, value: capability });
            // ⚠️ 清掉失败记录。**当前这一步没有行为效果**（变异测试实测：删掉它全部用例仍绿）：
            //    `capabilityCache` 在方法开头就先查，成功写入后失败记录再也不会被读到
            //    （唯一会清 `capabilityCache` 的 `refreshCatalog` 同时清本表）。
            //    保留它是**防御性**的：①内存卫生（不留 30 秒的死条目）；
            //    ②若将来有人调整两个缓存的查询优先级，这里不会变成「成功之后仍被
            //    30 秒前的失败记录压住」的静默缺陷。
            this.capabilityFailureCache.delete(key);
            return capability;
        }
        catch (error) {
            // ⚠️⚠️ **中止不得被折算成「无档位 / 不支持图片」**（真实缺陷，全分支终审 I3：
            // 这是同一缺陷的**第三处** —— `aggregate-expiry.ts` 与 `candidatesFor` 各修过一处）。
            //
            // `resolveModelInfo` **接收 `signal`**（`dsh-llm/lib/index.js` 的
            // `resolveModelInfo(provider, model, signal)`）⇒ 中止时它会抛 `AbortError`，
            // 而这个 throw 落在本 `try` 内。若直接回落到保守默认值，取消请求的用户会看到
            // 「候选渠道都不支持图片输入」这类**与中止无关**的误导性报错，且整轮不会中止。
            // 与本仓库口径相反：中止应**立刻**以 `AbortError` 结束
            //（`aggregate-core.ts` 的哨兵注释：「abort 立刻抛，绝不折算」）。
            //
            // ⚠️⚠️ **判据必须与 `isAbortLike` 逐格同构（2026-10-12 审计实测补全）**：
            // 本处原先只认 `name === 'AbortError'`，同族分叉的**第三处**。
            // 不修的话，同一份 499 报文在这里会被折算成 `{imageCapable:false}` ⇒
            // 用户看到「候选渠道都不支持图片输入」这类与中止无关的误导性报错。
            signal?.throwIfAborted();
            if (isAbortLike(error, signal))
                throw error;
            // ⚠️ 走这里的结果**不进** `capabilityCache`（见那里的注释）——否则一次瞬时
            //    失败会让该候选在整段目录 TTL 内恒被当成「无档位 / 不支持图片 / 无窗口」。
            // ⚠️ 但**要进** `capabilityFailureCache`（只有 30 秒）：完全不记会让持续故障的
            //    候选在每一轮请求、每一次目录构建里都被重新等一次超时（见那里的注释）。
            this.capabilityFailureCache.set(key, now);
            return { efforts: [], imageCapable: false, resolved: false };
        }
    }
    /**
     * 带**独立预算**的 `resolveModelInfo`。
     *
     * ## ⚠️ 为什么不能用 `AbortSignal.timeout` 单独了事
     *
     * 超时后必须**区分**「预算用尽」与「调用方中止」：前者按「这个候选暂时问不出来」
     * 处理（保守回落 + 记失败短缓存），后者必须原样抛出 `AbortError`（否则用户取消
     * 后整轮还在跑）。故这里自己造一个 `controller`，超时时抛一个**名字可辨识**的
     * 哨兵错误，由 {@link capabilityOf} 的 catch 分支按 `isAbortLike` 区分。
     *
     * ⚠️ 与 {@link withBackgroundDeadline} 同一口径：**放弃等待 ≠ 取消**。
     * `resolveModelInfo` 会透传 `signal` 给各适配器，故这里额外把预算信号
     * `AbortSignal.any([signal, budget])` 传下去 —— 预算到期时底层请求能被打断的
     * 部分会被打断；打不断的（DNS 解析、TCP 建连）由我们这边**不再等**兜住。
     *
     * ⚠️ 定时器必须 `unref()`（与 `withBackgroundDeadline` 同约定）：宿主常驻进程里
     * 一个 pending 的 3 秒定时器不该拖住退出。
     */
    async resolveWithBudget(provider, realId, signal) {
        const budgetMs = this.options.capabilityTimeoutMs ?? AGGREGATE_CAPABILITY_TIMEOUT_MS;
        // ⚠️ 预算 ≤ 0 视为「不设预算」（测试里想模拟真实上游挂住时用得到）。
        if (budgetMs <= 0)
            return this.ctx.llm.resolveModelInfo(provider, realId, signal);
        const controller = new AbortController();
        const composed = signal === undefined
            ? controller.signal
            : AbortSignal.any([signal, controller.signal]);
        let timedOut = false;
        let timer;
        /** 构造「放弃等待」哨兵（**只在这一处构造**，见下方 catch 分支的注释）。 */
        const deadlineError = () => {
            const error = new Error(`aggregate: 候选 ${provider}/${realId} 的能力解析超过 ${budgetMs}ms（放弃等待，不取消用户请求）`);
            error.name = CAPABILITY_DEADLINE_NAME;
            return error;
        };
        const budget = new Promise((_resolve, reject) => {
            timer = setTimeout(() => {
                timedOut = true;
                // ⚠️ **顺序是承重件**：先 `reject` 哨兵、再 `abort`。
                //
                // 反过来写（先 abort 再 reject）时，`abort` 会**同步**触发底层适配器的
                // `signal` 监听器 —— 真实实现（fetch / undici）在那里以 `AbortError`
                // 结算 ⇒ 该 Promise 的 race 反应**先于**哨兵入队 ⇒ `Promise.race` 以
                // `AbortError` 结算 ⇒ `capabilityOf` 的 `isAbortLike` 把它读成「用户取消」
                // 原样抛出 ⇒ **整轮请求失败**，而真相只是某个渠道的元数据读慢了
                // （实测复现：`THREW name=AbortError`，见 `aggregate-adapter.spec.ts` 的
                // 「预算到期 ≠ 调用方取消」）。
                reject(deadlineError());
                // ⚠️ 再 abort：`resolveModelInfo` 的适配器实现会检查 `signal`，
                //    abort 能让**可中断**的部分立刻收尾，避免泄漏在途请求。
                controller.abort();
            }, budgetMs);
            timer.unref?.();
        });
        try {
            // ⚠️ 底层 Promise 必须**自己挂一个 catch**：`Promise.race` 只接管赢家的结算，
            //    输掉的那条若随后 reject（预算到期我们 abort 了 `composed` ⇒ 底层请求
            //    抛 `AbortError`）就会变成**未处理拒绝**，在宿主里打出噪音甚至在严格
            //    运行时直接终止进程。这里吞掉它是有意的：赢家已经把结论交付给调用方了。
            const pending = this.ctx.llm.resolveModelInfo(provider, realId, composed);
            void pending.catch(() => { });
            return await Promise.race([pending, budget]);
        }
        catch (error) {
            // ⚠️⚠️ **兜住「abort 抢赢 race」这条竞态**（真实缺陷，2026-10-20 两轮独立
            //    审计 + 本轮复核实测）。上面的顺序调整能让哨兵**通常**赢，但胜负取决于
            //    微任务入队次序，而各适配器的结算形态不同（`async` 包装会多一拍、
            //    裸 `new Promise` 在 abort 里同步 reject 则少一拍）⇒ **不能只靠顺序**。
            //    判据用 `timedOut`（我们自己的预算确实到期了）：此时无论谁赢，结论都是
            //    「放弃等待」而不是「调用方取消」⇒ 一律折算成哨兵。
            //    ⚠️ 调用方真取消（`signal.aborted`）时 `timedOut` 为 `false`，
            //    原样抛出 `AbortError` —— 两条语义仍然分得开。
            if (timedOut)
                throw deadlineError();
            throw error;
        }
        finally {
            if (timer !== undefined)
                clearTimeout(timer);
        }
    }
    /**
     * 该虚拟模型的**上下文窗口声明值**：**候选集的最大值**。
     *
     * ## 口径（设计文档 §4.1「ctx / 图片 / 档位取候选集的能力并集」）
     *
     * 取**最大值**而不是最小值/交集，理由与档位取并集同源：
     *
     * - 声明的窗口是给**宿主**看的（压缩阈值 + 占用指示器），而一次请求实际发往
     *   哪个候选**在声明时还没定**（`prepareCall` 是发起请求之前就返回元数据的）。
     *   取最小值意味着「池里有一条 262144 的候选，就把整池按 262144 声明」——
     *   用户明明在用 1M 的渠道，界面与压缩却按最小的那条算，与本条报障同类；
     * - 取最大值后，若某次真的切到了窗口更小的候选，**由既有的失败切换兜住**
     *   （上游报超长 → 换下一个候选重试）。代价是可能白跑一轮，而最小值口径的
     *   代价是**每一次**请求都被按最小窗口过早压缩 —— 后者持续存在，前者只在
     *   恰好选中小窗口候选时发生。
     *
     * ⚠️ **一个候选的窗口都取不到时**（渠道全部未登录 / 该渠道的 `resolveModel`
     * 不声明窗口）回落到 {@link AGGREGATE_FALLBACK_CONTEXT_WINDOW} —— 不能返回
     * `undefined`，`dsh-compaction-basic` 会抛 `TargetPressureConfigError`。
     *
     * ⚠️ 本方法**不做任何余额探测**（`resolveModel` 会被 `buildModelCatalog` 对
     * 目录里每个模型各调一次），只是读/填能力缓存。
     *
     * ⚠️ **取不到窗口的候选也进入循环**：它不拉低结果，但要为它解析一次能力 ——
     * 解析结果会进缓存，供同一候选在派发路径上复用。
     *
     * ## ⚠️⚠️ 退化判决也记忆化，但只活 30 秒（2026-10-20 用户报障后改）
     *
     * 原实现是「只有**每一个**候选都解析成功时才记忆化」。那条判据的**动机是对的**
     * （不能把瞬时故障固化成持续状态 —— `AGENTS.md` 的「`refreshable` 单向门」），
     * 但**手段过强**：候选池里只要有一个渠道持续故障，本方法就**永不**写缓存，
     * 于是每一轮请求、每一次 `buildModelCatalog` 都要把全部候选重新解析一遍。
     *
     * 实测（`aggregate/deepseek-v4-1-flash`，候选 13 家，其中 `autoclaw` 的目录端点
     * 在 DNS/TCP 层 ETIMEDOUT 21.6 秒）：
     *
     * ```
     * 第1次 prepareCall = 16015 ms   第2次 = 8001 ms   第3次 = 8009 ms
     * contextWindowCache 命中? ★否 —— 永不记忆化
     * ```
     *
     * 用户侧的观感是「每次发消息先白等 60 多秒」，而同模型直连 `workbuddy` 只有 0.8 秒。
     *
     * ⇒ 现行口径：**退化判决照样写缓存**，但打上 `degraded` 标记，有效期只有
     * {@link AGGREGATE_CONTEXT_WINDOW_DEGRADED_TTL_MS}（30 秒，目录 TTL 的一半）。
     * 这样既不再每轮重试坏候选，又能在上游恢复后最迟 30 秒自动纠正 ——
     * 「不固化瞬时故障」这条**约束**仍然成立，只是把「永不缓存」换成了「缓存很短」。
     * ⚠️⚠️ **退化期间声明的窗口方向是「可能偏大」，不是「偏保守」**（2026-10-20
     * 对抗审计实测证伪）：
     *
     * | 情形 | 声明值 | 与真实窗口比 | 后果 |
     * |---|---|---|---|
     * | 有候选解析成功 | 已成功那部分的最大值 | **≤** 真实最大值 | 保守（提前压缩） |
     * | **全部候选都失败** | `AGGREGATE_FALLBACK_CONTEXT_WINDOW`（200_000） | 可能 **>** 真实值 | **偏大** ⇒ 压缩阈值推后 ⇒ 上游 `CONTEXT_WINDOW_EXCEEDED` |
     *
     * 实测：唯一候选真实窗口 131_072（128K）而解析失败 ⇒ 声明 **200_000**（大 52%）。
     * 同文件的**冷帧**常量 `AGGREGATE_COLD_CONTEXT_WINDOW`=131_072 才是真保守 ⇒
     * 两个「保守兜底」方向相反（该取值是**既有行为**，master 上同样是 200_000，
     * 不是本 PR 引入；本 PR 引入的只是那句写错方向的注释）。
     *
     * ⚠️ 完整判决（全部候选都解析成功）的有效期跟目录 TTL 走，因为它由
     * {@link refreshCatalog} 重建目录时统一清空兜住。
     *
     * @param modelKey - 虚拟模型 id（含 `auto`），仅用于记忆化。
     * @param candidates - 该虚拟模型的候选表（`auto` 传全池候选）。
     */
    /**
     * 只读缓存里的窗口判决；未命中或已过期返回 `undefined`（不触发解析）。
     *
     * 供 `listModels` 带出 `contextWindow` 用（issue #36）：目录列表要快，
     * 不能为了窗口去逐候选打上游。
     */
    cachedContextWindowOf(modelKey) {
        const remembered = this.contextWindowCache.get(modelKey);
        if (remembered === undefined)
            return undefined;
        const now = this.options.now?.() ?? Date.now();
        const ttl = remembered.degraded
            ? this.options.contextWindowDegradedTtlMs ?? AGGREGATE_CONTEXT_WINDOW_DEGRADED_TTL_MS
            : this.options.catalogTtlMs ?? AGGREGATE_CATALOG_TTL_MS;
        if (now - remembered.at >= ttl) {
            this.contextWindowCache.delete(modelKey);
            return undefined;
        }
        return remembered.window;
    }
    async contextWindowFor(modelKey, candidates, signal) {
        this.syncOverridesRevision();
        const now = this.options.now?.() ?? Date.now();
        const remembered = this.contextWindowCache.get(modelKey);
        if (remembered !== undefined) {
            // ⚠️ 两种判决的有效期不同：完整判决跟目录 TTL 走（它由目录缓存的重建兜住），
            //    退化判决只活 30 秒 —— 否则上游恢复后仍要等满整个目录 TTL 才纠正。
            const ttl = remembered.degraded
                ? this.options.contextWindowDegradedTtlMs ?? AGGREGATE_CONTEXT_WINDOW_DEGRADED_TTL_MS
                : this.options.catalogTtlMs ?? AGGREGATE_CATALOG_TTL_MS;
            if (now - remembered.at < ttl)
                return remembered.window;
            // 到期即清（留着陈旧项只会让下一次命中再算一遍 TTL）。
            this.contextWindowCache.delete(modelKey);
        }
        // ⚠️⚠️ **必须先去重 + 封顶，再并发**（2026-10-20 独立审计实测的放大面）：
        //
        // 历史 `auto` 池的候选表是**全池去重**（实测 1–2 百条；那套 `autoCandidates()`
        // 在 2026-11-22 的链路化改造后已不在本目录产出），而派发路径
        //（`candidatesFor` 里的 `picked`）本来就封顶到 `maxAttemptsFor`（实测 14；
        // `auto` 池走 `pickDiversified`、链路走 `slice`，两者都不超过该值）。
        // 本方法原先**没有任何封顶** ⇒ 一次 `auto` 全池的窗口推导会同时发起全池
        // 条 `resolveModelInfo`；再叠加宿主 `buildModelCatalog` 对**每个模型**的并行
        // 调用 ⇒ 实测峰值在飞 **364**（14 渠道 × 13 模型）、只解析 `auto` 时 **182**。
        //
        // 同时候选表里**重复项**（同一个 `provider\0realId` 出现多次）会被**并发重复**
        // 解析 —— `capabilityCache` 是在 `await` **之后**才写的，挡不住同一拍的重复
        // 请求。实测「4 个虚拟模型并发」时 12 个候选各被解析 2 次（`peak=27`）。
        //
        // ⇒ 两条腿一起补：① `Map` 按 `provider\0realId` 去重（顺带天然合并在飞请求）；
        //   ② 与 `candidatesFor` **同一个封顶**（`maxAttemptsFor`）。
        //   ⚠️ `maxAttemptsFor` 本就等于「最长候选表长度」⇒ 对**具名**虚拟模型不会
        //   截断任何候选；只有 `auto` 的巨池会被封顶（那正是要防的）。
        // ⚠️⚠️ **两种候选形状都要认**（真实缺陷，用户报障 2026-11-29）。
        //
        // | 来源 | 字段名 |
        // |---|---|
        // | 派发候选序（`DispatchTarget`） | `realId` |
        // | **链路成员**（`combo.models`，落盘 `combos.json`） | **`model`** |
        //
        // 本方法的**唯一调用方**是 `prepareCall` 传进来的 `combo.models`，而它只有 `model`。
        // 原实现写死 `candidate.realId` ⇒ 恒为 `undefined` ⇒
        // `capabilityOf(provider, undefined)` 全部解析失败 ⇒ `narrowest` 恒为 `undefined`
        // ⇒ **永远**落到 `AGGREGATE_FALLBACK_CONTEXT_WINDOW`（200,000）。
        //
        // 后果：聚合链路的上下文窗口**从来没真正算过交集**，与链路头实际声明的
        // 1M（实测 qodercn/raccoon/xlh=1,000,000、loomy/modelscope=1,048,576）无关。
        // 用户改「模型参数」里的窗口也因此毫无效果（改的是一个根本没被读到的值）。
        const realIdOf = (candidate) => candidate.realId ?? candidate.model;
        const keyOf = (candidate) => `${candidate.provider}\u0000${realIdOf(candidate)}`;
        /**
         * ⚠️ **已关闭 / 冻结的渠道不参与交集**（与 `candidatesFor` 同一判据）。
         *
         * 关掉的渠道**永远不会收到请求**（`candidatesFor` 里已折成 `UNUSABLE` 剔除），
         * 但本方法的唯一调用方 `prepareCall` 传的是 `combo.models` —— **全部成员**，
         * 含已关闭的。若让它们参与取小，会出现「关着的尾巴把整条链路的窗口压到 128K」：
         * 用户明明已经把那家关掉，却仍然被一个用不到的上限卡住压缩阈值。
         *
         * ⚠️ 只在**取交集**这一处判：不要顺手也去改 `combo.models` 本身（它是用户的
         *    配置真源，关掉不等于删掉，重开时还要用得着）。
         */
        const closedOf = (provider) => {
            try { return this.options.accountPool?.providerClosedFor?.(provider) === true; }
            catch { return false; }
        };
        const unique = new Map();
        for (const candidate of candidates) {
            const id = realIdOf(candidate);
            // 缺 id 的候选直接跳过：解析它只会得到一次必然失败的上游调用。
            if (id === undefined || id === '')
                continue;
            if (closedOf(candidate.provider))
                continue;
            if (!unique.has(keyOf(candidate)))
                unique.set(keyOf(candidate), candidate);
        }
        const picked = [...unique.values()].slice(0, maxAttemptsFor(this.catalog));
        // ⚠️⚠️ **并发解析而不是串行**（用户报障 2026-10-20 实测）：
        //    串行时总耗时是「全部候选之和」，而候选可达 13+ 家；其中任何一家慢
        //    （实测 autoclaw 的目录端点在 DNS/TCP 层挂 21.6 秒）都会把整轮拖满。
        //    这里要的只是「各自的能力」，彼此无依赖 ⇒ 并发是安全的。
        //    ⚠️ `Promise.all` 而非 `allSettled`：中止（`AbortError`）必须原样逃逸，
        //    而 `capabilityOf` 已把「非中止的失败」折算成 `resolved: false`。
        const capabilities = await Promise.all(picked.map((candidate) => this.capabilityOf(candidate.provider, realIdOf(candidate), signal)));
        let narrowest;
        let allResolved = true;
        for (const capability of capabilities) {
            if (!capability.resolved)
                allResolved = false;
            const window = capability.contextWindow;
            // ⚠️ combo 取成员窗口的**最小值（交集）**，不是最大值：链路头可能是 1M 窗口，
            //    而 fallback 只有 128K —— 取最大会把超过 fallback 的输入打包后发给它，
            //    静默撞墙（零输出 / 截断）。只用**已声明**的窗口参与取小。
            if (window !== undefined && (narrowest === undefined || window < narrowest))
                narrowest = window;
        }
        const resolved = narrowest ?? AGGREGATE_FALLBACK_CONTEXT_WINDOW;
        // ⚠️ **退化判决也记忆化**，但标记 `degraded` 让它的 TTL 只有 30 秒
        //（见 {@link AGGREGATE_CONTEXT_WINDOW_DEGRADED_TTL_MS} 的实测数据：
        // 不记忆化会让每一轮请求都重试坏候选）。
        this.contextWindowCache.set(modelKey, { window: resolved, at: now, degraded: !allResolved });
        return resolved;
    }
    /**
     * 按候选序**逐个尝试**，成功即返回；全部失败则抛最后一个错误。
     *
     * ## 为什么必须自己实现失败切换
     *
     * DSH 层没有跨 provider 重试：`dsh-llm-retry` 的 `retryStateKey(provider, policyKey)`
     * 只重试**同一** provider/model。故跨渠道切换只能在这里做。
     *
     * ## 为什么 `catch` 要包在**迭代过程**外层
     *
     * 生产路径只走 `prepareCall` 返回的 `call.stream`，而真实错误发生在**迭代
     * 过程中**（dsh-llm 的 `iterator.next()`），不是 `prepareCall` 自己抛的
     * ⇒ `try` 必须包住 `for await`。
     *
     * ## ⚠️⚠️ 只在「一个 chunk 都还没产出」时才能切换（本实现的关键约束）
     *
     * 已 `yield` 出去的内容**收不回来**。若某个候选先吐了「答案是……」然后中途失败，
     * 我们再切到下一个候选，用户看到的是：
     *
     * ```
     * 答案是……答案是 42。
     *      ↑ A 的半截        ↑ B 的完整答案
     * ```
     *
     * 这是**两段拼接的畸形回答**，比「半截 + 报错」严重得多 —— 前者看起来像一句
     * 正常但奇怪的话，用户会当成模型的问题；后者至少明确告诉用户失败了。
     * 本仓库对「静默降级」有明确红线（反复修过的那类缺陷），而拼接畸形内容更甚。
     *
     * ⇒ 规则：**该候选只要产出过「可见内容」，其后任何失败都直接向上抛**，不再尝试下一个。
     * 「切换」只发生在「尚未产出任何可见内容」的失败上（连接失败、认证失败、上游立刻
     * 返回错误 —— 这些恰好是跨渠道切换真正有价值的情形）。
     *
     * ## ⚠️ 为什么判据是「可见内容」而不是「任何 chunk」（Task 6 复审 M23）
     *
     * 初版用「产出过任何 chunk」作判据，于是候选**只吐了 `block-start` / `usage`
     * 这类元数据帧**就失败时，也会放弃切换 —— 那是**过度保守**，白白丢掉一次
     * 本可成功的切换机会。
     *
     * 而只产出元数据帧时切换是**安全**的（实测 `BlockAssembler` 的语义）：
     * - `block-start` 是**幂等**的（`if (!this.partials.has(chunk.index))`）——
     *   下一个候选重发同 index 的 `block-start` 不会产生重复块；
     * - `usage` 是**覆盖**语义（`this._usage = chunk.usage`）—— 后到的会顶掉前一个；
     * - 两者都**不含用户可见的正文**。
     *
     * ⇒ 判据：只有 `text` / `reasoning` / `image` / `tool-call` / `tool-result`
     * 以及 `*-delta` / `block-end` 算「可见内容」；`block-start` 与 `usage` 不算。
     * ⚠️ 未知类型一律**算可见内容**（保守方向：宁可少切换，不可拼接畸形回答）。
     *
     * ## 档位必须逐候选翻译
     *
     * 请求里的 `reasoningEffort` 来自**上一次对话**，可能带着别的模型族的档位名
     * （如给只声明 `enabled` 的模型发 `xhigh`）。原样转发会被 DSH 按 id 严格校验
     * 拦下 `UNSUPPORTED_REASONING_EFFORT`。故复用仓库既有的
     * {@link translateReasoningEffort}：不可表达时**不下发该字段**而非抛错。
     */
    dispatch(targets, options, 
    /**
     * 本次请求的虚拟模型 id（`auto` 或规范键）—— 用于给「上次实际选中的渠道」
     * 记录**归属**（P3：徽标按虚拟模型分别记忆，规格 §6.3 的 P3「每虚拟模型一条」）。
     */
    modelKey) {
        const self = this;
        // ⚠️ 下面是**普通** `async function*`，不是箭头函数 ⇒ 它里面的 `this` **不是适配器**。
        //    2026-11-26 真实故障：函数体里有三处写成 `this.options` / `this.failureMemory`，
        //    实际是 `undefined.options` ⇒ 聚合渠道每次请求都报
        //    `Cannot read properties of undefined (reading 'options')`（七条候选一个都没发出去）。
        //    而且第一处在 `try` 之前 ⇒ 候选循环的 catch 根本抓不到它。
        //    本函数体内一律用 `self`。
        return (async function* () {
            let lastError;
            /* ⚠️ 跨候选携带的「草稿」（上一候选已吐出、但没写完的正文）。
               只在**续写改道**时被赋值；为空时各候选行为与改前逐字节一致。 */
            let carryOver = null;  // { text: string, reasoning: string } | null
            // 失败记忆的写入用同一时刻（now 注入，与全文件其余 `options.now` 口径一致）。
            const now = self.options.now?.() ?? Date.now();
            /* 目标级冷却在**派发入口**再剔一次（首字超时 / 零输出两张表）。
               为什么这里也要剔：生产路径由 `prepareCall` → `candidatesFor` 已滤过一轮，
               但 `dispatch` 是**公开入口**（测试与 `auto` 路径会直接传 targets），
               只靠上游过滤会让「冷却」在这条入口上静默失效 —— 两处用**同一个**
               `isTargetCoolingDown` 判据，不是两套实现。
               ⚠️ 全被冷却时**保留原序**：删空等于把「刚慢过」翻成「没有任何候选」，
               `prepareCall` 已为那种局面准备了专门的文案，这里不该抢先制造它。 */
            if (targets.length > 0) {
                const cooling = targets.filter((t) => isTargetCoolingDown(self.firstTokenCooldowns, t.provider, t.realId, Date.now())
                    || isTargetCoolingDown(self.zeroOutputCooldowns, t.provider, t.realId, Date.now())
                    /* ⚠️ **`failureMemory` 也必须在这里查**（真实缺口，2026-12-01 实测）：
                       限流 / 额度 / 鉴权这类「渠道+模型」级冷却记在 `failureMemory`
                       （键 = `provider\u0000realId`），而本入口原先只查上面两张目标冷却表
                       ⇒ 直接调 `dispatch` 的路径会把「刚刚报过限流」的候选**每轮重撞一遍**。
                       实测：`loomy/deepseek-v4-flash-1017` 记了 15 分钟冷却，第 2 轮仍然
                       第一个撞它。
                       ⚠️ 键是**渠道 + 模型**，不是渠道 —— 讯飞按模型限额，同渠道的另一个
                       模型必须照常参与（这一点已有用例锁住，不能被本次改动破坏）。 */
                    || isCoolingDown(self.failureMemory, t.provider, t.realId, Date.now()));
                if (cooling.length > 0 && cooling.length < targets.length) {
                    const skipped = cooling.map((t) => `${t.provider}（${t.realId}）`).join('、');
                    self.ctx.logger?.warn?.(`[aggregate] 跳过 ${cooling.length} 个冷却中的候选：${skipped}`);
                    targets = targets.filter((t) => !cooling.includes(t));
                }
            }
            /**
             * 已透出的 `block-start` 块（`index → blockType`），**跨候选累积**。
             *
             * ⚠️ 为什么需要它（真实缺陷，对抗审计用真实 `BlockAssembler` 实测证伪）：
             * `BlockAssembler` 对 `block-start` 的判据是**按 `index` 幂等且不更新
             * `blockType`** ⇒ 候选 A 开了 `tool-call` 块后失败、候选 B 重开同 index 的
             * `text` 块时，B 的正文会被灌进 A 的 tool-call 块 ⇒ 下游只看到**空 tool-call**、
             * 用户答案丢失（`finish=stop`，无报错）。
             *
             * ⚠️ 实测三种组合（真实 `BlockAssembler`）：
             *   text→text ✅ 安全 ｜ usage→text ✅ 安全 ｜ tool-call→text ❌ 丢答案
             * ⇒ 记录类型，切换前判定（`text` 是安全类型，因为它最可能就是下一个候选要开的）。
             */
            const openedBlocks = new Map();
            /* ⚠️⚠️ **round-robin 轮转**（2026-11-30 巡查修正：`strategy` / `stickyLimit`
               此前只存进 combo 配置与指纹，`dispatch` 从未读取 ⇒ 用户设置的轮转策略实际不生效）。

               实现：
               1. 从 `this.catalog` 里取该虚拟模型的 combo 配置（`modelKey` 即 combo.id）；
               2. 若 `strategy === 'round-robin'`，按 `rotationState` 把当前应尝试的候选
                  排到候选序**第一位**（其余保持原序）；
                  - `stickyLimit` 控制「粘住次数」：同一候选连续成功 `stickyLimit` 次后才轮转；
               3. 成功提交后更新 `rotationState`。

               ⚠️ `fallback` 策略不读不写 `rotationState`，行为与改前逐字节一致。 */
            let comboConfig = undefined;
            if (modelKey !== undefined) {
                /* ⚠️ **必须用 `self.catalog`**：本函数体是**普通** `async function*`，
                   `this` **不是适配器**（2026-11-26 真实故障：函数体里写成 `this.options`
                   ⇒ `undefined.options`，七条候选一个都没发出去）。 */
                comboConfig = self.catalog?.find((entry) => entry.id === modelKey);
            }
            /* ⚠️ round-robin：把「上次成功的候选」或「下一个候选」排到第一位。
               用 provider+realId 定位（候选序可能因上次轮转而重排，索引会错位）。 */
            if (comboConfig && comboConfig.strategy === 'round-robin' && targets.length > 0) {
                const sticky = Math.max(1, Math.trunc(Number(comboConfig.stickyLimit)) || 1);
                const state = self.rotationState.get(modelKey);
                let pos = 0;
                if (state !== undefined) {
                    // 找上次成功候选在当前 targets 中的位置
                    pos = targets.findIndex((t) => t.provider === state.provider && t.realId === state.realId);
                    if (pos < 0) pos = 0;
                    // 粘住次数够了 ⇒ 轮转到下一个
                    if (state.stick >= sticky && targets.length > 1) {
                        pos = (pos + 1) % targets.length;
                    }
                }
                if (pos > 0) {
                    targets = [targets[pos], ...targets.slice(0, pos), ...targets.slice(pos + 1)];
                }
            }
            /* ⚠️⚠️ **锁定座位**（用户 2026-12-02 要求）：「做任务时别老是换模型」。
               某个候选上一轮**正常完成**后，在 `lockRounds` 轮内直接提到候选序第一位，
               不再随临期排序漂移。

               ⚠️ **必须在 `dispatch` 里重排，不能放在 `candidatesFor`**（真实缺陷，
                  2026-12-01 实测）：`candidatesFor` 的结果被 `choiceCache` 缓存 60 秒，
                  而锁定状态每一轮都在变 ⇒ 在那一层重排会「锁变了但候选序没重算」，
                  实测表现为「第 5 轮 a 失败、锁已转向 b，第 6 轮仍然先试 a」。
                  放这里与 round-robin 同层，每次都按**最新**的锁重排。

               ⚠️ `round-robin` 不参与：那是有意的轮转策略，用户明确说「按顺序来的不变」。
               ⚠️ 锁定者必须**仍在 targets 里**：它若因冷却/关闭/无账号被剔掉，
                  锁定自动失效（不能因为锁着就用一个坏掉的渠道）。 */
            if (comboConfig && comboConfig.strategy !== 'round-robin' && targets.length > 1) {
                const lock = self.candidateLocks.get(modelKey);
                if (lock !== undefined) {
                    const pos = targets.findIndex((t) => t.provider === lock.provider && t.realId === lock.realId);
                    if (pos > 0) {
                        targets = [targets[pos], ...targets.slice(0, pos), ...targets.slice(pos + 1)];
                    }
                    else if (pos < 0) {
                        self.candidateLocks.delete(modelKey);
                    }
                }
            }
            /* ★★ **临时故障软降级**（用户 2026-12-03 要求）：
               > 「不重排到首位也不要给它写死…过个五六分钟它又恢复了呢，
               >   不要一次不响应就彻底禁了，正常把它往后排就行。」
               
               ## 为什么必须有（真实故障，13:46 那次）
               
               toter / raccoon / 两个 loomy 接连失败后，宿主按 `SERVER` 重试 5 次；
               而**临时故障不进任何冷却表**（`failureKindOf('SERVER') === null`）
               ⇒ 每次重试都从同一张候选序的同一个首位开始 ⇒ 5 次全撞同一个回 503 的
               loomy，用户看到「5 轮白等、整轮失败」。
               
               ## 语义（**只排序，不剔除**）
               
               - **不写任何冷却表** ⇒ 候选**仍在** `targets` 里，随时可被选中
               - 只把窗口内（{@link TRANSIENT_DEMOTION_TTL_MS}）撞过临时故障的成员
                 **稳定地挪到队尾**，其余保持原序（`Array.prototype.sort` 是稳定的）
               - 窗口一过自动回到原来的临期序 ⇒ 「过五六分钟它又好了」
               
               ⚠️ **`round-robin` 策略下不参与**：那是用户显式指定的轮转顺序，
                  擅自重排会让「按顺序来的不变」失效（与本函数上面那条锁座注释同口径）。
               ⚠️ **全都被降级时保持原序**：那说明上游整体抖动，此时重排毫无意义，
                  反而让「谁先上」变得不可预测（与上面 `cooling` 全中时的取舍同一取向）。 */
            if (comboConfig && comboConfig.strategy !== 'round-robin' && targets.length > 1 && self.transientDemotions.size > 0) {
                // ⚠️ 用注入时钟（`options.now`），与全文件其余时间判据同一口径：
                //    写死 `Date.now()` 会让单测无法推进时间，也会与 `now`（本函数开头取的
                //    那个）在同一轮里出现两个不一致的「现在」。
                const demoteNow = self.options.now?.() ?? Date.now();
                const demoted = [];
                const fresh = [];
                for (const candidate of targets) {
                    const until = self.transientDemotions.get(`${candidate.provider}\u0000${candidate.realId}`);
                    if (typeof until === 'number' && until > demoteNow)
                        demoted.push(candidate);
                    else {
                        // ⚠️ 顺手清理过期条目：本表只在 dispatch 读，没有后台清扫器。
                        if (until !== undefined)
                            self.transientDemotions.delete(`${candidate.provider}\u0000${candidate.realId}`);
                        fresh.push(candidate);
                    }
                }
                // 只有**部分**被降级时才重排（全都降级 = 整体抖动，保持原序）。
                if (demoted.length > 0 && fresh.length > 0) {
                    targets = [...fresh, ...demoted];
                    self.ctx.logger?.warn?.(`[aggregate] ${demoted.length} 个候选近期有临时故障，`
                        + `本轮排到队尾（${Math.round(TRANSIENT_DEMOTION_TTL_MS / 60_000)} 分钟内自愈，不剔除）：`
                        + demoted.map((t) => `${t.provider}（${t.realId}）`).join('、'));
                }
            }
            /* 本轮**实际派发顺序**快照（用户 2026-12-13 要求：诊断面板里看得到「正在排序」）。
               ⚠️⚠️ **必须记在这里，不能记在 `candidatesFor`**：轮转、锁座、临时降级
                  都在本函数里重排，那一层的顺序不是最终派发序 —— 记错了面板就会
                  「显示的排序和真正用的不一致」，正是用户最想避免的。
               ⚠️ 只记 provider + 模型 id，不记凭据/账号。 */
            if (typeof modelKey === 'string' && modelKey !== '') {
                self.lastOrder.set(modelKey, {
                    at: self.options.now?.() ?? Date.now(),
                    rows: targets.map((t) => ({ provider: t.provider, model: t.realId })),
                });
            }
            /* 派发起点：从「准备完成」到「真的开始打渠道」之间的空白期，靠这一条对上账。
               （2026-12-05 那次十分钟静默就是这个区间里什么都没有 ⇒ 无法判断卡在哪。）
               ⚠️ 只记 id 与顺序，不记凭据/账号。 */
            self.ctx.logger?.info?.(`[aggregate] 开始派发 ${modelKey}：共 ${targets.length} 个候选 → `
                + targets.map((t) => `${t.provider}（${t.realId}）`).join(' → '));
            /* 本轮时间线（用户 2026-12-06 要求）：面板要看「先试谁、等多久、换给谁」。 */
            const traceRound = self.dispatchTracer.beginRound(modelKey);
            for (let index = 0; index < targets.length; index += 1) {
                const target = targets[index];
                self.ctx.logger?.info?.(`[aggregate] 候选 ${index + 1}/${targets.length}：${target.provider}（${target.realId}）`);
                const traceAttempt = traceRound.beginAttempt(target, index, targets.length);
                /* 本候选的请求选项：有草稿 ⇒ 换成「续写模式」的 messages。
                   ⚠️ 不改 `options` 本身（它在闭包外，被所有候选共用，改了会污染后续候选）。 */
                const candidateOptions = carryOver === null ? options : withDraftContinuation(options, carryOver);
                // 该候选是否已经产出过内容（决定失败时能否安全切换，见上方长注释）。
                let emitted = false;
                let pendingUsage;
                const pendingBlockStarts = [];
                // 在 try 外声明，catch 也要能判断这次失败是不是首字超时。
                let timedOut = false;
                /**
                 * 本候选的**每账号**首字预算（毫秒）。
                 *
                 * ⚠️ **必须在 `try` 外声明**：`catch` 里的日志要读它（外层安全网那条 warn
                 * 会打印「每账号 N 秒 × 账号上界 + slack」）。实测踩过 —— 写在 `try` 内时
                 * `catch` 引用它直接 `ReferenceError`，把「换下一候选」翻成「整轮崩」。
                 * 与 `timedOut` 同一条纪律。
                 */
                let perAccountBudgetMs = Number(comboConfig?.firstTokenTimeoutMs ?? 20_000);
                /**
                 * **渠道级**首字上限相关的三个量，必须声明在 `try` **之外**。
                 *
                 * ⚠️⚠️ 真实回归（2026-12-06 本轮实测）：初版把它们写在 `try` 内，
                 * 而下面的 `catch` 要在日志里读 `useChannelBudget` / `channelBudgetMs`
                 * ⇒ 一旦真的超时就走 `catch` ⇒ `ReferenceError` ⇒ 把「换下一候选」
                 * 翻成「整轮崩」。这与本文件上方 `perAccountBudgetMs` 那条注释
                 * 记录的是**同一个坑**（"写在 try 内时 catch 引用它直接 ReferenceError"），
                 * 我又踩了一次。新增 catch 要读的变量一律在这里声明。
                 */
                let channelBudgetMs = Number(comboConfig?.channelTimeoutMs ?? 0);
                let useChannelBudget = false;
                let outerTimeoutMs = 0;
                /**
                 * 「本轮是否**零输出**」的探测器（判据唯一权威在 `zero-output-guard.js`）。
                 *
                 * ⚠️⚠️ 为什么必须有（用户 2026-11-30 报障，真实形态）：
                 * 推理型模型（DeepSeek 4.1 Flash 等）的思考 token 与正文**共用**
                 * `max_tokens`。预算不够时上游回 `finish_reason=length` + **正文零字**，
                 * 适配器把它映射成 `max-tokens` 终止帧。改前本适配器对这个帧：
                 *   - 不抛错（所以 `catch` 里的失败切换**永不触发**）；
                 *   - `isVisibleContent(finish) === true` ⇒ 置 `emitted` 并 `yield` 出去；
                 *   - 生成器随即 `return` ⇒ **顺位候选一次都没试**。
                 * ⇒ 用户看到的是一条**空回复**，而链路上其余成员全都活着。
                 *
                 * 与 `auto-adapter.js` 的 `probe` 逐字同一判据（`isZeroOutputWallHit`）：
                 * `max-tokens` **且**零可见输出 **且**无 error 帧 **且**无 aborted 帧。
                 * ⚠️ 只认这个组合：`max-tokens` + **有**输出是「答到半截」，换目标会丢正文，
                 *    仍按原样透传（这条口径在 `zero-output-guard.js` 里有实测对照表）。
                 */
                let zeroProbe = emptyZeroOutputProbe();
                /* 本候选已吐出的正文与思考（续写改道时作为「草稿」交给下一候选）。
                   ⚠️ 思考块（`reasoning-delta`）是 DSH 流式协议里的一等公民，
                   与正文、工具调用并列。用户 2026-12-01 明确要求「顺着上一个模型的
                   思考继续往下」⇒ 必须把它也收进草稿，不能只留正文。 */
                let producedText = '';
                let producedReasoning = '';
                /**
                 * 本候选是否产出过**工具调用**分片。
                 *
                 * 用途：判断「空回答」时不能误伤「只调工具、不写正文」的正常步 ——
                 * 那种步的 `producedText` 也是空串，但它是**正常完成**，换候选会把
                 * 工具调用丢掉（与续写改道对 tool-call 的取舍同一条理由）。
                 */
                let producedToolCall = false;
                /**
                 * 从 **`block-end`** 帧里取到的正文 / 思考（不是从 delta 累积的）。
                 *
                 * ⚠️⚠️ 为什么必须单独收（真实缺陷，2026-12-01 实测抓出）：
                 * `block-end` 是**权威覆盖帧**，里面带着整块内容 —— 上游完全可能只发
                 * `block-start + block-end(整段正文) + finish`，**一个 delta 都不发**。
                 * 只按 `producedText`（delta 累积）判「空回答」会把这种**正常回答**
                 * 误判成空，用户的答案被换走。
                 * ⇒ 空回答判据要求 delta 与 block 两侧**都**为空。
                 */
                let producedBlockText = '';
                let producedBlockReasoning = '';
                /**
                 * 本候选「已产出可见内容 ⇒ 待定记录」的渠道（`undefined` = 没产出过内容）。
                 *
                 * ⚠️⚠️ **改成「出字即提交」，失败再回滚**（用户 2026-12-07 报障）。
                 *
                 * ## 原实现（只在整轮正常结束才写）为什么会出错
                 *
                 * 规格 §6.3 P3 写的是「只在成功时写 —— 写失败候选会让徽标指向一个刚刚失败、
                 * 甚至已无额度的渠道」。旧实现据此改成「等 `for await` 正常结束再提交」。
                 * 问题是**一轮回答可能持续几分钟**（长文、思考链）⇒ 整个生成期间
                 * `activeProvider()` 恒为 `null` ⇒ 徽标一直停在「聚合 · 待发」。
                 * 用户原话：「实际上模型已经开始出字了，它还一直那样显示，
                 * 大概要过个一两分钟它才恢复」「之前那个胶囊还好，基本上 10 秒内就可以显示」。
                 *
                 * ⇒ 现在：**首个可见 chunk 就写进 Map**（延迟 ≈ 首字时间），
                 *   并把**写入前的旧值**记下来；若这次候选最终失败，`catch` 里回滚。
                 *   净效果与「只在成功时写」一致（失败的渠道不会留在徽标上），
                 *   但**反馈是即时的**。
                 */
                let pendingProvider;
                /** 首次提交前的旧值（回滚用）；`undefined` = 没提交过。 */
                let activeBeforeCommit;
                let committedProvider;
                try {
                    // ⚠️ 派发必须带上「聚合调用」标记（见 `aggregate-dispatch-context.ts`）：
                    //    渠道据此把「暂时排队」改判为「本候选失败」，让这里能切到下一个候选，
                    //    而不是被 qoder 的排队等待锁死（2026-11-14 生产故障）。
                    //
                    // ⚠️⚠️ **但只在「还有下一个候选」时才挂标记**（真实回归，对抗审计 + 独立
                    //    复现双双实测）：挂上标记后渠道把排队判成本候选失败，而失败后的切换
                    //    条件是 `index + 1 < targets.length` —— 本候选是**最后一个**时无处可切，
                    //    于是**本可恢复的排队被翻成硬失败**。
                    //
                    //    实测（`tests/unit/aggregate-qoder-single-candidate.spec.ts`）：单候选
                    //    虚拟模型 + 上游排队两次后第 3 次恢复 ⇒ 不挂标记时拿到 `ok`（等了 2 次），
                    //    挂标记时立刻 `code=QUEUE` 失败。单候选是**常态**而非边缘情况 ——
                    //    `buildVirtualModels()`（`src/aggregate-catalog.ts`）不按 `candidates >= 2`
                    //    过滤，任何渠道**独有**的模型（如 qoder 的 `ultimate`、`performance`）
                    //    在聚合里都只有一个候选。
                    //
                    //    最后一个候选没有退路，「等」总比「死」好；用户显式设
                    //    `DSH_QODER_QUEUE_WAIT_MODE=fast` 时仍会立即失败 —— 那是用户的选择，
                    //    由 `resolveQueueWaitMode()` 负责，与本标记无关。
                    const hasNextCandidate = index + 1 < targets.length;
                    // 每条链路可单独设置「首字超时」；默认 20 秒，0 = 关闭。
                    //
                    // ⚠️⚠️ **这是「每账号」预算，不是「整渠道」预算**（用户 2026-12-03 报障）。
                    //
                    // 改前：本值直接当整条渠道流的一个窗口 ⇒ 第一个账号 20 秒没出字就
                    // abort 整条流，同渠道第二个健康账号**一次都没被尝试**，还要记一条
                    // 渠道级冷却（3 分钟）。实测（qodercn 两个账号）：今日 a4ba5c0f 用了
                    // 35 次、0cbe1415 只用了 1 次 —— 第二个号基本没机会。
                    //
                    // 改后：本值经 `bindAggregateDispatch` 下推给适配器，适配器**按账号**
                    // 各享它（`aggregateFirstTokenBudgetMs()`）；外层计时器退化成安全网
                    // （见 `FIRST_TOKEN_OUTER_SLACK_MS`）。
                    //
                    // ⚠️ 渠道级冷却也随之下移：只有适配器说「所有账号都不行」时，
                    // `saysAllAccountsUnavailable` 才会让 dispatch 记渠道级。
                    // ⚠️ `perAccountBudgetMs` 已在上面 `try` 外声明（catch 也要读它）。
                    const timeoutEnabled = perAccountBudgetMs > 0;
                    /**
                     * **渠道级**首字超时（用户 2026-12-06 要求，默认 60 秒）。
                     *
                     * 改前这里是写死的算法 `账号级 × MAX_ACCOUNTS_ASSUMED(12) + 5 秒`
                     * = 20 × 12 + 5 = **245 秒（4 分钟）**。而 12 是假设上界，实际每渠道
                     * 只有 1–5 个账号 ⇒ 用户实测「卡 2/4/10 分钟、全程零输出」。
                     *
                     * 现在：链路配置的 `channelTimeoutMs` **直接接管**这个外层窗口 ——
                     * 无论适配器认不认账号级预算（21 个不认，各自写死 120 秒），
                     * 到渠道级上限就切下一条候选。
                     *
                     * ⚠️ `channelTimeoutMs === 0` = 用户显式关闭渠道级 ⇒ 回退旧的兜底算法
                     *    （保留给「单候选、值得久等」的场景，行为与改前逐字一致）。
                     * ⚠️ 只在账号级开启时才生效（`timeoutEnabled`）：账号级配了 0 表示
                     *    用户要关掉整层首字超时，此时渠道级不该擅自开始计时。
                     */
                    channelBudgetMs = Number(comboConfig?.channelTimeoutMs ?? 0);
                    useChannelBudget = timeoutEnabled
                        && Number.isFinite(channelBudgetMs) && channelBudgetMs > 0;
                    const legacyOuterMs = perAccountBudgetMs * MAX_ACCOUNTS_ASSUMED + FIRST_TOKEN_OUTER_SLACK_MS;
                    outerTimeoutMs = !timeoutEnabled
                        ? 0
                        : (useChannelBudget ? channelBudgetMs : legacyOuterMs);
                    const timeoutController = new AbortController();
                    let firstTokenSeen = false;
                    let firstTokenTimer;
                    let rejectTimeout;
                    const timeoutPromise = timeoutEnabled ? new Promise((_, reject) => { rejectTimeout = reject; }) : null;
                    // 调用方取消必须能打断「不响应 AbortSignal 的上游」的 pending next()。
                    let removeParentAbort;
                    const parentAbortPromise = candidateOptions.signal
                        ? new Promise((_, reject) => {
                            const onAbort = () => reject(candidateOptions.signal.reason ?? abortError());
                            candidateOptions.signal.addEventListener('abort', onAbort, { once: true });
                            removeParentAbort = () => candidateOptions.signal.removeEventListener('abort', onAbort);
                            if (candidateOptions.signal.aborted) onAbort();
                        }) : null;
                    /* ⚠️ 文案必须说清是**哪一层**超的，并给出真正能改的那个数：
                       用户 2026-12-06 之前只看到「245 秒未出首字」却不知道能调什么。 */
                    const timeoutError = () => new LlmError(
                        `aggregate: ${target.provider}（${target.realId}）${Math.round(outerTimeoutMs / 1000)} 秒未出首字`
                            + (useChannelBudget
                                ? `（渠道级上限 ${Math.round(channelBudgetMs / 1000)} 秒，账号级 ${Math.round(perAccountBudgetMs / 1000)} 秒）`
                                : `（账号级 ${Math.round(perAccountBudgetMs / 1000)} 秒 × ${MAX_ACCOUNTS_ASSUMED} + ${Math.round(FIRST_TOKEN_OUTER_SLACK_MS / 1000)} 秒兜底）`)
                            + '，切换下一候选。要调：链路 → 高级模式 → 渠道级 / 账号级首字超时',
                        'TIMEOUT');
                    // 超时信号只影响本候选；调用方的取消信号仍然优先。
                    const streamOptions = timeoutEnabled && candidateOptions.signal
                        ? { ...candidateOptions, signal: AbortSignal.any([candidateOptions.signal, timeoutController.signal]) }
                        : timeoutEnabled ? { ...candidateOptions, signal: timeoutController.signal } : candidateOptions;
                    /* ⚠️ 第三个参数：链路配的「上游排队最长等待」（用户 2026-12-05 要求）。
                       与「每账号首字预算」同一条 AsyncLocalStorage 通道下推 —— 排队等待
                       发生在渠道适配器内部，而配置在链路上，宿主又不保证透传私有字段。
                       ⚠️ 只在**有下一个候选**时下推（与本候选的 `hasNextCandidate` 同条件）：
                          没有退路时排队等待不该被链路的短超时掐断（最后一个候选仍值得等）。 */
                    const queueWaitMs = Number(comboConfig?.queueWaitTimeoutMs);
                    setAccountPolicyForRoute(modelKey, { accountLockRounds: comboConfig?.accountLockRounds ?? 3, accountRankCacheMs: comboConfig?.accountRankCacheMs ?? 600_000 });
                    const stream = hasNextCandidate
                        ? bindAggregateDispatch(() => self.streamThrough(target, streamOptions), timeoutEnabled ? perAccountBudgetMs : undefined, Number.isFinite(queueWaitMs) && queueWaitMs > 0 ? queueWaitMs : undefined, modelKey)
                        : self.streamThrough(target, streamOptions);
                    const iterator = stream[Symbol.asyncIterator]();
                    if (timeoutEnabled) {
                        firstTokenTimer = setTimeout(() => {
                            timedOut = true;
                            rejectTimeout?.(timeoutError());
                            timeoutController.abort(timeoutError());
                        }, outerTimeoutMs);
                    }
                    try {
                    while (true) {
                        // 必须 race：部分上游不检查 AbortSignal，光 abort 会让 next() 永远挂住。
                        const races = [iterator.next()];
                        if (timeoutEnabled) races.push(timeoutPromise);
                        if (parentAbortPromise) races.push(parentAbortPromise);
                        const step = await Promise.race(races);
                        if (timedOut) throw timeoutError();
                        if (step.done) break;
                        const chunk = step.value;
                        // 只有真实内容才算「出首字」；usage / block-start / finish 都不算。
                        if (!firstTokenSeen && isFirstTokenChunk(chunk)) {
                            firstTokenSeen = true;
                            clearTimeout(firstTokenTimer);
                        }
                        // 首字前的 block-start 先缓冲：若超时换渠道，绝不能把旧块的类型
                        // 发给下游（BlockAssembler 按 index 幂等，会吞掉新候选的同名块）。
                        if (!firstTokenSeen && chunk.type === 'block-start') {
                            pendingBlockStarts.push(chunk);
                            continue;
                        }
                        if (!firstTokenSeen && chunk.type === 'finish') {
                            for (const start of pendingBlockStarts.splice(0)) {
                                openedBlocks.set(start.index, start.blockType);
                                yield start;
                            }
                        }
                        if (firstTokenSeen && pendingBlockStarts.length) {
                            for (const start of pendingBlockStarts.splice(0)) {
                                openedBlocks.set(start.index, start.blockType);
                                yield start;
                            }
                        }
                        // ⚠️⚠️ **必须在置 `emitted` 之前**判这个失败帧（顺序是语义性的）。
                        //
                        // 为什么需要这一段：`streamThrough` 走的是**嵌套公共入口**
                        // `ctx.llm.stream(...)`，而它把适配器失败**归一化成终止 chunk 而不是抛出**
                        //（`dsh-llm/lib/index.js`：`catch (error) { yield adapterFailureChunk(...);
                        // return }`，两处；宿主版 JSDoc 原文「Adapter selection, dispatch, and
                        // iteration failures become terminal `error` or `aborted` finish chunks」）。
                        //
                        // 故**只靠 `catch` 永远等不到上游失败** —— 拿到的是一个普通的
                        // `{ type: 'finish', reason: { kind: 'error' } }`。若照常置 `emitted`
                        // 并 yield，内层生成器正常结束、`return` ⇒ **第二个候选永不尝试**，
                        // 整个「失败切换」在生产路径上完全失效（真实缺陷，Task 6 复审实测）。
                        //
                        // ⚠️ 该帧**不 yield**：它讲的是「这个候选失败了」，而我们要换候选重试；
                        // 把它透出去会让消费者以为整轮已经结束。
                        if (chunk.type === 'finish' && chunk.reason.kind === 'error') {
                            // ⚠️⚠️ **必须保真上游的 `code`，不能拍平成 `'SERVER'`**（真实缺陷，
                            // 全分支终审 C1 实测）。
                            //
                            // 为什么：`'SERVER'` **在** DSH 的 `DEFAULT_RETRYABLE_CODES`
                            // （`[EMPTY_RESPONSE, RATE_LIMIT, SERVER, TIMEOUT, TRANSPORT]`，
                            // `dsh-llm/lib/index.js:251`）里，而 `QUOTA_EXCEEDED` / `AUTH` /
                            // `MISSING_CREDENTIAL` **不在**。拍平后：
                            // - 「今日额度已用尽」这类**确定性**错误会被当可重试 ⇒
                            //   `dsh-llm-retry` 按 code 判定（`retryStateKey`），每次重试都会
                            //   **重跑整个候选循环** ⇒ 最坏 5 × N 次上游调用 + 退避（≈15.5s）。
                            //   这正是 AGENTS.md 第 9 条记录的用户报障形态（qoder `110` 被归
                            //   `SERVER` 后「白重试 5 次」）。
                            // - 它还会**绕过 `dead-model-store` 的豁免**：`IGNORED_CODES` 豁免
                            //   `AUTH` / `QUOTA_EXCEEDED` / `RATE_LIMIT` / `MISSING_CREDENTIAL` /
                            //   `PERMISSION_DENIED`，但**不豁免 `SERVER`** ⇒ 上游的认证/额度错误
                            //   会被 `isModelGoneError` 的文案判据命中，把**整个虚拟模型**记成
                            //   30 天失效（终审 C2）。
                            // - 也违反 spec §4.3 的成文要求：「复用各适配器抛出的既有
                            //   `LlmError.code`（`QUOTA_EXCEEDED` / `RATE_LIMIT` / `AUTH` …）；
                            //   不自行解析上游 body」—— 初版既没复用也没解析，而是**丢弃**。
                            //
                            // ⚠️ 兜底：上游可能不给 `code`（或给空串）—— 那时才退回 `'SERVER'`
                            //（它至少是「可重试」的合理默认；给出空 code 会让 DSH 无法归类）。
                            const upstreamCode = chunk.reason.failure.code;
                            // ⚠️ **必须把 failure 的其余事实一并带上**（真实缺陷，对抗审计实测证伪）：
                            //    旧实现只传 `message` + `code` ⇒ **丢弃** `status` /
                            //    `providerRetryAfterMs` / `requestId`。而 `LlmError` 的第三参
                            //    明确接受并校验这三者（`dsh-llm/lib/index.js:1026-1048`）。
                            //
                            //    ⚠️ 其中 `providerRetryAfterMs` 是**服务端指定延迟**的机器通道 ——
                            //    丢了它，退避只能靠固定策略（AGENTS.md 第 8 条记录的 qoder 排队
                            //    问题同源：服务端要等 30 秒，而固定退避最多 8 秒 ⇒ 永远等不到）。
                            //    ⚠️ `status` / `requestId` 则是排障时定位上游故障的关键线索。
                            //
                            //    ⚠️⚠️ **不要在这里重写 `LlmError` 的校验**（真实缺陷，独立审计实测证伪：
                            //    我自己上一版正是这么写的，结果在**边界值**上反而**丢弃**了原始失败）。
                            //
                            //    上一版写「`status` 是整数且 ≥100、`providerRetryAfterMs` 有限、
                            //    `requestId` 非空」，而 `LlmError` 的真实校验（`dsh-llm/lib/index.js:1037-1039`）
                            //    更严：`status` **还要 ≤599**、`providerRetryAfterMs` **还要 >0**。
                            //    ⇒ `status=700` / `providerRetryAfterMs=0` 时 `LlmError` **抛校验错**
                            //      ⇒ 原始的上游 `message` / `code` **全丢** —— 一个「保真」修复
                            //      在边界上**丢弃**了失败。这正是本仓库首条红线的形态
                            //      （「同一语义两套判据，必有一处是错的」）。
                            //
                            //    ⇒ 修法：**判据只留一份**（在 `LlmError` 里）。先试带全部事实，
                            //      若它拒绝（抛校验错）就**退回最小集合**（message + code）——
                            //      我方永不与它分叉，且**任何**边界值都不会丢掉原始失败。
                            const failure = chunk.reason.failure;
                            const message = `aggregate: ${target.provider}（${target.realId}）上游失败`
                                + `${describeFailure(failure)}`;
                            const code = typeof upstreamCode === 'string' && upstreamCode.length > 0
                                ? upstreamCode : 'SERVER';
                            // ⚠️⚠️ **逐字段独立回退**（不是整袋回退）。
                            //
                            // 我先前的两版都有问题：
                            // ① 第一版**自己重写**了 `LlmError` 的校验，而它与真实校验不一致
                            //   （缺 `status ≤ 599`、缺 `providerRetryAfterMs > 0`）⇒ 边界值上
                            //   `LlmError` **抛校验错** ⇒ 上游 message/code **全丢**（Critical）。
                            // ② 第二版改成「试全字段、失败就退回最小集合」——修好了 ①，
                            //   但**整袋回退**会让**合法**字段陪葬：实测
                            //   `status:429 + providerRetryAfterMs:30000 + requestId:''`
                            //   ⇒ 合法的 429 与 30000ms 退避**一并被丢**（而 30000ms 正是
                            //   服务端指定退避的机器通道，AGENTS.md 第 8 条）。
                            //
                            // ⇒ 正确做法：**每个字段各自试探**。判据仍只有 `LlmError` 一份
                            //  （我方不重写校验），但一个字段越界**只丢它自己**。
                            const accepted = {};
                            const probe = (field, value) => {
                                if (value === undefined)
                                    return;
                                try {
                                    // 用**真实校验**试探：构造一个只带该字段的错误，被拒就丢弃该字段。
                                    void new LlmError(message, code, { [field]: value });
                                    Object.assign(accepted, { [field]: value });
                                }
                                catch {
                                    // ⚠️ 只丢**这一个**字段，其余照常保真。
                                }
                            };
                            probe('status', failure.status);
                            probe('providerRetryAfterMs', failure.providerRetryAfterMs);
                            // ⚠️ `requestId` 是 branded 类型（`ProviderRequestId`）——
                            //    必须经构造函数 brand（与 `ReasoningEffortId` 同款先例，
                            //    见本文件 `resolveModel` 的档位声明），不能直接传 `string`。
                            probe('requestId', typeof failure.requestId === 'string'
                                ? ProviderRequestId(failure.requestId) : undefined);
                            lastError = new LlmError(message, code, accepted);
                            // 失败记忆（写）：只记「不会自己好」的四类（额度/限流/鉴权/权限），
                            // 临时故障（SERVER/TIMEOUT/TRANSPORT）下一轮照常重试。
                            //
                            // ⚠️⚠️ **多账号渠道不得因「一个号坏了」就冷却整个渠道**
                            //（真实缺陷，用户报障 2026-11-30）：
                            // 「单个账号没额度了，但另一个账号还有额度，聚合就直接跳到另一个渠道了。」
                            //
                            // 原因：本处只记渠道级键 `provider\u0000realId`，**没有账号维度**。
                            // 一个号的额度耗尽 ⇒ 该渠道被记 60 分钟 `billing` 冷却 ⇒
                            // 下一轮 `applyCooldown` 把它折算成 `UNUSABLE` ⇒ **整个渠道退出轮换**
                            // ⇒ 请求跳到下一个渠道，哪怕同渠道的另一个号还有余额。
                            //
                            // ⚠️ 渠道层**根本不知道是哪个号失败的**：`streamThrough` 发的是
                            // `{provider, model}`，账号由适配器内部的 `slots(modelId)` 选，
                            // 聚合层拿不到。故这里**默认不记渠道级**，只在以下情况才记：
                            //   1. `failure._allAccountsTried === true` —— 适配器已把该渠道所有
                            //      账号都试过且全部失败（此时「渠道废了」是真的）；
                            //   2. `target.singleAccount === true` —— 单账号渠道（`slots` 只回一个
                            //      账号，账号态 == 渠道态，记渠道级就是记账号级）。
                            // 其余情况**只记账号级**（`failure._accountId`，适配器在抛错时带出）。
                            const failureKind = failureKindOf(upstreamCode);
                            if (failureKind !== null) {
                                /* ⚠️⚠️ **多账号渠道不得因「一个号坏了」就冷却整个渠道**
                                   （2026-11-30 巡查发现 1.7.20 的修复**未生效**：
                                   `target.singleAccount` 与 `failure._accountId` **从未被设置**
                                   ⇒ 旧逻辑恒走「无账号信息 ⇒ 记渠道级」分支，多账号渠道一个号失败
                                   仍然把整个渠道记 60 分钟冷却 ⇒ 用户报的「单号没额度就跳渠道」依然存在）。

                                   ## 修正方案：判断「是否所有账号都坏了」，而不是「是否知道是哪个号」

                                   | 判据 | 渠道级冷却 |
                                   |---|---|
                                   | 适配器已明确说「所有账号均不可用」（错误消息含关键词） | 记 |
                                   | 否则查账号池：`getAvailableAccount` 返回 `null`（该模型上无可用账号） | 记 |
                                   | 否则查账号池：返回非 `null`（还有账号可用） | **不记**（下一轮 `availableByModel` 过滤坏号、尝试其他号） |

                                   ⚠️ 查询异常时按「有可用账号」处理（不记渠道级）：一次池查询异常
                                   不该让渠道整体消失，与 `availableByModel` 的取舍一致。
                                   ⚠️ 没有账号池时无法判断 ⇒ 退回渠道级（向后兼容，与旧行为一致）。 */
                                const failureMessage = String(failure.message ?? '');
                                const adapterSaidAllBad = saysAllAccountsUnavailable(failureMessage);

                                let allAccountsBad = adapterSaidAllBad;
                                if (!allAccountsBad) {
                                    const accountPool = self.options.accountPool;
                                    if (accountPool && typeof accountPool.getAvailableAccount === 'function') {
                                        try {
                                            const spare = await accountPool.getAvailableAccount(target.provider, target.realId);
                                            allAccountsBad = spare === null || spare === undefined;
                                        }
                                        catch {
                                            // 查询异常 ⇒ 按「有可用账号」处理。
                                            allAccountsBad = false;
                                        }
                                    }
                                    else {
                                        // 没有账号池 ⇒ 无法判断，退回渠道级。
                                        allAccountsBad = true;
                                    }
                                }

                                /* ⚠️ `demoteOnError === false` ⇒ 不记渠道冷却（用户 2026-12-02 高级模式）。
                                   ⚠️ 这是**真的读**这个开关（初版只加了字段和 UI、dispatch 从不读它
                                      ⇒ 一个关不掉/开不动的假开关，正是本仓库反复修的形态）。 */
                                if (allAccountsBad && comboConfig?.demoteOnError !== false) {
                                    self.failureMemory = noteFailure(
                                        self.failureMemory, target.provider, target.realId, failureKind, now);
                                }
                                else if (allAccountsBad) {
                                    self.ctx.logger?.info?.(`[aggregate] ${target.provider}（${target.realId}）失败`
                                        + '（高级模式已关闭「报错排后」⇒ 不记冷却）');
                                }
                                else {
                                    self.ctx.logger?.info?.(`[aggregate] ${target.provider}（${target.realId}）失败`
                                        + `（${failureKind}），但该渠道在该模型上仍有可用账号 ⇒ 不记渠道冷却`
                                        + '（换号由下一轮 availableByModel 处理）');
                                }
                            }
                            throw lastError;
                        }
                        // ⚠️ `aborted` ≠ `error`：中止是**调用方的意愿**，绝不能当成「换个候选
                        // 重试」（那会让用户取消后仍继续跑）。与本仓库既有口径一致
                        //（`aggregate-core.ts` 的哨兵注释：「abort **立刻抛 AbortError**，
                        // 绝不折算」；`auto-adapter.ts` 同款注释）。
                        if (chunk.type === 'finish' && chunk.reason.kind === 'aborted') {
                            throw abortError();
                        }
                        /* ⚠️⚠️ **空回答改道**（真实缺陷，2026-12-01 实测复现）。
                           必须在这一帧 **被 yield 之前** 判：`finish` 一旦透出去，
                           下游就认为本轮结束了，后面的候选再也没有机会。

                           判据：`finish{stop}` + 本候选正文/思考/工具调用**全为空**。
                           没有这一段时，上游回 `block-start → block-end('') → finish(stop)`
                           会被当成成功：`emitted` 被 `block-end` 置真、`openedBlocks` 非空，
                           两道守卫都放行 ⇒ 用户看到**一条空白回复**，而后面候选全都活着。
                           （实测：首选回空壳、次选能正常回答，最终输出为空，且该渠道被记成"成功"。）

                           ⚠️⚠️ **不能只看 `text-delta` 累积的 `producedText`**：`block-end` 是
                              **权威覆盖帧**，里面带着整块正文 —— 上游完全可能只发
                              `block-start + block-end(整段正文) + finish`（不发任何 delta）。
                              只按 `producedText` 判会把这种**正常回答**误判成空回答，
                              用户的答案被换走。⇒ 另记 `producedBlockText`：
                              从 `block-end.block.text` 取正文/思考，并要求三条判据都为「没内容」。
                           ⚠️ 不写零输出/首字冷却：空回答不是「越墙」也不是「慢」，冷却反而误伤。
                           ⚠️ 标记走 WeakSet（见 `emptyAnswerErrors`），让 catch 里
                              `emitted` / `openedBlocks` 两道守卫为它**放行**。 */
                        if (chunk.type === 'finish' && chunk.reason.kind === 'stop'
                            && producedText.trim() === '' && producedReasoning.trim() === ''
                            && producedBlockText.trim() === '' && producedBlockReasoning.trim() === ''
                            && !producedToolCall) {
                            const emptyError = new LlmError(
                                `aggregate: ${target.provider}（${target.realId}）收下了请求但回了空回答`
                                    + '（流正常结束，正文/思考/工具调用全为空），切换下一候选',
                                'EMPTY_RESPONSE');
                            emptyAnswerErrors.add(emptyError);
                            throw emptyError;
                        }
                        /* ⚠️ 零输出改道同时记**目标级冷却**（与 `auto-adapter.ts` 同一张表语义）：
                           越墙换账号无用、换目标才有用，故不进 `failureMemory`（那张表是账号/额度态，
                           TTL 也完全不同：billing 60 分钟 vs 这里的 10 分钟）。
                           ⚠️ **必须写在下面 try 之外的位置** —— 本段仍在 `for await` 循环体内，
                              抛出后由外层 `catch` 统一处理「能否安全切换」，这里只负责记录。 */

                        // ⚠️ 只在产出**可见内容**时才算「已吐内容」（Task 6 复审 M23）：
                        // 仅 `block-start` / `usage` 这类元数据帧是**可安全重放**的，不该
                        // 因此放弃切换机会。判据与理由见 `isVisibleContent`。
                        //
                        // ⚠️⚠️ 但 `block-start` 的「可重放」**只对同类型成立**（真实缺陷，
                        // 对抗审计用真实 `BlockAssembler` 实测证伪）：
                        // `BlockAssembler.push` 对 `block-start` 的判据是**按 `index` 幂等且
                        // 不更新 `blockType`** ⇒ 若候选 A 开了 `tool-call` 块后失败、候选 B
                        // 重开同 index 的 `text` 块，**B 的 `blockType` 被忽略**、B 的正文被
                        // 灌进 A 的 tool-call 块 ⇒ 下游只看到一个**空 tool-call**、
                        // **用户答案丢失**且 `finish=stop`（无报错）。
                        // 实测三种组合（真实 `BlockAssembler`）：
                        //   text→text ✅ 安全 ｜ usage→text ✅ 安全 ｜ tool-call→text ❌ 丢答案
                        // ⇒ 记录**已开块的类型**，切换时若新候选要开**不同类型**则禁止切换。
                        /* ⚠️ 探测器必须在**所有**分支之前累积（含下面被 `continue` 掉的
                           `usage` 帧、被暂存的 `pendingUsage`、以及即将 `yield` 的内容帧）——
                           `isZeroOutputWallHit` 依赖「这一轮到底产出了什么」的完整事实。
                           纯函数式：`noteChunk` 返回新对象，不改入参。 */
                        zeroProbe = noteChunk(zeroProbe, chunk);
                        /* ⚠️⚠️ **零输出改道**（用户 2026-11-30 报障）：上游收下请求却回
                           `finish_reason=length` + 正文零字 ⇒ 本候选算**失败**，顺位换下一家。

                           判据唯一权威在 `zero-output-guard.js` 的 `isZeroOutputWallHit`
                           （四条同时成立：见到 `max-tokens`、零可见输出、无 error 帧、无 aborted 帧）。
                           `max-tokens` + **有**输出是「答到半截」，这里**不拦**（换目标会丢正文）。

                           ⚠️ 位置必须在 `block-start` 登记**之前**：这一帧本身不是可见内容，
                           若先登记 `openedBlocks`，下面的 catch 会按「已开过块 ⇒ 不得切换」拒掉改道 ——
                           而这个失败形态的定义就是**什么都没开过**，那条守卫对它不适用。
                           ⚠️ `sawError` / `sawAborted` 已由判据排除，故这里不会抢走既有分支的活。 */
                        if (chunk.type === 'finish' && isZeroOutputWallHit(zeroProbe)) {
                            /* ⚠️ 记录必须在这一段（`for await` 内）完成，不能放到外层 `catch`：
                               那里拿到的是**换下来的错**，而探测事实只存在于这里。
                               也不能只放这里就完 —— 上面另有一处同判据的 `catch` 内记录，
                               两处**必须同时成立**才不丢冷却（重复写同一键是幂等的）。 */
                            if (comboConfig?.demoteOnError !== false) {
                                self.zeroOutputCooldowns = noteZeroOutputHit(
                                    self.zeroOutputCooldowns, target.provider, target.realId, now);
                            }
                            const wallHit = new LlmError(
                                `aggregate: ${target.provider}（${target.realId}）收下了请求但零输出`
                                    + '（上游 finish_reason=length：思考/正文把 max_tokens 用尽了）',
                                'EMPTY_RESPONSE');
                            throw wallHit;
                        }
                        if (chunk.type === 'block-start') {
                            openedBlocks.set(chunk.index, chunk.blockType);
                        }
                        if (!emitted && chunk.type === 'usage') {
                            pendingUsage = chunk;
                            continue;
                        }
                        /* ⚠️ 「已产出的正文」快照（续写改道用，用户 2026-12-01 要求）：
                           只收 `text-delta` 的正文，**不含**工具调用/思考块 —— 那两类无法跨模型搬运
                           （工具调用搬过去会被重复执行；思考链换个模型看没有意义）。
                           ⚠️ 与 `emitted` 的区别：`emitted` 含 `block-end` 等元数据帧，
                              本变量只关心「用户已经看到多少字」。 */
                        if (chunk.type === 'text-delta' && typeof chunk.text === 'string')
                            producedText += chunk.text;
                        if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string')
                            producedReasoning += chunk.text;
                        if (chunk.type === 'tool-call-delta')
                            producedToolCall = true;
                        /* ⚠️ `block-end` 是**权威覆盖帧**：上游可能只发它、不发任何 delta。
                           不收这里的内容，空回答判据就会把正常回答误判成空（见变量注释）。 */
                        if (chunk.type === 'block-end') {
                            const blockType = chunk.block?.type;
                            if (blockType === 'text' && typeof chunk.block?.text === 'string')
                                producedBlockText += chunk.block.text;
                            else if (blockType === 'reasoning' && typeof chunk.block?.text === 'string')
                                producedBlockReasoning += chunk.block.text;
                            else if (blockType === 'tool-call')
                                producedToolCall = true;
                        }
                        if (isVisibleContent(chunk)) {
                            emitted = true;
                            if (pendingUsage !== undefined) {
                                yield pendingUsage;
                                pendingUsage = undefined;
                            }
                            // ⚠️⚠️ **首个可见 chunk 就写进 Map**（用户 2026-12-07 报障，
                            // 见 `pendingProvider` 声明处的长注释）。
                            //
                            // 旧实现只记到局部变量、等整轮跑完才提交 —— 于是一轮几分钟的
                            // 长回答期间徽标一直停在「聚合 · 待发」，用户以为卡住了。
                            //
                            // 现在立即提交，但**记下旧值**：若本候选随后失败，`catch` 里回滚。
                            // 净效果仍是「失败渠道不留在徽标上」，反馈却是即时的。
                            pendingProvider = target.provider;
                            if (committedProvider === undefined) {
                                activeBeforeCommit = {
                                    had: modelKey !== undefined && self.activeProviderByModel.has(modelKey),
                                    prev: modelKey !== undefined ? self.activeProviderByModel.get(modelKey) : undefined,
                                    last: self.lastActiveProvider,
                                    /* 真实模型与新渠道**同一笔事务**：只回滚渠道不回滚模型，
                                       徽标就会「WorkBuddy · 别家的模型 id」。 */
                                    prevModel: modelKey !== undefined ? self.activeModelByModel.get(modelKey) : undefined,
                                    hadModel: modelKey !== undefined && self.activeModelByModel.has(modelKey),
                                    lastModel: self.lastActiveModel,
                                };
                                committedProvider = target.provider;
                                /* ⚠️ `lastActiveProvider` **无论 modelKey 有没有都要写**：
                                   徽标在拿不到 canonicalId 时读的正是它（见 `activeProvider()`）。 */
                                self.lastActiveProvider = target.provider;
                                self.lastActiveModel = target.realId;
                                if (modelKey !== undefined) {
                                    self.activeProviderByModel.set(modelKey, target.provider);
                                    self.activeModelByModel.set(modelKey, target.realId);
                                }
                            }
                        }
                        yield chunk;
                    }
                    }
                    finally {
                        clearTimeout(firstTokenTimer);
                        removeParentAbort?.();
                        // 不 await 可能不理会 AbortSignal 的适配器 return()，避免超时后卡住。
                        if (timedOut) void iterator.return?.().catch?.(() => {});
                    }
                    if (timedOut) throw timeoutError();
                    if (pendingUsage !== undefined)
                        yield pendingUsage;
                    // ⚠️ 走到这里 = 该候选的流**正常结束**（没有抛错、没有失败帧）
                    //    ⇒ 徽标已在出字时提交过了，这里**不再重复写**，只做成功侧的记账。
                    //    （`committedProvider` 已置位 = 提交过；未置位说明这一轮没有任何
                    //      可见内容，徽标本就不该动。）
                    if (pendingProvider !== undefined) {
                        /* ⚠️ round-robin：记录本次成功的候选，供下次请求轮转。
                           ⚠️ 只在 `strategy === 'round-robin'` 时写（`fallback` 不写，保持原行为）。 */
                        if (comboConfig && comboConfig.strategy === 'round-robin') {
                            const prev = self.rotationState.get(modelKey);
                            const same = prev !== undefined
                                && prev.provider === target.provider && prev.realId === target.realId;
                            self.rotationState.set(modelKey, {
                                provider: target.provider,
                                realId: target.realId,
                                stick: same ? (prev.stick + 1) : 1,
                            });
                        }
                        /* ⚠️ **锁定座位**（用户 2026-12-02 要求）：一轮**正常完成**就把该候选
                           锁住 `lockRounds` 轮，期间不随临期排序漂移。
                           ⚠️ 条件与 round-robin 互斥（轮转有自己的轮次语义）。
                           ⚠️ 只有真正跑完这一轮（走到这里）才算成功 —— 中途失败会在 catch
                              里清锁，见那里。 */
                        if (comboConfig && comboConfig.strategy !== 'round-robin' && modelKey !== undefined) {
                            const next = advanceLock(
                                self.candidateLocks.get(modelKey) ?? null,
                                { provider: target.provider, realId: target.realId },
                                comboConfig.lockRounds ?? 3,
                            );
                            if (next.lock === null) self.candidateLocks.delete(modelKey);
                            else self.candidateLocks.set(modelKey, next.lock);
                        }
                    }
                    /* 成功一次 ⇒ 动态冷却降一档（用户 2026-12-07 要求：
                       「如果它能用的话，就把它的冷却时间慢慢降低」）。
                       ⚠️ 是**减一档**不是清零：反复抖动的渠道不该因为碰巧成功一次
                          就立刻回到最长冷却，也不该被永久压在最高档。 */
                    noteSuccess(target.provider, target.realId);
                    traceAttempt.settleOk();
                    traceRound.end('completed');
                    /* 用户 2026-12-07 要求：「发消息卡十几二十秒，能不能预先准备」。
                       刚成功发完一条 ⇒ 让后台把这条链路的准备重做一遍，
                       用户打第二条时命中热缓存（实测冷 3.98s / 热 0.65s）。 */
                    self.notePrewarm(modelKey);
                    return;
                }
                catch (error) {
                    lastError = error;
                    /* ⚠️⚠️ **回滚「出字即提交」的徽标**（2026-12-07）。
                       本次候选已把徽标写成自己，但它没跑完 ⇒ 按「只在成功时写」的原意
                       把它撤回去，恢复成上一次真正成功的渠道。这样：
                       - 生成期间用户**立刻**看得到实际渠道（不再卡「聚合 · 待发」）；
                       - 失败后徽标也不会停留在一个刚失败的渠道上。
                       回滚只做一次（`committedProvider` 记录是谁提交的）。 */
                    if (committedProvider !== undefined) {
                        if (activeBeforeCommit?.had === true) {
                            self.activeProviderByModel.set(modelKey, activeBeforeCommit.prev);
                        }
                        else if (modelKey !== undefined) {
                            self.activeProviderByModel.delete(modelKey);
                        }
                        if (activeBeforeCommit?.hadModel === true) {
                            self.activeModelByModel.set(modelKey, activeBeforeCommit.prevModel);
                        }
                        else if (modelKey !== undefined) {
                            self.activeModelByModel.delete(modelKey);
                        }
                        self.lastActiveProvider = activeBeforeCommit?.last ?? null;
                        self.lastActiveModel = activeBeforeCommit?.lastModel ?? null;
                        committedProvider = undefined;
                        activeBeforeCommit = undefined;
                    }
                    // ⚠️ 中止/取消**不换候选**，立刻向上抛。
                    if (isAbortLike(error, options.signal)) {
                        /* 取消也要收尾：否则面板会显示一条永远「进行中」的记录。 */
                        traceAttempt.settleFail(error, null);
                        traceRound.end('aborted');
                        throw error;
                    }
                    /* ★★ **临时故障记软降级**（用户 2026-12-03 要求：「往后排，别写死」）。
                    
                       ## 只记「临时故障」，不记「不会自己好」的那几类
                       
                       | 类别 | 处置 | 理由 |
                       |---|---|---|
                       | `SERVER` / `TIMEOUT` / `TRANSPORT`（临时抖动） | **本表软降级** | 上游几分钟就自己好，写死等于误封 |
                       | `QUOTA_EXCEEDED` / `RATE_LIMIT` / `AUTH` / `PERMISSION` | **不进本表** | 它们有自己的冷却表（`failureMemory`，TTL 15–60 分钟），语义更强 |
                       | `EMPTY_RESPONSE`（空回答） | **不进本表** | 那是「模型这次没答出来」，换候选就够，重试同一链不该被它拖后 |
                       | 中止 | 不进（上面已 return） | 用户意愿，不是故障 |
                       
                       ⚠️ **本表与 `failureMemory` 互不影响**：那边是「剔除」，本表是「排队尾」。
                          一次 503 若同时走两处，会让渠道既被剔除又被降级 —— 语义重复且更容易误封。
                          故此处**只在 `failureKindOf` 为 null（= 不进 failureMemory）时**才记本表。
                       ⚠️ 判定用 `error.code`（`lastError` 就是上面那段拼出来的 `LlmError`，
                          它的 `code` 正是适配器给的原始码或兜底的 `'SERVER'`）——
                          不要引用 `upstreamCode`：那是**上面 `if` 块内的局部量**，
                          在本 `catch` 里不可见（引用会直接 `ReferenceError`）。 */
                    const demoteCode = String(error?.code ?? error?.failure?.code ?? '');
                    const isTransientFailure = failureKindOf(demoteCode) === null
                        && /^(SERVER|TIMEOUT|TRANSPORT)$/.test(demoteCode);
                    if (isTransientFailure) {
                        const demoteAt = self.options.now?.() ?? Date.now();
                        self.transientDemotions.set(`${target.provider}\u0000${target.realId}`, demoteAt + TRANSIENT_DEMOTION_TTL_MS);
                        self.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）临时故障`
                            + `（${demoteCode}）⇒ 记 ${Math.round(TRANSIENT_DEMOTION_TTL_MS / 60_000)} 分钟软降级`
                            + '（只往后排，不剔除；到期自动恢复原序）');
                    }
                    /* ⚠️ **失败即解锁**（用户 2026-12-02 要求「有情况不可以用了就正常跳过」）：
                       锁定的候选一旦报错，立刻清掉锁定，下一轮重新按排序选。
                       ⚠️ 只清**锁定者自己**的锁：别的候选失败不该打断当前锁定
                          （`advanceLock` 里判了 sameAsLock）。 */
                    if (comboConfig && comboConfig.strategy !== 'round-robin' && modelKey !== undefined) {
                        const next = advanceLock(
                            self.candidateLocks.get(modelKey) ?? null,
                            null,
                            comboConfig.lockRounds ?? 3,
                            { provider: target.provider, realId: target.realId },
                        );
                        if (next.lock === null) self.candidateLocks.delete(modelKey);
                        else self.candidateLocks.set(modelKey, next.lock);
                    }
                    /* ⚠️ **空回答**走专属分支：它不是「已吐内容」，只是上游回了个空壳。
                       `emitted` 被 `block-end` 置真、`openedBlocks` 也非空，故两道守卫
                       都必须为它让路（判据见 `emptyAnswerErrors` 的注释）。 */
                    if (emptyAnswerErrors.has(error)) {
                        if (index + 1 < targets.length) {
                            self.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）`
                                + `回了空回答，切换下一个候选：${String(error)}`);
                            continue;
                        }
                        throw error;
                    }
                    if (emitted) {
                        /* ⚠️⚠️ **续写改道**（用户 2026-12-01 要求）：已经吐过正文或思考才失败时，
                           不再直接抛给用户，而是把**已产出的正文与思考**当作「草稿」交给下一候选续写。

                           | 条件 | 处置 |
                           |---|---|
                           | 只开过 text/reasoning 块，有草稿，有下一候选 | **续写改道** |
                           | 开过 tool-call 块 | 照旧抛错（工具调用跨模型搬会被重复执行） |
                           | 没有任何草稿（只有元数据帧） | 照旧抛错 |
                           | 已是最后一个候选 | 照旧抛错 |

                           ⚠️ 续写用的是 **append 模式**：把草稿（含思考）作为一条 `assistant` 历史消息
                           + 一条「接着写、别从头再来」的 `user` 指令发给下一候选。
                           这不是「续上同一个推理状态」（跨服务器做不到），而是让下一个模型
                           **看着草稿（含思考）往下写** —— 用户要的效果：任务不中断、顺着思路继续。
                           ⚠️ 只对 **text + reasoning** 开放：`openedBlocks` 里出现 `tool-call` 就退回原
                           行为（DSH 自己的 `BlockAssembler.interruptedBlocks()` 也是这么取舍的：
                           「中断发生在派发之前，留一个工具调用就得伪造结果」）。 */
                        const hasToolCallBlock = [...openedBlocks.values()].some((t) => t === 'tool-call');
                        const hasDraft = producedText.trim() !== '' || producedReasoning.trim() !== '';
                        const canContinue = !hasToolCallBlock
                            && hasDraft
                            && index + 1 < targets.length;
                        if (!canContinue) {
                            self.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）在产出内容后失败，`
                                + `不再切换候选（${hasToolCallBlock ? '已开工具调用块' : !hasDraft ? '无草稿' : '已无下一候选'}）`
                                + `：${String(error)}`);
                            throw error;
                        }
                        self.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）产出 `
                            + `${producedText.length} 字正文 + ${producedReasoning.length} 字思考后失败，`
                            + `把草稿（含思考）交给下一候选续写：${String(error)}`);
                        carryOver = { text: producedText, reasoning: producedReasoning };
                        continue;
                    }
                    // ⚠️⚠️ **已开过任何块 ⇒ 不得切换**（含 `text`）。
                    //
                    // ## 为什么不能按类型豁免（我先前的修法有**实证明文的盲区**）
                    //
                    // 我第一版按「已开的块类型」判断：开过**非 `text`** 才拒绝切换。
                    // 但适配器**无法预知**下一个候选会开什么类型 ⇒ 若 A 开 `text`
                    //（守卫眼中的「安全类型」）而 B 开 `tool-call`，则 B 的 `blockType`
                    // 被 `BlockAssembler` 忽略（它按 `index` 幂等、**不更新 `blockType`**）
                    // ⇒ **工具调用丢失**。探针（真实 `BlockAssembler`）逐字输出：
                    // ```
                    // A 开 text → B 开 tool-call
                    // blocks = [{"type":"text","text":""}]   ← tool-call 消失，只剩空 text 块
                    // ```
                    // ⇒ 按类型豁免**必然有缺口**，两个方向都要堵。
                    //
                    // ## 代价（有意的、可接受的）
                    //
                    // `text→text` 实测是**安全**的（同类型重放不丢内容），而一刀切会让这种
                    // 情形也放弃切换 —— 但那只是**少一次重试**（用户看到一次失败），
                    // 而盲区的代价是**工具调用/答案丢失**（用户拿到残缺结果且无报错）。
                    // 方向取**安全**：宁可少切换，不可丢内容。
                    //
                    // ## ⚠️ 已知代价（对抗审计实测指出，**有意保留**）
                    //
                    // 本守卫收得**比必要更紧**：它在「B 用**从未用过的 index**」时也拒绝切换，
                    // 而那种重放**实测是安全的** —— 探针（真实 `BlockAssembler`）：
                    // ```
                    // A 开 text(0) → B 开 text(7)
                    // blocks = [{"type":"text","text":""},{"type":"text","text":"B的答案"}]
                    // ```
                    // ⇒ B 的答案**完整保留**（只多一个来自 A 的**空块**）。
                    //
                    // 即：**在切换前无法知道** B 会用新 index 还是复用旧 index（那是上游的自由），
                    // 故「按 index 是否复用」收窄需要**预读 B 的第一个 block-start** —— 那会把
                    // 本方法从「透传流」改成「带前瞻的缓冲」，属更大的改动面
                    //（与下方「延迟 block-start」的替代方案是同一类改动）。
                    //
                    // ⚠️ 代价的**方向**是刻意的：过紧只是**少一次重试**（用户看到一次失败，可重发），
                    //    而过松（允许切换）在**复用 index** 时会**丢答案/丢工具调用**（静默、无报错）。
                    //    两者不对称，故取过紧。
                    //
                    // ⚠️ 另：`openedBlocks` 在 `block-end` 时**也不清**（保持「开过就记住」的简单语义）。
                    //    ⚠️ 我一度用「闭合后 index 仍被占用」为它辩护 —— 那个**前提经探针证实是对的**
                    //   （`block-end` 只往 partial 挂 `block` 字段、**不删** `partials` 条目 ⇒
                    //    后续 `block-start(同 index)` 仍被忽略），
                    //    ⚠️ 但**本场景实际拦切换的是 `emitted`，不是 `openedBlocks`**：
                    //    `isVisibleContent` 只排除 `block-start` / `usage` ⇒ `block-end` **算可见内容**
                    //    ⇒ 收到它时 `emitted` 已置真 ⇒ 由「已吐内容不切换」拦住。
                    //    这是**反向验证发现的**：故意让 `block-end` 清掉 `openedBlocks`，79 条仍全绿。
                    //    ⇒ 不清理的理由是**简单**（而非「清了会错」）；若将来真的因此放行了切换，
                    //      再由那时的新证据决定 —— 现在不为一个未触发的场景加复杂度。
                    //
                    // ⚠️ 严格的替代方案是**延迟 `block-start`**（缓冲到第一个 delta 一起发，
                    //    使「已开块」等价于「已吐内容」）—— 那确实是本仓库既有做法
                    //   （`buddy-adapter.ts` 的 `announced: '名字可用的那一刻才发'`），
                    //    但它要改动**所有**候选的产出路径（含 tool-call 的 id/name 装配时机），
                    //    属于比本修复更大的改动面。留给后续任务，此处取安全的一刀切。
                    if (openedBlocks.size > 0 && !timedOut) {
                        const opened = [...openedBlocks.values()];
                        self.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）已开启 `
                            + `${JSON.stringify(opened)} 块后失败，不再切换候选`
                            + `（BlockAssembler 对 block-start 按 index 幂等且不更新 blockType，`
                            + `而下一个候选会开什么类型不可预知 ⇒ 切换可能把它的内容灌进错误类型的块）：`
                            + `${String(error)}`);
                        throw error;
                    }
                    /* 首字超时 ⇒ 记**目标级**冷却（用户 2026-12-01 要求：
                       「首字没出就该冷却」）。
                       ⚠️ 条件与下面的换候选日志同一条（`index + 1 < targets.length`）：
                       只有**真的切走了**才记 —— 末位候选超时无处可切，记了只会让
                       下一轮整条链一个候选都没有（把一个「慢」翻成「不可用」）。 */
                    if (timedOut && index + 1 < targets.length) {
                        /* ⚠️⚠️ **超时来自「外层安全网」**（2026-12-03 分层后的语义变化）。
                        
                           改前：20 秒是**整条渠道**的一个窗口 ⇒ 到期 = 这个渠道不行。
                           改后：20 秒是**每账号**预算，已下推给适配器按账号轮换
                                （`aggregateFirstTokenBudgetMs`）；外层计时器只在
                                `每账号预算 × 账号上界 + slack` 都没出首字时才到期。
                           
                           ⇒ 外层到期说明**适配器整体卡死**（不认预算 / `reader.read()`
                             永不返回），那确实该把这个链路成员冻一会儿 —— 但要说真话，
                             别让日志假装「只是某个账号慢」。
                           
                           ⚠️ 这里写的 `firstTokenCooldowns` 键是 `provider\\0realId`
                              ⇒ 它冻的是**本链路成员**（该渠道在这个模型上）。
                              正常路径下它**不该被触发** —— 适配器会先按账号轮换，
                              只有适配器自己说「所有账号都不行」时 `dispatch` 的 catch
                              才记 `failureMemory`（那张表 TTL 更长）。 */
                        if (comboConfig?.demoteOnError !== false) {
                            self.firstTokenCooldowns = noteTargetCooldown(self.firstTokenCooldowns, target.provider, target.realId, Date.now(), AGGREGATE_FIRST_TOKEN_COOLDOWN_MS);
                        }
                        self.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）${useChannelBudget ? '渠道级上限' : '外层安全网'}到期`
                            + `（${useChannelBudget ? `渠道级 ${Math.round(channelBudgetMs / 1000)} 秒、账号级 ${Math.round(perAccountBudgetMs / 1000)} 秒` : `每账号 ${Math.round(perAccountBudgetMs / 1000)} 秒 × ${MAX_ACCOUNTS_ASSUMED} + ${Math.round(FIRST_TOKEN_OUTER_SLACK_MS / 1000)} 秒`}），`
                            + (comboConfig?.demoteOnError === false
                                ? '高级模式已关闭「报错排后」⇒ 不记冷却，本轮换下一候选'
                                : `适配器未在预算内换完账号 ⇒ 记 ${Math.round(AGGREGATE_FIRST_TOKEN_COOLDOWN_MS / 60_000)} 分钟目标级冷却，本轮换下一候选`));
                    }
                    /* 时间线：记下这次失败、耗时、以及接下来换给谁（没有下一个就是 null）。 */
                    traceAttempt.settleFail(error, index + 1 < targets.length ? targets[index + 1] : null);
                    if (index + 1 < targets.length) {
                        self.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）失败，切换下一个候选：${String(error)}`);
                    }
                }
            }
            traceRound.end('exhausted');
            throw lastError ?? new LlmError('aggregate: 所有候选都失败', 'SERVER');
        })();
    }
    /**
     * 把请求转发给一个候选，按目标档位表翻译 `reasoningEffort`。
     *
     * ⚠️ **降级必须留痕**（2026-12-21 三轮排查，台账 P4）：三种降级分支原来都不下发
     *    档位、也不打日志 ⇒ 用户界面上选的是 high，实际发出去的是「上游默认」，
     *    而没有任何地方能看出这件事。这里只加日志，**不改下发行为**。
     */
    streamThrough(target, options) {
        const base = { ...options, provider: target.provider, model: target.realId };
        const requested = options.reasoningEffort;
        if (requested === undefined)
            return this.ctx.llm.stream(base);
        const requestedEffort = String(requested);
        if (target.efforts.length === 0) {
            /* 「没声明」既可能是上游确实不支持思考，也可能是我们没探测到 —— 两者都走默认，
               但都必须让事实可查（台账 P5 的可见性部分，行为不变）。 */
            this.ctx.logger?.info?.(`[aggregate] ${target.provider}（${target.realId}）未声明思考档位`
                + `（请求 ${requestedEffort}）⇒ 本次不下发 reasoningEffort，走上游默认`);
            return this.ctx.llm.stream({ ...base, reasoningEffort: undefined });
        }
        const mapped = translateReasoningEffort(requestedEffort, target.efforts);
        if (mapped.kind === 'exact')
            return this.ctx.llm.stream(base);
        if (mapped.kind === 'mapped') {
            if (String(mapped.effort) !== requestedEffort) {
                this.ctx.logger?.info?.(`[aggregate] ${target.provider}（${target.realId}）档位降级`
                    + `：请求 ${requestedEffort} → 实际下发 ${mapped.effort}`);
            }
            return this.ctx.llm.stream({
                ...base,
                reasoningEffort: ReasoningEffortId(mapped.effort),
            });
        }
        this.ctx.logger?.warn?.(`[aggregate] ${target.provider}（${target.realId}）无法表达档位`
            + ` ${requestedEffort}（${mapped.kind}）⇒ 本次不下发 reasoningEffort，走上游默认`);
        return this.ctx.llm.stream({ ...base, reasoningEffort: undefined });
    }
    /** 从不直接被 stream（总是先经 prepareCall）；兜底抛错而非静默。 */
    async *stream() {
        throw new LlmError('aggregate: 请通过模型选择器使用', 'INVALID_REQUEST');
    }
}
/**
 * 候选循环的**尝试上限**。
 *
 * ⚠️ **不得写死常量**（issue 明确记录：那个参数在 contributor 的实现里调整过 4 次
 * 才固化）。写死一个偏小的值会让**末位候选永远轮不到** —— 等于「加了渠道但没生效」。
 */
export function maxAttemptsFor(models) {
    let longest = 1;
    for (const model of models) {
        if (model.models.length > longest)
            longest = model.models.length;
    }
    return Math.max(1, longest);
}
/**
 * 聚合模型的**档位声明** —— 规范化档位的**并集**（不是候选集交集）。
 *
 * ## 为什么是并集而不是交集（真实数据修正）
 *
 * 初版设计写的是「取候选集的能力交集」。**该口径在真实数据下是错的**：各渠道的
 * 档位命名空间彼此几乎不相交 ——
 *
 * | 渠道 | 档位 id |
 * |---|---|
 * | codearts | `off` / `on`（只有开关，声明顺序即强度序；注释明确「不臆造强度阶梯」） |
 * | buddy / workbuddy | `low` / `high` / `max`（**逐模型不同**） |
 * | zcode | `low` / `high` / `max` |
 * | loomy | `none` / `low` / `medium` / `high` / `xhigh` |
 * | trae | `light` / `high` / `extra_high`（**私有名**） |
 * | lobsterai | `off` / `high` / `xhigh` |
 * | raccoon | `off` / `on`（同 codearts，强度序） |
 *
 * `deepseek-v4.1-flash` 跨 buddy + codearts + cline ⇒ **交集为空**。而空档位的后果
 * 本仓库有明确记录（`opencode-adapter.ts`：「档位为空时**不声明**本字段，声明空数组
 * 会让 UI 出现一个没有任何档位的空选择器」）⇒ 取交集会让**聚合模型的档位选择器
 * 全部消失**，与本功能目标相反。
 *
 * ⇒ 声明规范化并集，转发时由 `translateReasoningEffort` 逐候选翻译（Task 6）：
 * `exact` 原样、`mapped` 就近同族（同距取更强）、`unexpressible`/`unknown` 时
 * **不下发该字段**让上游走自己的默认。
 *
 * ## 展示名用官方中文
 *
 * DSH 客户端**直接渲染 `efforts[].name`**（不本地化、不查字典）⇒ 必须给中文。
 * 权威来源是 Qoder IDE 的 i18n 词条（`qoder-product.ts` 有逐字记录）：
 * `none:关闭思考 / minimal:最小 / low:低 / medium:中 / high:高 / xhigh:极高 / max:最大`。
 *
 * ⚠️ `unknown` 档位（`CANONICAL_REASONING_EFFORTS` 里没有的）**回退为 id 本身** ——
 * 宁可显示英文原值，也不猜一个可能错译的中文（与 `opencode-adapter` 同取向）。
 */
export function aggregateReasoningInfo() {
    return {
        efforts: CANONICAL_REASONING_EFFORTS.map((effort) => ({
            id: ReasoningEffortId(effort),
            name: AGGREGATE_EFFORT_LABELS[effort] ?? effort,
        })),
        // ⚠️ 默认档取 `high`，**与各渠道自己的默认一致**：实测 buddy / trae / lobsterai
        // 的 `defaultReasoningEffort` 清一色是 `high`（`product.ts` 里 14 处）。取它
        // 则聚合与直连的体感一致；取 `medium` 会让用户觉得「聚合比直连想得少」，取
        // `max` 则最费 token/积分 —— 与本功能「省钱烧临期」的目标相反。
        defaultEffort: ReasoningEffortId('high'),
    };
}
/** 规范档位 → 官方中文名（来源：Qoder IDE i18n 词条，见 {@link aggregateReasoningInfo}）。 */
const AGGREGATE_EFFORT_LABELS = Object.freeze({
    none: '关闭思考',
    minimal: '最小',
    low: '低',
    medium: '中',
    high: '高',
    xhigh: '极高',
    max: '最大',
    ultra: '最强',
});
/**
 * 该 chunk 是否含**用户可见的内容**（决定失败时能否安全切换到下一个候选）。
 *
 * ## ⚠️⚠️ 判据（**已订正**：`block-start` **不可**跨候选重放）
 *
 * 只有**真正可无条件重放**的帧才允许切换。实测 `BlockAssembler` 的语义：
 *
 * | 帧 | `BlockAssembler` 的处理 | 可否跨候选重放 |
 * |---|---|---|
 * | `usage` | `this._usage = chunk.usage` ⇒ **覆盖**，且**不建块** | ✅ 可 |
 * | `block-start` | `if (!this.partials.has(index))` ⇒ **按 index 幂等** | ❌ **不可** |
 * | `text` / `reasoning` / `image` / `tool-call` / `tool-result` | 累积进正文 | ❌ 不可 |
 * | `text-delta` / `reasoning-delta` / `tool-call-delta` / `block-end` | 累积进正文 | ❌ 不可 |
 * | `finish` | 终止帧（本函数在此之前已单独处理） | — |
 *
 * ## ⚠️ 为什么 `block-start` **不可**重放（真实缺陷，对抗审计用真实 `BlockAssembler` 证伪）
 *
 * 旧注释断言「`block-start` 幂等 ⇒ 可安全重放」—— **那是错的**：
 * 幂等判据**只看 `index`**，**不更新 `blockType`**：
 *
 * ```js
 * case 'block-start': {
 *   if (!this.partials.has(chunk.index)) {   // ← 已存在 ⇒ 直接 return
 *     this.order.push(chunk.index)
 *     this.partials.set(chunk.index, { blockType: chunk.blockType, … })
 *   }
 *   return
 * }
 * ```
 *
 * ⇒ 候选 A 开了 `block-start(0, 'tool-call')` 后失败、候选 B 重发
 * `block-start(0, 'text')` 时，**B 的 `blockType` 被忽略**、**B 的正文被灌进
 * A 的 tool-call 块**。探针（真实 `BlockAssembler`）逐字输出：
 * ```
 * blocks   = [{"type":"tool-call","id":"call-0","name":"","arguments":""}]
 * partials = [[0,{"blockType":"tool-call","text":"B 的正文",…}]]
 * finish   = {"kind":"stop"}
 * ```
 * ⇒ 下游只看到一个**空的 tool-call**、**用户可见答案丢失**，且 `finish=stop`
 * 看起来是干净结束（**无任何报错**）。
 *
 * ## ⇒ 判据
 *
 * **只有 `usage` 不算可见内容**（覆盖语义 + 不建块）；其余一律算。
 *
 * ⚠️ **未知类型一律算可见内容**（返回 `true`）：保守方向是「宁可少切换，
 * 不可拼接畸形回答」—— 拼接两段回答比报错严重得多（前者看起来像一句正常但
 * 奇怪的话，用户会当成模型的问题）。
 */
/**
 * 链路的所有成员此刻是否**全都**处于目标级零输出冷却。
 *
 * 仅用于 `prepareCall` 的报错分流：全都在冷却 ⇒ 真正的失败原因是「空输出」而不是
 * 「没登录 / 被关掉」，两者给用户的下一步动作完全不同。
 *
 * ⚠️ 判据本身不自造：逐个复用 `zero-output-guard.js` 的 `isTargetCoolingDown`
 *    （边界 `>`、键 `provider\u0000model` 都在那里收口）。
 * ⚠️ 空成员表返回 `false`（没有成员不是「全冷却」，那种情况由其它分支报）。
 */
/**
 * 把「已经吐了一半的正文」做成下一候选的**续写请求**（用户 2026-12-01 要求）。
 *
 * ## 它做什么
 *
 * 原请求的 `messages` 后面追加两条：
 * 1. 一条 `assistant` 消息，内容是上一候选**已经产出**的正文（草稿）；
 * 2. 一条 `user` 指令：明确要求「接着草稿往下写，不要重复、不要从头再来」。
 *
 * ## ⚠️ 它不是「续上同一个推理状态」
 *
 * 换渠道 = 换服务器，上下文、KV 缓存、思考链各算各的。新候选**看不到**上一家的推理过程，
 * 只能看着草稿往下写。这已经能达成用户要的效果（任务不中断、前半段不重来），
 * 但措辞/文风可能略有差异 —— 这是跨模型续写的固有代价，不是缺陷。
 *
 * ## 为什么只追加 `user` 指令而不改系统提示
 *
 * `options.systemPrompt` 由宿主统一管理，适配器改它会影响本轮全局语义（含后续候选）。
 * 追加消息是最小侵入面，而且与「用户重新发一句『继续』」在语义上等价。
 *
 * ⚠️ 草稿长度上限 {@link DRAFT_CONTINUATION_MAX_CHARS}：过长会挤占新候选的输入预算
 *（链路兜底窗口按交集算，最紧的那个成员可能只有 20 万）。超出部分**保留尾部**
 *（越靠后越接近断点，对续写更有用）。
 */
const DRAFT_CONTINUATION_MAX_CHARS = 60_000;

/**
 * 续写草稿消息的 `source.provider` / `source.model` 占位值。
 *
 * ⚠️ **不能省掉 `source`**（见 {@link withDraftContinuation} 的注释：宿主
 * `forAdapter` 对 `message.source.replayState` 没有判空）。
 * ⚠️ 也**不能**填成本轮真实候选的 provider/model：那会让宿主以为「这条历史是本渠道
 * 产出的、带可重放状态」，而 `replayState` 其实是空的 —— 语义相反。
 * 用一个显式的占位名，任何回读都能一眼看出「这条是聚合层合成的草稿」。
 */
const DRAFT_SOURCE_PROVIDER = 'aggregate-draft';
const DRAFT_SOURCE_MODEL = 'carry-over';

function withDraftContinuation(options, draft) {
    const messages = Array.isArray(options.messages) ? options.messages : [];
    // 兼容旧调用（draft 为字符串）与新调用（draft 为 { text, reasoning } 对象）。
    const text = typeof draft === 'string' ? draft : (draft.text ?? '');
    const reasoning = typeof draft === 'string' ? '' : (draft.reasoning ?? '');
    const tail = text.length > DRAFT_CONTINUATION_MAX_CHARS
        ? text.slice(text.length - DRAFT_CONTINUATION_MAX_CHARS)
        : text;
    const reasoningTail = reasoning.length > DRAFT_CONTINUATION_MAX_CHARS
        ? reasoning.slice(reasoning.length - DRAFT_CONTINUATION_MAX_CHARS)
        : reasoning;
    /* ⚠️⚠️ **草稿消息用 OpenAI 兼容格式**（实测 2026-12-01）：
       - `content` 是**字符串**（只有正文），不是 ContentBlock 数组；
       - `reasoning_content` 是**独立字段**（思考内容）。
       
       为什么不用 DSH ContentBlock 数组：网关的 `partsFromContent` 只认 `text` 和 `image_url`
       两种 part，`reasoning` 类型会抛「unsupported part」。而 OpenAI 兼容格式
       （`content` 字符串 + `reasoning_content` 字段）能被网关正确接收并转发给适配器。
       
       适配器收到后，`serializeMessages` 会把 `reasoning_content` 字段保留在 wire 消息里，
       上游（raccoon / xlh / 等 OpenAI 兼容端点）就能读到上一家的思考内容。
       
       ⚠️ 对于不支持 `reasoning_content` 的上游（如 modelscope），这个字段会被忽略，
       正文照样能续写 —— 思考只是「参考」，不是必须品。 */
    const draftMessage = {
        role: 'assistant',
        content: tail,
        /* ⚠️⚠️ **`source` 必须带**（真实故障，2026-12-08 用户报障）。
         *
         * 报错原文：
         * ```
         * aggregate: xlh（DeepSeek-V4.1-Flash 小力孩AI）上游失败：
         * Cannot read properties of undefined (reading 'replayState') code=UNKNOWN
         * ```
         *
         * 根因在**宿主**：`dsh-llm/lib/index.js` 的 `forAdapter` 逐条扫 assistant 消息时写的是
         *
         * ```js
         * const source = message.source;
         * if (source.replayState === void 0) return message;   // ← 没有判空
         * ```
         *
         * 于是**任何**没有 `source` 的 assistant 消息一进 `ctx.llm.stream(...)` 就抛
         * `TypeError`。这条草稿正是我们自己造的 —— 它从没带 `source`。
         *
         * 症状之所以看起来像「上游失败、还不切渠道」：这个 TypeError 发生在
         * **内层 `ctx.llm.stream` 建立流时**，被 `streamThrough` 之外的包装归成
         * 终止 error 帧 ⇒ 聚合层看到「本候选失败」⇒ 记冷却并抛给用户，而
         * 用户看到的文案里挂着 xlh 的名字，像是 xlh 的锅。
         *
         * ⇒ `kind:'model'` + 空 replayState 是**如实**回答：「这条来自某个模型，
         *   但没有可重放的状态」。宿主下一行 `source.replayState === void 0` 随即放行。
         *   provider/model 用占位值：这条草稿不是任何真实渠道产出的。 */
        source: { kind: 'model', provider: DRAFT_SOURCE_PROVIDER, model: DRAFT_SOURCE_MODEL },
        ...(reasoningTail !== '' ? { reasoning_content: reasoningTail } : {}),
    };
    return {
        ...options,
        messages: [
            ...messages,
            draftMessage,
            {
                role: 'user',
                content: '（系统提示：上一条 assistant 是另一个模型**已经写出**的内容，它在中途中断了。'
                    + '请**紧接着**它往下写，不要重复已有的句子、不要从头重新回答、不要加任何说明或道歉。'
                    + '只输出续写的部分。）',
            },
        ],
    };
}

function isTargetCooldownEvery(cooldowns, members, now) {
    if (members.length === 0)
        return false;
    return members.every((m) => isTargetCoolingDown(cooldowns, m.provider, m.model, now));
}
/** 真实首字：正文/思考增量、工具调用增量或完整内容块；元数据帧不算。 */
/**
 * 适配器的错误消息是否在说「这个渠道在这个模型上**一个账号都用不了**」。
 *
 * ## 为什么不能只认「所有账号 / 全部账号」（真实缺口，2026-12-01 实测）
 *
 * 原判据只有 `/所有账号|全部账号|所有号|全部号/`，而 raccoon / loomy 实际报的是：
 *
 * > `Loomy (讯飞)：模型 DeepSeek-V4.1-Flash 的**可用账号均在限流中**，
 * >  最近一个将于 2026/12/2 00:46:16 解禁。`
 *
 * 这句话里**四个词一个都没有** ⇒ `adapterSaidAllBad = false` ⇒ 转去查账号池，
 * 而账号池只看 `enabled` / 封禁 / `modelRateLimits`，账号**还在**（只是限流）
 * ⇒ 返回非 null ⇒ 判成「还有可用账号，不记渠道冷却」。
 *
 * 后果（实测复现）：`failureMemory` 是**空的**，不是过期，是根本没写 ⇒
 * 每一轮请求都先撞一次这个注定失败的候选，用户看到的就是「跳来跳去、白等」。
 *
 * ⚠️ 判据必须是「明确的全量不可用表述」，不能放宽到「含限流二字」：
 * 单账号失败的消息里也常有「限流」，误判会把还能用其它账号的渠道整体冻掉
 *（那正是 1.7.20 修过一次的缺陷形态）。
 *
 * @param {string} message 上游/适配器给出的错误消息
 * @returns {boolean}
 */
export function saysAllAccountsUnavailable(message) {
    if (typeof message !== 'string' || message === '') return false;
    // 「所有账号 / 全部账号 / 所有号 / 全部号」（既有判据）
    if (/所有账号|全部账号|所有号|全部号/.test(message)) return true;
    // 「可用账号均…」「账号均在…」—— 实测 raccoon / loomy 的措辞
    if (/可用账号均|账号均在|均不可用|均在限流/.test(message)) return true;
    // 「没有可用账号 / 无可用账号」
    if (/没有可用账号|无可用账号|没有可用凭证/.test(message)) return true;
    return false;
}
function isFirstTokenChunk(chunk) {
    return chunk.type === 'text-delta' || chunk.type === 'reasoning-delta'
        || chunk.type === 'tool-call-delta' || chunk.type === 'block-end';
}
function isVisibleContent(chunk) {
    // ⚠️ `block-start` / `usage` 都**不算**可见内容 —— 但**能否切换还要看"有没有开过块"**
    //    （见 `dispatch` 里的 `openedBlocks` 判定）：`block-start` 对 `index`
    //    幂等且**不更新 `blockType`**，故**同类型**重放安全、**异类型**会丢答案。
    return chunk.type !== 'block-start' && chunk.type !== 'usage';
}
/**
 * 把一个 LLM 失败描述成一句可读文案（供日志与抛错消息用）。
 *
 * ⚠️ `failure` 的 `message` / `code` 都是**上游或适配器给的**，可能为空串 ——
 * 空串会让文案变成「上游失败」而后跟一片空白，排查时毫无线索。故缺失时回落到
 * 各自的占位说明，而不是拼出 `：` 结尾的悬空句。
 *
 * ⚠️ **`status` 只打「会被 `LlmError` 接受」的值**（真实缺陷，对抗审计实测指出）：
 * 旧实现写 `typeof failure.status === 'number'` ⇒ `NaN` / `200.5` / `700` 这些
 * **越界值会被打进文案**，而它们在构造 `LlmError` 时被**丢弃**（见下方逐字段试探）
 * ⇒ **日志说了一个实际没生效的值**（排查时按 `status=700` 去查上游会白费功夫）。
 * 判据与 `LlmError` 逐字一致（`100 ≤ n ≤ 599` 的整数）。
 */
function describeFailure(failure) {
    const parts = [];
    if (typeof failure.message === 'string' && failure.message.length > 0)
        parts.push(failure.message);
    if (typeof failure.code === 'string' && failure.code.length > 0)
        parts.push(`code=${failure.code}`);
    if (typeof failure.status === 'number' && Number.isInteger(failure.status)
        && failure.status >= 100 && failure.status <= 599) {
        parts.push(`status=${failure.status}`);
    }
    else if (typeof failure.status === 'number') {
        // ⚠️ 越界值**如实标注为「已丢弃」**（而不是默默丢掉、也不是伪装成有效值）——
        //    这样日志既不说谎，也不隐藏「上游给了一个奇怪的状态码」这个排查线索。
        parts.push(`status=${String(failure.status)}（越界，已丢弃）`);
    }
    return parts.length === 0 ? '（上游未给出原因）' : `：${parts.join(' ')}`;
}
/**
 * 造一个「调用方中止」类错误。
 *
 * ⚠️ **必须同时带 `name` 与 `code` 两个判据**（对抗审计实测订正）：
 *
 * 我们抛出的错误会被**外层** DSH 的 `adapterStream` 捕获，再经
 * `adapterFailureChunk(error, signal)` 归类，其判据是：
 *
 * ```js
 * signal?.aborted || failure.code === 'ABORTED' ? { kind: 'aborted' } : { kind: 'error' }
 * ```
 *
 * ⇒ 若只设 `name`（初版就是如此），当 **signal 未被标记**时（上游适配器自行判定
 * 取消、抛了 `code='ABORTED'` 的错误 → 归一化成 `finish/aborted` 帧 → 我们重抛），
 * 外层会把它归成 **`kind: 'error'`** ⇒ 消费者看到「错误」而不是「已中止」，
 * 与「中止是调用方意愿」的语义相反。
 *
 * ⇒ 两个判据都设上：`name` 供本文件与 `aggregate-expiry.ts` 的 `isAbortLike` 识别，
 * `code` 供外层 `adapterFailureChunk` 识别。
 */
function abortError() {
    const error = new Error('aggregate: 请求已中止');
    error.name = 'AbortError';
    error.code = 'ABORTED';
    return error;
}
/**
 * 「后台刷新**放弃等待**到期」的专用哨兵名。
 *
 * ⚠️ **不得**用 `AbortError`：那条名字在 `isAbortLike` 里等于「调用方取消」，
 * 而本情形**没有任何调用方取消**（后台任务根本没有 signal 通道，
 * `LlmRuntime.listModels(provider)` 只接受一个参数）。混用会让日志把
 * 「上游挂住」误报成「用户取消了请求」—— 本仓库反复修过的归因错误。
 */
const BACKGROUND_DEADLINE_NAME = 'AggregateCatalogDeadline';
/**
 * 「**单个候选**的能力解析放弃等待」到期时的专用哨兵名。
 *
 * ⚠️ 同样**不得**复用 `AbortError`：那条名字在 `isAbortLike` 里等于「调用方取消」，
 * 而本情形是**我们**不等了（用户没取消）。混用会让 `capabilityOf` 的 catch 分支
 * 把「这个候选暂时问不出来」当成「用户取消了整轮请求」原样抛出去 ——
 * 用户会看到一次莫名其妙的失败，而真相只是某个渠道的元数据读慢了。
 *
 * ⚠️ 与 {@link BACKGROUND_DEADLINE_NAME} 也**必须分开**：那条是「后台目录刷新」的
 * 语义，走的是另一条恢复路径（清在飞标记、保留旧目录），与本处互不相干。
 */
const CAPABILITY_DEADLINE_NAME = 'AggregateCapabilityDeadline';
/** 该错误是否是 {@link withBackgroundDeadline} 的「放弃等待」哨兵。 */
function isBackgroundDeadlineError(error) {
    return error !== null && typeof error === 'object'
        && error.name === BACKGROUND_DEADLINE_NAME;
}
/**
 * 给一个**可放弃等待**的后台 Promise 加一份预算：超时即 reject 一个专用哨兵。
 *
 * ## ⚠️ 它只是「不再等」，**不是取消**
 *
 * 被等待的 `refreshCatalog()` 内部逐渠道 `await ctx.llm.listModels(provider)`，而
 * `LlmRuntime.listModels` **只接受一个参数、没有 signal 通道**
 * （`dsh-llm/lib/index.js` 的 `async listModels(provider)`）⇒ 正在挂住的那次读取
 * **无法中断**。`AbortSignal.timeout` 在这里无效（没人检查它的 `aborted`）。
 *
 * ⇒ 语义只能是「调用方不等了」：**保留旧目录**、清在飞标记让下一轮可以再试，
 * 而被放弃那一轮的结果**照样有效**（它日后 resolve 时仍会写 `this.catalog` 并广播）。
 * 这与 `jet-hub-rpc.ts` 的 `withTimeout` 同一口径（那里也明确写了「不取消底层请求」）。
 *
 * ⚠️ 定时器必须 `unref()`：这是宿主常驻进程里的后台任务，一个 60 秒的
 *    pending 定时器不该拖住宿主退出（与 `auto-checkin.ts` 同约定）。
 */
function withBackgroundDeadline(work, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            const error = new Error(`aggregate: 后台目录刷新超过 ${ms}ms 仍未返回（放弃等待，不取消上游）`);
            error.name = BACKGROUND_DEADLINE_NAME;
            reject(error);
        }, ms);
        timer.unref?.();
        work.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
    });
}
/**
 * 该错误是否是「调用方中止」类，而不是「这个候选坏了」类。
 *
 * ⚠️ 两者**必须分开**：中止时换候选会让用户在取消后仍继续跑（且最终抛出的
 * 可能是个误导性的上游错误）。判据取四条：
 * - `signal.aborted` —— 最权威（调用方确实取消了）；
 * - `name === 'AbortError'` —— `throwIfAborted` / `timers/promises` 的形态；
 * - `code === 'ABORTED'` —— 某些适配器上报失败时的机器码；
 * - 🔴 `message` 含 `aborted request` / `HTTP_499` / `HTTP 499` —— **上游网关的
 *   499 口径**（nginx「client closed request」＝ 连接在响应完成前被断开）。
 *   实测（2026-10-11，本会话两次 + 工单 `raccoon-499/01` 取证）：raccoon 网关把
 *   这类断开报成 `provider: client has aborted request HTTP_499` 的 **error 帧**，
 *   三条旧判据全不命中 ⇒ 被归成「本轮运行失败」⇒ 消费者看到误导性的 provider
 *   故障，而真相是「请求没跑完，重发即可」。归 aborted 的语义收益：终端不再
 *   显示「运行失败」，且外层不把它当「候选坏了」去改道（重发是新请求，不是换候选）。
 * ⚠️ **本函数是共享判据**（2026-10-15 导出）：装配层与 `balance-cache` 都应当用它，
 *    而不是各写一份 —— 本仓库此前已有 **4 份**同义实现（本文件、`aggregate-expiry.ts`
 *    的简化版、`auto-adapter.ts`、`raccoon-adapter.ts` 的内联），别再添第五份。
 */
export function isAbortLike(error, signal) {
    if (signal?.aborted === true)
        return true;
    if (error === null || typeof error !== 'object')
        return false;
    const candidate = error;
    if (candidate.name === 'AbortError' || candidate.code === 'ABORTED')
        return true;
    const message = typeof candidate.message === 'string' ? candidate.message : '';
    return /aborted request|HTTP_?499/i.test(message);
}
/**
 * 派发时间线的默认落盘路径（`$DSH_HOME/jet-hub/dispatch-trace.json`）。
 *
 * ## ⚠️⚠️ 只有**生产装配**才该拿到路径（真实缺陷，2026-12-08 自查发现）
 *
 * 第一版是「谁不传 `traceFile` 就给默认路径」。后果实测：
 *
 * ```
 * 诊断面板里 12 轮派发，9 轮是 combo:x（测试用的假链路），
 * 还有一条 11-15 06:13 的「Cannot read properties of undefined (reading 'replayState')」
 * ```
 *
 * 也就是**跑一遍回归就把测试数据写进了用户的诊断记录** —— 因为 18 个闸门都直接
 * `new AggregateAdapter(...)` 且在 `$HARNESS` 下共享 `DSH_HOME`。
 * 这等于把「测试污染用户数据」做成了默认行为，比不落盘还糟。
 *
 * ⇒ 默认改为**纯内存**（不落盘）。落盘必须由**装配层显式传入**
 *   `traceFile`（见 `registerAggregateLlm`：那里默认接 `defaultTraceFile(ctx)`）。
 *   测试替身不传 ⇒ 一个字节都不写盘。
 *
 * ⚠️ 解析失败同样返回空串（= 纯内存）：落盘是「重启后还能看」，不该因为 home
 *    定位不顺就把面板和派发带崩。与 `createUiSettings` 的退化口径一致。
 */
export function defaultTraceFile(ctx) {
    try {
        const home = resolveJetHubHome(ctx);
        if (typeof home !== 'string' || home === '') return '';
        return join(stateDirOf(home), TRACE_FILE);
    }
    catch {
        return '';
    }
}

/** 在 `ctx.llm` 上注册聚合路由（幂等）。 */
export function registerAggregateLlm(ctx, options) {
    // ⚠️ **注入目录落地广播**（Issue IKJVTF 同款接线，与其余 12 家适配器的
    //   `onCatalogLoaded: () => broadcastCatalogChanged(ctx)` **逐字同构**）。
    //
    // 为什么必须在**装配层**注入而不是让适配器自己 `emit`：适配器拿不到 ctx 的
    // 事件能力契约（12 家都靠这个注入点），且广播实现只允许有一份
    //（`catalog-broadcast.ts`；两份实现必然漂移 —— 本仓库既有约定）。
    //
    // ⚠️ 调用方**显式传了** `onCatalogLanded` 时以它为准（单测替身/自定义装配用），
    //   否则注入默认实现。不要改成「恒覆盖」：那会让替身永远收不到通知。
    const adapter = new AggregateAdapter(ctx, {
        ...options,
        onCatalogLanded: options.onCatalogLanded ?? (() => broadcastCatalogChanged(ctx)),
        /**
         * ★ **生产装配在这里显式给落盘路径**（用户 2026-12-08 要求「存进去，满了顶出去」）。
         *
         * ⚠️ 这是唯一该拿到默认路径的地方：`AggregateAdapter` 的构造本身**默认不落盘**
         *   （见该字段的注释 —— 否则每个闸门都会往用户 home 里写假数据）。
         * ⚠️ 调用方（单测替身）显式传了就尊重它的值。
         */
        traceFile: options.traceFile ?? defaultTraceFile(ctx),
    });
    registerAdapterIdempotent(ctx.llm, [AGGREGATE_PROVIDER], adapter, message => ctx.logger?.warn?.(message), 
    // ⚠️ **聚合必须完全不参与「失效模型」机制**（`enabled: false`：不记录、**也不过滤**）
    // —— 真实缺陷（全分支终审 C2 + 审计轮次二补修的残留面）。
    // 本机制是为「**编译期兜底快照**跟不上上游下架」设计的，而聚合层的目录是
    // **动态推导**的（上游下架后下次推导自然消失）⇒ 既不需要记录，也不该被过滤。
    // ① 记录的危害：观察到的是 `aggregate` + **虚拟键**（实测），于是「某一个渠道
    //    没有该 realId」被记成「**整个规范模型**失效」，而它在其余渠道上完全可用；
    //    且恢复入口 `model.clearDead` 的 UI 在设置页 provider 面板里，而客户端
    //    `PROVIDERS` **没有 `aggregate`** ⇒ **没有任何 UI 能恢复**。
    // ② 过滤的危害（补修的那半）：初版只跳过记录、仍保留过滤 ⇒ 若表里**已有**
    //    旧版本写下的 `aggregate` 记录（C2 修复前跑过一次就会有），虚拟模型**仍被
    //    隐藏**且同样无 UI 可恢复。实测探针：预置 `aggregate/m1` 后经真实装配的
    //    `listModels` 只返回 `['auto','m2']`（`m1` 被隐藏）。
    { enabled: false });
    /**
     * ⚠️ **卸载时把派发时间线落盘一次**（与调用记录同一约定，2026-12-08）。
     *
     * `end()` 已同步写盘，这里兜住「正在跑、还没 `end` 的那一轮」——
     * 它只在内存里，App 重启会连带把引擎带走。
     */
    ctx.effect(() => () => {
        try { adapter.dispatchTracer?.dispose?.(); } catch { /* 卸载路径上绝不抛错 */ }
    });
    // ⚠️ **注册后主动预热一次目录**（fire-and-forget，不阻塞注册）。
    //
    // 为什么必须预热：`listAllModels()` 被契约要求是**同步**方法，只能读上一次
    // 推导结果；而 `provider.status`（`jet-hub-rpc.ts`）会在**冷缓存**下直接
    // 调它并据条数算 `models.total`，判据是
    // `closed = total > 0 && disabled === total`（该分支即 `provider.status` 的 models.total 判据）。
    // 冷缓存时 `total` 只有 1（`auto`）⇒ 用户一关掉 `auto`，`disabled === total`
    // 即成立 ⇒ `aggregate` 被**误显示为「已关闭」**（掉进设置页的「已关闭」分组）。
    // 预热后 `this.catalog` 在**有已登录渠道时**非空（`refreshCatalog` 只在被调用时
    // 重推、从不主动清空）⇒ `total` 反映真实条目数，该误判不再发生。
    // ⚠️ 全部渠道都未登录时目录**本就**为空（各家 `listModels` 受门控返回 `[]`），
    // `total` 仍为 1 —— 那种状态下聚合确实无模型可选，`closed` 的判定与事实相符。
    //
    // 成本可控：各家的 `listModels` 内部都有 `providerCatalogVisible` 门控
    //（`buddy-adapter.ts` 等，门控在 `ensureRemoteModels()` **之前**）——
    // 未登录的渠道直接返回空目录、不发网络请求；已登录渠道本就会被模型选择器
    // 触发同一批请求，预热只是提前一次，随后 60 秒内走 `AGGREGATE_CATALOG_TTL_MS`。
    //
    // ⚠️ 必须 `.catch()` 兜住：这是 fire-and-forget，未捕获的 rejection 会变成
    // unhandled rejection（注册失败只是目录晚一点就绪，绝不能反噬注册）。
    void adapter.refreshCatalog().catch((error) => {
        ctx.logger?.warn?.(`[aggregate] 注册后预热目录失败（不影响可用性）：${String(error)}`);
    });
    return adapter;
}
//# sourceMappingURL=aggregate-adapter.js.map