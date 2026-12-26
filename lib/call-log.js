/**
 * 「调用记录」：每一次真实模型调用的成功 / 失败流水。
 *
 * ## 用户原话（2026-12-08，本模块的存在理由）
 *
 * > 「我说的搞那个调用记录，是把它放在那个日志里面，给它新开一页……记录它的那些成功调用
 * >   或者失败调用，然后下面还显示原因的那种，格式就跟那个诊断差不多，但是它可以记录
 * >   更多的。……也是有 500 个记录那样子，不要和那个原始的、原先有的那个日志的记录混在
 * >   一起，这是两个不一样的容器……一个是插件的，一个是调用的。」
 *
 * ## 与操作日志（`op-log.json`）的分工
 *
 * | 容器 | 内容 | 谁写 | 保留 |
 * |---|---|---|---|
 * | 日志 → **插件系统**（`op-log.json`） | 人做的动作：加号 / 删号 / 领取 / 重测 / 改设置 | 装配层各 RPC | 500 条 + 30 天 |
 * | 日志 → **调用记录**（`call-log.json`） | 模型调用本身：成功 / 失败 / 耗时 / 原因 | `recordThroughStream` 单点 | 500 条 |
 *
 * 两个容器**各自落盘、各自裁剪、互不清空** —— 用户明确要求「两个不一样的容器」，
 * 所以这里既不复用 `OpLog` 的实例，也不复用它的文件。
 *
 * ## 为什么挂在 `recordThroughStream`（唯一单点）
 *
 * 全部 provider 的注册都收敛到 `registerAdapterIdempotent` → `wrapAdapterWithTokenLedger`
 * → `recordThroughStream`。那里的 `finally` 恰好同时握有：发起时刻、首字时刻、
 * usage 快照、失败原因、账号归属、以及「这笔是链路里派的还是单独用的」（`via`）。
 * 不在这里记就得改十几个适配器，还会漏掉 `prepareCall` 那条生产路径。
 *
 * ## 为什么不会重复记（用量账本踩过的坑）
 *
 * 聚合 provider 那层包装直接 `open()`（见 `llm-register-compat.js` 的
 * `skipAccounting`），**根本不进** `recordThroughStream` ⇒ 一笔请求只会由真实渠道
 * 记一行。链路 / 单独由 `via` 区分，与用量明细同一口径。
 *
 * ## 纪律：不记凭据、不记消息内容
 *
 * 错误文案统一过 `scrubErrorText()`（与派发时间线同一套脱敏），只记渠道 / 模型 /
 * 毫秒 / 码 / 截断原因。这张表会被界面渲染、也会被截图外发。
 *
 * @module lib/call-log
 */

import { scrubErrorText } from './dispatch-trace.js';
import { RingFileStore } from './ring-persist.js';

/** 保留条数（用户定：500 条，与操作日志同量级）。 */
export const CALL_LOG_MAX = 500;
/** 落盘文件名（必须与 `op-log.json` 分开：两个容器）。 */
export const CALL_LOG_FILE = 'call-log.json';
const CALL_LOG_SCHEMA = 'dsh-aggregation-free-jy/call-log/v1';
/** 截断工具（坏值不抛错，宁短勿长）。 */
function clip(value, max) {
    return String(value ?? '').slice(0, max);
}

/**
 * 一条调用记录是否合法到值得存（非法条目返回 `null`，由调用方丢弃）。
 *
 * ⚠️ 不做「必须成功」之类的过滤：失败记录正是用户要看的，不能因为 `!ok` 就丢掉。
 */
export function normalizeCallEntry(entry, now = Date.now()) {
    if (entry === null || typeof entry !== 'object') return null;
    const provider = clip(entry.provider, 40);
    const model = clip(entry.model, 160);
    // 既没渠道也没模型的记录没有诊断价值（多半是包装层的空转）。
    if (provider === '' && model === '') return null;
    const ts = Number(entry.ts);
    const ok = entry.ok === true || (entry.ok === undefined && entry.error === undefined);
    const ms = Number(entry.ms);
    const num = (value, max) => {
        const n = Number(value);
        return Number.isFinite(n) && n >= 0 ? Math.min(Math.trunc(n), max) : undefined;
    };
    const row = {
        ts: Number.isFinite(ts) && ts > 0 ? ts : now,
        via: entry.via === 'route' ? 'route' : 'direct',
        provider,
        model,
        ok,
    };
    const route = clip(entry.route, 80);
    if (row.via === 'route' && route !== '') row.route = route;
    const account = clip(entry.account, 80);
    if (account !== '') row.account = account;
    const dur = num(ms, 30 * 60_000);
    if (dur !== undefined) row.ms = dur;
    const ttft = num(entry.ttftMs, 30 * 60_000);
    if (ttft !== undefined && ttft > 0) row.ttftMs = ttft;
    const inTok = num(entry.inputTokens, 1e12);
    const outTok = num(entry.outputTokens, 1e12);
    if (inTok !== undefined) row.inTok = inTok;
    if (outTok !== undefined) row.outTok = outTok;
    if (inTok !== undefined || outTok !== undefined) row.tk = (inTok ?? 0) + (outTok ?? 0);
    if (!ok) {
        const code = clip(entry.code, 40);
        if (code !== '') row.code = code;
        /* ⚠️ 脱敏放在这里（而不是 push 里）：读盘回来的旧数据也过一遍，
           免得某天直接改文件绕过了脱敏。 */
        const error = scrubErrorText(entry.error);
        if (error !== '') row.error = error;
    }
    return row;
}

/**
 * 调用记录环：内存 500 条 + 去抖落盘一份。
 *
 * `push(entry)` 由 `recordThroughStream` 的 `finally` 调（经 `noteCall` 单例转发）；
 * `list({limit,cursor})` 给前端「日志 → 调用记录」按时间倒序分页。
 */
export class CallLog {
    path = '';
    logger;
    rows = [];
    store;

    constructor(path, logger) {
        this.path = path;
        this.logger = logger;
        /* ⚠️ 读写盘由 `RingFileStore` 统一承担（与操作日志、派发时间线共用一套原语）。
           路径为空串 = 纯内存（home 解析不到时退化，不阻断面板）。 */
        this.store = new RingFileStore({ path, logger });
    }

    hydrate() {
        /* `RingFileStore.read()` 幂等：只读一次盘。 */
        if (this.store.readOnce) return;
        /* 旧文件可能带非法条目：读一遍归一化再裁到 500。 */
        this.rows = this.store.read().items
            .map((row) => normalizeCallEntry(row))
            .filter(Boolean)
            .slice(-CALL_LOG_MAX);
    }

    push(entry) {
        this.hydrate();
        const row = normalizeCallEntry(entry);
        if (row === null) return;
        this.rows.push(row);
        if (this.rows.length > CALL_LOG_MAX) this.rows = this.rows.slice(-CALL_LOG_MAX);
        /**
         * ⚠️⚠️ **同步落盘，不用去抖**（真实报障，2026-12-08 第二轮）。
         *
         * 用户原话：「它那个调用记录…为什么还是没有保存？我重启下 APP，它就没了。」
         *
         * 上一版用 3 秒去抖（`store.schedule`）。App 重启会把引擎一起带走 ——
         * **落在那个窗口里的最后几笔直接丢**。而这里最该保住的恰恰就是「刚刚那几笔」
         * （用户就是发完消息马上去看记录）。
         *
         * 代价核算：一次调用一行、几十条也才几 KB，`writeFileSync` 是毫秒级；
         * 而调用本身动辄几百毫秒到几十秒。**为了省这点写盘而丢用户记录，不值。**
         * `RingFileStore.write` 内部已兜住所有异常（只 warn），不会反噬调用路径。
         */
        this.store.write(CALL_LOG_SCHEMA, this.rows);
    }

    /** 立即写盘（测试、「清空」与**插件卸载**时用；平时走 `schedule` 的去抖）。 */
    persist() {
        this.store.write(CALL_LOG_SCHEMA, this.rows);
    }

    /**
     * 插件卸载 / 进程退出前的兜底落盘。
     *
     * ## ⚠️ 为什么必须有（真实报障，2026-12-08）
     *
     * 用户原话：「它那个调用记录…为什么还是没有保存？我重启下 APP，它就没了。」
     *
     * `push()` 走的是**3 秒去抖**（调用很密，逐笔同步写盘没必要）。但去抖意味着
     * 「最后那几笔」还在内存里等定时器 —— App 重启会把引擎一起带走，落在
     * 那个窗口里就**直接丢了**。
     *
     * ⇒ 卸载钩子里无条件 `persist()` 一次。写盘失败只 warn（`RingFileStore` 兜住），
     *   不影响卸载流程。
     */
    dispose() {
        try {
            this.persist();
        }
        catch {
            /* 卸载路径上绝不抛错：记录丢了是遗憾，把 dispose 搞挂是事故。 */
        }
    }

    /** 倒序分页：与 `OpLog.list` 同形（limit / cursor / total / maxItems）。 */
    list({ limit = 100, cursor = 0 } = {}) {
        this.hydrate();
        const raw = Number(limit);
        const size = Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), CALL_LOG_MAX) : 100;
        const skipRaw = Number(cursor);
        const skip = Number.isFinite(skipRaw) && skipRaw > 0 ? Math.floor(skipRaw) : 0;
        const desc = [...this.rows].reverse();
        const items = desc.slice(skip, skip + size);
        const next = skip + items.length < desc.length ? skip + items.length : null;
        return { items, nextCursor: next, total: desc.length, maxItems: CALL_LOG_MAX };
    }

    clear() {
        this.rows = [];
        this.persist();
    }

    /** 去抖定时器句柄（测试用：确认不会拖住进程退出）。 */
    get pendingWrite() {
        return this.store.timer !== null;
    }
}

/**
 * 全局单例的写入口。
 *
 * 为什么用模块级 sink 而不是把实例塞进 ctx：`recordThroughStream` 是**纯函数级**
 * 的包装层（也要能在没有 ctx 的行为单测里跑），它拿不到装配层的作用域。
 * 装配层在 `apply` 里 `setCallLogSink(instance)` 一次即可；没有 sink 时是**纯空操作**，
 * 不抛错、不积累。
 */
let sink = null;

/** 注册写入口（装配层调用；传 `null` 摘除）。 */
export function setCallLogSink(instance) {
    sink = instance ?? null;
}

/** 记一条调用（任何失败都必须被吞掉：记账绝不反噬推理）。 */
/* 最近活跃渠道（供积分胶囊「活跃渠道高频刷新」判据用）：provider -> 最后一次发起调用的毫秒时间戳 */
const recentActiveProviders = new Map();
/** 当前正在流式输出中的真实渠道在飞请求数（流开始 +1，finally 结束 -1）。 */
const inflightProviders = new Map();
/** 真实调用「开始」时打点（noteCall 在流结束才调，长流跑到一半也要能被认出来正在用）。 */
const lastStartByProvider = new Map();

/** 标记某渠道一次真实模型调用开始（流式包装层进入时调用）。 */
export function noteCallStart(provider) {
    if (typeof provider !== 'string' || provider === '') return;
    inflightProviders.set(provider, (inflightProviders.get(provider) ?? 0) + 1);
    lastStartByProvider.set(provider, Date.now());
    recentActiveProviders.set(provider, Date.now());
}
/** 标记某渠道一次真实模型调用结束（流结束 / 中断 / 报错 finally 里调用，成对减一）。 */
export function noteCallEnd(provider) {
    if (typeof provider !== 'string' || provider === '') return;
    const next = (inflightProviders.get(provider) ?? 1) - 1;
    if (next <= 0) inflightProviders.delete(provider);
    else inflightProviders.set(provider, next);
}

/** 活跃窗口（默认 60 秒：正在用就活跃，停下超过 60 秒即回闲置，不空转高频刷新）。 */
export const ACTIVE_WINDOW_MS = 60_000;

export function noteCall(entry) {
    try {
        if (entry && typeof entry.provider === 'string' && entry.provider !== '') {
            recentActiveProviders.set(entry.provider, Date.now());
        }
    } catch { /* 忽略 */ }
    if (sink === null) return;
    try {
        sink.push(entry);
    }
    catch {
        /* 刻意忽略：记录失败不能影响这次调用 */
    }
}

/** 测试与诊断用：当前是否已接入（不暴露内部实例）。 */
export function hasCallLogSink() {
    return sink !== null;
}
/** 当前处于「正在用」的渠道：在飞流式请求未结束，或最近 `withinMs`（默认 60s）内有真实调用。 */
export function getActiveProviders(withinMs = ACTIVE_WINDOW_MS) {
    const cutoff = Date.now() - withinMs;
    const out = new Set();
    for (const [provider, n] of inflightProviders) {
        if (n > 0) out.add(provider);
    }
    for (const [provider, at] of recentActiveProviders) {
        if (at >= cutoff) out.add(provider);
    }
    for (const [provider, at] of lastStartByProvider) {
        if (at >= cutoff) out.add(provider);
    }
    return out;
}

/** 最近 `withinMs`（默认 60 秒）内活跃过的渠道集合（兼容旧调用点）。 */
export function getRecentlyActiveProviders(withinMs = ACTIVE_WINDOW_MS) {
    return getActiveProviders(withinMs);
}
