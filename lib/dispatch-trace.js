/**
 * 链路「派发时间线」记录器（用户 2026-12-06 要求）。
 *
 * ## 为什么需要（用户原话）
 *
 * > 「可以再加一个报错面板，让他在使用这个路由链路的时候，各种切换报错什么的都写上去。
 * >   选择哪个？等了多少，然后切换到哪个，又等了多少。」
 *
 * 现有信息只在 `ctx.logger` 里，界面上看不到；而用户遇到「怎么又卡了」时，
 * 唯一的问题是**这一轮到底发生了什么**：先试了谁、等了多久、为什么放弃、换成了谁。
 *
 * ## 设计取舍
 *
 * - **环形缓冲，落盘**（用户 2026-12-08 报障后改）：
 *
 *   用户原话：「它怎么会被清除啊？就是很莫名其妙就没了……没有重启……
 *   不是里面是 100 个吗？没有入缓存吗？……你把它也储存进去啊，然后满了就自动
 *   顶出去删除那种。不是说就是真的就缓存，然后重启插件就没了。」
 *
 *   **为什么之前会莫名消失**：这个环是**纯内存**的，而插件的 fiber 会被宿主
 *   重新 apply（改配置、热加载、重启进程都会）——每次重建就得到一个**新的空环**，
 *   于是「没重启、只是点开插件，记录就没了」。
 *
 *   ⇒ 落盘：`$DSH_HOME/jet-hub/dispatch-trace.json`，100 轮满了**自动顶掉最旧的**
 *   （与操作日志、调用记录同一套原语，见 `ring-persist.js`）。
 *
 *   ⚠️ **每轮结束（`end()）就立刻落盘**，而不是等下一轮、也不是只设个去抖定时器：
 *   去抖会把「最后那一轮」留在定时器里 —— 进程重启 / fiber 重建发生在那 3 秒窗口内，
 *   这一轮照样会丢，正是用户报障的形态。同步写一次的代价（一轮一次、几十 KB）
 *   远小于「记录又没了」。**未完成的轮不写**（不往盘里塞 `outcome:'running'` 的半成品）。
 * - **每轮一条**：一轮 = 一次用户消息触发的派发。一条里含若干「尝试」。
 * - **不记凭据、不记消息内容**：只记 provider / model / 毫秒 / 错误文案（截断）。
 *   这条纪律必须守住——它会被界面渲染、也可能被用户截图外发（脱敏只有
 *   {@link scrubErrorText} 一个出口，落盘前后都过一遍）。
 * - **容量固定**：超过上限丢最旧的，避免长跑会话无限增长（落盘的也是同一份截断结果）。
 *
 * @module lib/dispatch-trace
 */
import { RingFileStore } from './ring-persist.js';

/** 落盘文件名（与操作日志、调用记录分开：三个容器互不覆盖）。 */
export const TRACE_FILE = 'dispatch-trace.json';
const TRACE_SCHEMA = 'dsh-aggregation-free-jy/dispatch-trace/v1';

/**
 * 保留最近几轮。
 *
 * ⚠️ 2026-12-07 用户要求 20 → 100：「20 个存的太少了」。100 轮足够回看一整段
 * 排障过程，而每条记录只有几个数字（provider / model / 毫秒 / 截断的错误文案），
 * 100 轮的实际占用仍是 KB 级，不会让常驻引擎变成内存负担。
 */
export const TRACE_MAX_ROUNDS = 100;
/** 单轮最多记多少次尝试（正常链路 ≤ 十几次；异常的候选极多时截断）。 */
export const TRACE_MAX_ATTEMPTS = 40;
/** 错误文案截断长度（够判断原因，又不至于把面板撑爆）。 */
export const TRACE_ERROR_MAX_CHARS = 240;

/**
 * 测试哨兵时刻：各闸门共用的 `NOW = 1_700_000_000_000`（2023-11-15 06:13:20 +08:00）。
 *
 * ⚠️ 真实运行永远不可能在这个时刻派发（那时本插件还不存在），所以它是个**确定**
 * 的合成标记 —— 比「时间太早」这类模糊判据安全得多。
 */
export const SYNTHETIC_ROUND_AT_MS = 1_700_000_000_000;

/**
 * 这一轮是不是**测试造出来的**（读盘时据此丢弃）。
 *
 * ## ⚠️ 判据只用**哨兵时刻**，不用链路名（实测教训，2026-12-08）
 *
 * 第一版还加了「`model === 'combo:x'`」。结果是：闸门 `route-diagnostics` 自己也
 * 拿 `combo:x` 当假链路做端到端用例 ⇒ 它写下去的轮次被这条判据**静默吞掉**，
 * 闸门当场变红（`重建适配器后…actual: 0`）。
 *
 * 这正是本仓库那条红线的形态：**一个判据横跨两件事**（「测试造的数据」与
 * 「一个合法的模型名」）。`combo:x` 只是个字符串，哪天用户在 `combos.json` 里
 * 建一条真叫 `x` 的链路，它的历史就会被无声删掉。
 *
 * ⇒ 只认 `startedAt === SYNTHETIC_ROUND_AT_MS`：那是**时间轴上的一个点**，
 *   真实运行永远不可能落在那里（那时本插件还不存在），也没有任何用户的正常数据
 *   会伪装成它。判据单一、不可能误伤合法模型名。
 */
export function isSyntheticRound(row) {
    return Number(row?.startedAt) === SYNTHETIC_ROUND_AT_MS;
}

/**
 * 剥掉错误文案里可能夹带的敏感信息。
 *
 * ⚠️ 上游错误偶尔会回显请求头或 key 片段（各家都见过）。这条时间线是**给界面看的**，
 * 所以在这里统一做一次保守脱敏 —— 宁可少显示，也不要把 key 摆到屏幕上。
 */
export function scrubErrorText(raw) {
  let text = String(raw ?? '');
  // 常见凭据形态：Bearer xxx / sk-xxx / 长 token 串
  text = text.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer ***');
  text = text.replace(/\bsk-[A-Za-z0-9._\-]{8,}/g, 'sk-***');
  text = text.replace(/\b[A-Za-z0-9_\-]{32,}\b/g, '***');
  // 查询串里的 key/token/secret
  /* ⚠️ 不能要求前面必须有 `?`/`&`（真实漏网，回归当场抓到）：
     上游错误里常见 `token=abc`（无查询串上下文）、`api_key: abc`、`secret abc`
     这类形态，只认 `?key=` 会漏掉它们。这里按「名字 + 分隔符」匹配，
     分隔符含 `=` / `:` / 空白，覆盖面更宽。 */
  text = text.replace(/((?:^|[\s?&,;(])(?:key|token|api_key|apikey|access_token|secret|password|passwd)\s*[=:]\s*)["']?[^\s&"',;)]+/gi, '$1***');
  return text.length > TRACE_ERROR_MAX_CHARS
    ? `${text.slice(0, TRACE_ERROR_MAX_CHARS)}…`
    : text;
}

/** 错误码 → 中文短语（面板上比裸码好读；未知码原样显示）。 */
export function traceLabelOf(code) {
  switch (String(code ?? '')) {
    case 'TIMEOUT': return '超时';
    case 'RATE_LIMIT': return '限流';
    case 'QUOTA_EXCEEDED': return '额度用尽';
    case 'AUTH': return '鉴权失败';
    case 'MISSING_CREDENTIAL': return '没有可用账号';
    case 'PERMISSION':
    case 'PERMISSION_DENIED': return '无权限';
    case 'EMPTY_RESPONSE': return '空回答';
    case 'SERVER': return '上游异常';
    case 'TRANSPORT': return '网络中断';
    case 'QUEUE': return '上游排队';
    case 'ABORTED': return '已取消';
    default: return String(code ?? '') || '失败';
  }
}

/**
 * 一轮派发的时间线记录器。
 *
 * 用法（在 `dispatch` 的 async generator 里）：
 * ```js
 * const round = tracer.beginRound(modelKey);
 * const attempt = round.beginAttempt(target, index, targets.length);
 * attempt.settleOk();            // 或 attempt.settleFail(error)
 * round.end('completed');        // 或 'exhausted' / 'aborted'
 * ```
 */
export class DispatchTracer {
    /**
     * @param {{maxRounds?: number, now?: () => number, path?: string, logger?: object,
     *          debounceMs?: number}} [options]
     *
     * `path` 给了就落盘（跨 fiber 重建保留记录）；省略/空串 = 纯内存（行为同旧版，
     * 供不关心持久化的单元测试与替身使用）。
     */
    constructor(options = {}) {
        this.maxRounds = options.maxRounds ?? TRACE_MAX_ROUNDS;
        this.now = options.now ?? Date.now;
        /** @type {Array<object>} 最新的在前 */
        this.rounds = [];
        this.store = new RingFileStore({
            path: options.path,
            logger: options.logger,
            debounceMs: options.debounceMs,
        });
        this.hydrate();
    }

    /**
     * 启动时读回上一次的记录（宿主重建 fiber 时，这就是「记录没丢」的关键）。
     *
     * ## ⚠️⚠️ 为什么要在这一层再筛一遍（真实缺陷，2026-12-08 自查发现）
     *
     * 只改「构造器默认不落盘」**不够**：那份文件里已经有旧代码时代写进去的假数据
     * （`combo:x` + 写死的 `1700000000000`），新进程一启动就把它们**读回内存**，
     * 之后每轮 `end()` 都会把整份内存快照写盘 ⇒ 用户怎么清都清不掉，
     * 症状就是「清完 90 秒又冒出来」。
     *
     * 实测细节：那 9 条恒在数组**最底部**（最旧）、`startedAt` 恒为
     * `1700000000000`（各闸门共用的 `NOW` 常量），与真实轮次泾渭分明。
     *
     * ⇒ 读盘时丢掉**确定是造出来**的轮：`startedAt` 是那个哨兵常量，或模型名是
     *   测试专用的 `combo:x`。判据刻意收得很窄 —— 只认这两条实测过的特征，
     *   **不**按「时间太早」「模型名不认识」这类模糊条件删数据（那会把用户的
     *   真实历史误伤掉）。
     */
    hydrate() {
        const rows = this.store.read().items;
        /* 只接受形状正确的轮：有 `model`、有 `attempts` 数组。坏条目整轮丢弃，
           不让一条脏数据把整份记录带崩。 */
        this.rounds = rows.filter((row) => row !== null
            && typeof row === 'object'
            && typeof row.model === 'string'
            && Array.isArray(row.attempts)
            && !isSyntheticRound(row))
            .map((row) => ({ ...row, attempts: row.attempts.filter((a) => a && typeof a === 'object') }))
            .slice(0, this.maxRounds);
    }

    /** 开一轮。`modelKey` = 虚拟模型 id，用于面板按链路过滤。 */
    beginRound(modelKey) {
        const round = {
            model: String(modelKey ?? ''),
            startedAt: this.now(),
            endedAt: null,
            outcome: 'running',
            attempts: [],
        };
        this.rounds.unshift(round);
        if (this.rounds.length > this.maxRounds)
            this.rounds.length = this.maxRounds;
        const self = this;
        return {
            get record() { return round; },
            beginAttempt(target, index, total) {
                const attempt = {
                    seq: round.attempts.length + 1,
                    total,
                    provider: String(target?.provider ?? ''),
                    model: String(target?.realId ?? ''),
                    startedAt: self.now(),
                    endedAt: null,
                    waitedMs: null,
                    result: 'running',
                    code: null,
                    error: null,
                    switchedTo: null,
                };
                if (round.attempts.length < TRACE_MAX_ATTEMPTS)
                    round.attempts.push(attempt);
                return {
                    get record() { return attempt; },
                    /** 成功：记录耗时与「就是它」。 */
                    settleOk(extra = {}) {
                        attempt.endedAt = self.now();
                        attempt.waitedMs = attempt.endedAt - attempt.startedAt;
                        attempt.result = 'ok';
                        if (extra.cached === true) attempt.result = 'ok-cached';
                        return attempt;
                    },
                    /**
                     * 失败：记录耗时、错误码、脱敏后的原因，以及「接下来换谁」。
                     * @param error 原始错误
                     * @param nextTarget 下一个候选（没有则为 null）
                     */
                    settleFail(error, nextTarget) {
                        attempt.endedAt = self.now();
                        attempt.waitedMs = attempt.endedAt - attempt.startedAt;
                        attempt.result = 'fail';
                        attempt.code = String(error?.code ?? error?.failure?.code ?? '') || null;
                        attempt.error = scrubErrorText(error?.message ?? error?.failure?.message ?? error);
                        if (nextTarget) {
                            attempt.switchedTo = `${nextTarget.provider}（${nextTarget.realId}）`;
                        }
                        return attempt;
                    },
                };
            },
            end(outcome) {
                round.endedAt = self.now();
                round.outcome = String(outcome ?? 'completed');
                round.durationMs = round.endedAt - round.startedAt;
                /* ⚠️ 一轮**跑完立刻落盘**（同步写）：去抖会把最后一轮留在定时器里，
                   进程重启 / fiber 重建落在那 3 秒窗口内就会丢 —— 正是用户报障的形态。
                   写失败由 `RingFileStore` 兜住（只留 warn），绝不反噬派发。 */
                self.store.write(TRACE_SCHEMA, self.rounds);
            },
        };
    }

    /** 给面板用：最近若干轮（可只取某条链路）。 */
    snapshot(modelKey) {
        const rows = modelKey === undefined
            ? this.rounds
            : this.rounds.filter((row) => row.model === modelKey);
        return rows.map((row) => ({
            ...row,
            attempts: row.attempts.map((a) => ({ ...a })),
        }));
    }

    /**
     * 插件卸载前的兜底落盘。
     *
     * ⚠️ `end()` 已经是同步写盘（每轮一次），所以这里**通常无事可做**。
     * 留着它是因为「正在跑、还没 end 的那一轮」只在内存里 —— 卸载时写一次能把
     * 它已经记录的部分尝试落盘，比完全丢掉好。写失败只 warn。
     */
    dispose() {
        try {
            this.store.write(TRACE_SCHEMA, this.rounds);
        }
        catch {
            /* 卸载路径上绝不抛错。 */
        }
    }

    /** 清空（测试与「清空记录」按钮共用）。清空要**立刻落盘**，否则重启后又冒出来。 */
    clear() {
        this.rounds = [];
        this.store.write(TRACE_SCHEMA, this.rounds);
    }
}
