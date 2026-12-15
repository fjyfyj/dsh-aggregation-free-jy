/**
 * 「本次调用来自聚合派发」的异步上下文标记 + **每账号首字预算**。
 *
 * ## 为什么需要它（真实故障，2026-11-14）
 *
 * `aggregate/*` 把请求逐个派给候选渠道，**只有候选报错**才切换下一个。而 qoder 遇到
 * 上游排队（业务码 `10605`）时，`wait` 档在网关内部静默等待（上限 30 分钟）、
 * `visible` 档先吐一帧空 `text-delta` 心跳 —— 前者让聚合永远等不到错误，后者被聚合的
 * `isVisibleContent` 判成「已产出内容」从而**禁止切换**。两种情况下请求都被锁死在
 * qoder 上，后面能用的候选一个都轮不到。
 *
 * 实测日志（NAS 生产环境）：
 * ```
 * 01:31:07.636 [aggregate] accio（glm-5-3-flash）失败，切换下一个候选
 * 01:31:07.967 [qoder] qoder 上游排队（10605）：等待 10000ms（模式 wait，…）
 * （此后该请求再无任何日志，客户端 90s / 240s 收不到一个字节）
 * ```
 *
 * ⇒ 需要的语义是：**聚合调用**时排队 = 该候选失败（立刻换下一个）；**直连**时
 *    仍按 `DSH_QODER_QUEUE_WAIT_MODE` 等待 / 向下游报排队。
 *
 * ## 为什么用 `AsyncLocalStorage` 而不是在 `GenerateOptions` 上加字段
 *
 * 聚合经宿主公共入口 `ctx.llm.stream(...)` 派发，中间要过 `llm/stream` 中间件
 * waterfall 与 `adapterStream` 的 `resolvedOptions` / `forAdapter` 重组 —— 私有字段
 * 能否原样到达适配器**没有契约保证**。异步上下文则跟着调用链走，不依赖宿主
 * 是否透传未知字段。
 *
 * ## ⚠️ 为什么必须逐次包 `next()`，不能只包「创建流」那一下
 *
 * 异步生成器的函数体在**调用 `next()` 的那个上下文**里执行 —— 仅仅
 * `open()[Symbol.asyncIterator]()` 只是造出迭代器对象，**一帧代码都不跑**
 * （`adapterStream` 是异步生成器，函数体要等第一次 `next()` 才启动）。故若只在
 * 创建时 `run()` 一次，内层渠道代码**一帧都看不到标记**（探针实测：「只包创建」
 * 记录 `insideFrames: 0 / 8`，不是「从第二个 chunk 起丢」）。而 qoder 的排队
 * 恰恰发生在首个 chunk 之前或任意重试之间。故 {@link bindAggregateDispatch}
 * 把 `next` / `return` / `throw` **每一次**都放进 `run()` 里调。
 *
 * ## ⚠️ 挂标记的前提：本候选「还有下一个候选」可切
 *
 * 挂上标记 = 渠道把「暂时排队」判成**本候选失败**。若本候选是最后一个，
 * 聚合的切换条件 `index + 1 < targets.length` 为假 ⇒ 无处可切 ⇒ 本可恢复的
 * 排队被翻成**硬失败**（真实回归，见 `src/aggregate-adapter.ts` 的 `hasNextCandidate`）。
 * 调用方必须**只在有退路时**才包这一层。
 *
 * ## ★ 「每账号首字预算」为什么也走同一条通道（2026-12-03）
 *
 * 用户实测的故障：聚合层的 20 秒首字超时 **abort 整条渠道流**，而账号轮换发生在
 * 适配器内部 ⇒ abort 传到适配器时被判成「调用方取消」并**原样重抛** ⇒
 * 第一个账号 20 秒没出字，整条渠道立刻出局，**同渠道第二个健康账号一次都没被尝试**，
 * 还要被记一条渠道级冷却（3 分钟）。用户原话：
 *
 * > 「它不会是一个账号用这个模型调 20 秒，然后它断了之后，这一整个渠道就直接被冻了吧？
 * >   它应该还会继续用下一个账号再 20 秒，然后如果这个渠道没有账号的话，它再冻吧。」
 *
 * 层级事实（改前）：
 *
 * | 层 | 谁选 | 认识账号吗 | 首字超时 |
 * |---|---|---|---|
 * | 聚合层 `candidatesFor` | 渠道 + 模型 | **完全不认识** | 20 秒（abort 整条流） |
 * | 适配器 `slots()` | 账号 | 只认识自己家 | 120 秒（在 abort 之后，永不生效） |
 *
 * ⇒ 把「每账号预算」经本模块下推给适配器：适配器用**自己的**计时器按账号轮换
 *   （每号各享 20 秒），聚合层的计时器退化成**外层安全网**
 *   （`预算 × 账号数 + slack`，见 `aggregate-adapter.ts` 的 `FIRST_TOKEN_OUTER_SLACK_MS`）。
 *   渠道级冷却只在**适配器说「所有账号都不行」**时才记。
 *
 * @module src/aggregate-dispatch-context.ts
 */
import { AsyncLocalStorage } from 'node:async_hooks';
/** 上下文载荷。用对象（不是裸 `true`）是为了让「聚合标记」与「每账号预算」共用一次 `run()`。 */
const storage = new AsyncLocalStorage();
/** 当前异步调用链是否处在一次聚合派发之内。 */
export function isInsideAggregateDispatch() {
    return storage.getStore()?.inside === true;
}
/**
 * 本次聚合派发给的「**每账号**首字预算」（毫秒）；不在聚合派发内、或未设预算时 `undefined`。
 *
 * ⚠️ 返回 `undefined` 而不是 0：调用方要能区分「聚合没设预算」（用自己家默认值，
 * 例如 120 秒）与「聚合设了 0 = 关闭首字超时」。两者语义相反，不能合并。
 */
export function aggregateFirstTokenBudgetMs() {
    const budget = storage.getStore()?.firstTokenBudgetMs;
    return typeof budget === 'number' && budget > 0 ? budget : undefined;
}
/**
 * 本次聚合派发下推的「**上游排队最长等待**」（毫秒）；不在聚合派发内、或未设时 `undefined`。
 *
 * ## 为什么也要走这条通道（用户 2026-12-05 要求）
 *
 * > 「在那个路由高级模式那里添加一个高级功能，就是调整那个排队等待时间。
 * >   30 分钟太久了。我要可以自己调，默认 2 分钟。」
 *
 * 排队等待发生在**渠道适配器内部**（qoder 的 `waitForQueueFrames`），而配在
 * **链路上**（`combo.queueWaitTimeoutMs`）⇒ 与「每账号首字预算」同一个问题：
 * 链路层的配置要能到适配器手里。用同一条 AsyncLocalStorage 通道，理由与
 * 该模块文件头写的完全一致（宿主不保证透传私有字段）。
 *
 * ⚠️ 返回 `undefined` 而不是 0：调用方要能区分「链路没配」（用适配器自己家默认值）
 *    与「链路配了 0 = 不等待」。两者语义相反。
 */
export function aggregateQueueWaitTimeoutMs() {
    const ms = storage.getStore()?.queueWaitTimeoutMs;
    return typeof ms === 'number' && ms > 0 ? ms : undefined;
}
/**
 * 本次派发「属于哪条链路」的虚拟模型 id（`combo:xxx`）；不在派发内时 `undefined`。
 *
 * ## 为什么也要走这条通道（2026-12-08）
 *
 * 用户要在「日志 → 调用记录」里看到每一次调用**属于哪条链路**。这条信息只有聚合层
 * 知道（`modelKey` 是链路 id），而记录发生在 `recordThroughStream`（真实渠道那层）。
 * 与首字预算 / 排队等待同一个理由：宿主不保证透传私有字段，异步上下文才跟着调用链走。
 */
export function aggregateRouteKey() {
    const key = storage.getStore()?.routeKey;
    return typeof key === 'string' && key !== '' ? key : undefined;
}

/**
 * 在「聚合派发」上下文里创建并迭代一条流。
 *
 * @param open - 创建流的工厂（在上下文内调用，保证宿主中间件在创建期就看得到标记）。
 * @param firstTokenBudgetMs - **每账号**首字预算（毫秒）；省略 = 不设预算
 *   （适配器回落到自己家的默认值）。`0` 同样视为「不设」——「关闭首字超时」
 *   由聚合层不启动自己的计时器表达，不需要下推。
 * @param queueWaitTimeoutMs - 链路配的「上游排队最长等待」（毫秒）；省略 = 不设
 *   （适配器回落到自己家默认值 2 分钟）。`0` 同样视为「不设」——
 *   「不等待」由适配器自己的 `0` 语义表达，不需要经通道下推。
 * @param routeKey - 本次派发所属链路的虚拟模型 id（`combo:xxx`），供「调用记录」标注
 *   这笔调用属于哪条链路；省略 = 不标注。
 * @returns 一个转发全部 chunk 的流；其每次 `next` / `return` / `throw` 都在上下文内执行。
 */
export function bindAggregateDispatch(open, firstTokenBudgetMs, queueWaitTimeoutMs, routeKey) {
    const store = {
        inside: true,
        ...typeof firstTokenBudgetMs === 'number' && firstTokenBudgetMs > 0 ? { firstTokenBudgetMs } : {},
        ...typeof queueWaitTimeoutMs === 'number' && queueWaitTimeoutMs > 0 ? { queueWaitTimeoutMs } : {},
        ...typeof routeKey === 'string' && routeKey !== '' ? { routeKey } : {},
    };
    return {
        [Symbol.asyncIterator]() {
            const iterator = storage.run(store, () => open()[Symbol.asyncIterator]());
            const bound = {
                next: (...args) => storage.run(store, () => iterator.next(...args)),
            };
            if (iterator.return !== undefined) {
                bound.return = (value) => storage.run(store, () => iterator.return(value));
            }
            if (iterator.throw !== undefined) {
                bound.throw = (error) => storage.run(store, () => iterator.throw(error));
            }
            return bound;
        },
    };
}
//# sourceMappingURL=aggregate-dispatch-context.js.map
