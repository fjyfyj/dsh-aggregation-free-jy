/**
 * 账号中枢接口的**形状层**：把插件内部的账号/渠道对象翻译成前端要的字段。
 *
 * ## 为什么要单独一层
 *
 * 前端（`lib/ui/zhishu.html`）按《接口对接规范》消费字段，插件内部的对象形状与之
 * 不同（`accountCount` vs `accounts`、`balance` vs `pts`…）。翻译只留这一份实现，
 * 装配层只做「取数据 + 调本文件」，避免两处各拼一次（本仓红线）。
 *
 * ## 诚实原则（用户 2026-11-20 定案：不许有假数据）
 *
 * - 账号级积分**插件里没有存**（余额只有渠道级快照）⇒ `pts` 给 0，`buckets` 给 `[]`，
 *   让前端显示空态，**绝不编一个数**；
 * - 账号状态由真实字段推导（`enabled` / `policyBlockedAtMs` / `modelRateLimits` 是否过期），
 *   推不出来就是 `ok`，不臆造错误原因；
 * - `reason.at` 只有在能取到真实时刻时才写，取不到就给空串。
 *
 * @module lib/ui-shape.js
 */

import { isValidResetAtMs } from './jet-hub-store.js';
import { isUtc8DayStart } from './model-queue.js';

/** 账号级错误码 → 前端「怎么修」按钮类型。 */
const FIX_BY_CODE = {
  AUTH_EXPIRED: 'relogin',
  AUTH_INVALID: 'relogin',
  RATE_LIMITED_429: 'retry',
  QUOTA_EMPTY: 'refill',
  BALANCE_EMPTY: 'refill',
  BANNED: 'manual',
  UPSTREAM_5XX: 'retry',
  CONFIG_MISSING: 'config',
  MANUAL_OFF: 'manual',
  UNKNOWN: 'retry',
};

/**
 * 这些原因只算 **`warn`**，不算 `err`。
 *
 * ⚠️ 用户 2026-12-03 报障：「它读取到 0，它有报一个错误，但是实际上确实是 0 余额了」。
 * 余额真的是 0（额度用尽）**不是账号坏了** —— 标成 `err` 会让人以为凭据失效、
 * 去重新登录，而实际只需要等重置或充值。故这两类只降级成 `warn`。
 */
const WARN_CODES = new Set(['QUOTA_EMPTY', 'BALANCE_EMPTY', 'RATE_LIMITED_429']);

/* ⚠️ `isUtc8DayStart` **不在本文件实现**：它与「余额恢复后该清哪些冻结」
   必须用同一个判据，故唯一实现在 `model-queue.js`（见那里的注释）。 */

/** 毫秒 → `YYYY-MM-DD HH:mm`（UTC+8，前端只做展示）。 */
export function formatStamp(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '';
  const t = new Date(n + 8 * 3600 * 1000);
  const p = (v) => String(v).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

/** 毫秒 → `YYYY-MM-DD`（UTC+8）。 */
export function formatDay(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '';
  const t = new Date(n + 8 * 3600 * 1000);
  const p = (v) => String(v).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
}

/** 造一条 reason（`fix` 由 code 查表，查不到按 retry）。 */
export function makeReason(code, msg, at) {
  const key = typeof code === 'string' && code !== '' ? code : 'UNKNOWN';
  return { code: key, msg: String(msg ?? ''), at: formatStamp(at), fix: FIX_BY_CODE[key] ?? 'retry' };
}

/**
 * 账号状态推导（`ok` / `warn` / `err` / `off`）。
 *
 * 顺序即优先级：**手动停用** > 手动记录的失败 > 上游封禁 > 限流中 > 正常。
 * 手动停用排第一是因为它是用户的显式意志，其余都是上游事实；两者同时存在时
 * 告诉用户「你停用了它」比「它被限流」更有用。
 *
 * @param pts **可选**：该账号当前余额（积分 / Token）。只影响**文案**，不影响状态。
 *   ⚠️ 为什么需要它（用户 2026-12-03）：「没额度 → 用不了模型」与「余额还有
 *   但这一个模型被限」是两件事。余额 > 0 时说「余额为 0」会自相矛盾
 *   （实测小力孩：面板显示 12 万 Token，文案却写「额度已用尽」）。
 */
export function accountStateOf(entry, now = Date.now(), pts) {
  if (entry === null || typeof entry !== 'object') return { st: 'off', reason: makeReason('MANUAL_OFF', '账号条目缺失', now) };
  if (entry.enabled === false) {
    return { st: 'off', reason: makeReason('MANUAL_OFF', entry.offManual === true ? '已手动停用' : '已停用', entry.panelOffAt ?? now) };
  }
  const recorded = entry.panelReason;
  if (recorded !== null && typeof recorded === 'object' && typeof recorded.code === 'string') {
    // ⚠️ 额度用尽 / 余额为 0 只算 `warn`：那不是账号坏了，别让用户去重新登录。
    return { st: WARN_CODES.has(recorded.code) ? 'warn' : 'err', reason: makeReason(recorded.code, recorded.msg, recorded.at) };
  }
  // 封禁字段与账号池/选号同源，并透出上游给出的真实封禁原因。
  if (isValidResetAtMs(entry.policyBlockedAtMs)) {
    return { st: 'err', reason: makeReason('BANNED', entry.policyBlockedMessage || '上游判定账号封禁', entry.policyBlockedAtMs) };
  }
  const limits = entry.modelRateLimits;
  if (limits !== null && typeof limits === 'object') {
    let soonest = 0;
    for (const resetAt of Object.values(limits)) {
      const ms = Number(resetAt);
      if (Number.isFinite(ms) && ms > now && (soonest === 0 || ms < soonest)) soonest = ms;
    }
    if (soonest !== 0) {
      /* ⚠️⚠️ **「额度用尽」不能说成「429 限流」**（用户 2026-12-03 报障）：
         「他们 0 余额不是限流了，不是某个模型限流了，是 0 余额用不了模型了。
           肖恩不会限流。它里面的模型每调取一次，最低都要 50 余额。」
         而 `modelRateLimits` 同时承载两种冻结（额度尽 ⇒ 次日 00:00；限流 ⇒ +1h），
         面板原先一律显示「上游返回 429，本小时配额已打满」—— 两处都说错。
         判据见 `isUtc8DayStart`。 */
      if (isUtc8DayStart(soonest)) {
        // ⚠️ 文案区分「账户真没余额」与「这个模型的额度用完了」——后者余额仍可能 > 0。
        const zero = Number.isFinite(Number(pts)) && Number(pts) <= 0;
        return {
          st: 'warn',
          reason: makeReason('QUOTA_EMPTY', zero
            ? '余额为 0：额度已用尽（不是限流），重置或充值后恢复'
            : '余额不足（不是限流）：剩余额度不足以再调一次，到点或充值后恢复', soonest),
        };
      }
      return { st: 'warn', reason: makeReason('RATE_LIMITED_429', '上游限流（该模型暂时受限），到点自动恢复', soonest) };
    }
  }
  return { st: 'ok', reason: null };
}

/** 最早到期那一批占全额的比例（给进度条用；无到期批次返回 0）。 */
export function nearestExpiringShare(buckets, total) {
  if (!Array.isArray(buckets) || total <= 0) return 0;
  let soonest = null;
  for (const b of buckets) {
    if (typeof b?.until !== 'string' || b.until === '') continue;
    if (soonest === null || b.until < soonest) soonest = b.until;
  }
  if (soonest === null) return 0;
  const sum = buckets.filter((b) => b.until === soonest).reduce((n, b) => n + Number(b.amount ?? 0), 0);
  return Math.min(total, Math.max(0, sum));
}

/**
 * 单个账号 → 前端形状。
 *
 * @param entry  账号池条目（`nickname` / `credentialRef` / `expiresAt` …）
 * @param opts.claimedByName  `Map<nickname, 今日已领积分>`（来自领取流水，没有就不给 clm）
 */
export function shapeAccount(entry, opts = {}) {
  const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
  // ⚠️ `pts` 必须在 `accountStateOf` 之前算出：状态文案要据它区分
  //    「余额真的是 0」与「余额还有、只是这个模型用完了」（见 accountStateOf 的注释）。
  const ptsForState = Number.isFinite(Number(opts.pts)) ? Number(opts.pts) : undefined;
  let state = accountStateOf(entry, now, ptsForState);
  /**
   * **读到余额为 0 ⇒ 显示「额度已用尽」**（用户 2026-12-07 报障）。
   *
   * 用户原话：「那个魔塔的积分都为 0 了，它为什么不显示积分余额用尽呢？应该是忘加了吧」。
   *
   * ## 为什么原来不显示
   *
   * `accountStateOf` 只在三种情况下非 `ok`：手动停用 / 记录下来的 `panelReason` /
   * 封禁或限流标记。而**「余额读回来就是 0」不属于任何一种** ——
   * 于是账号卡是绿的、积分写着 0，却没有任何一句「用尽了」。
   *
   * `panelReason` 那条路只在**手动重测**时写（`accountRetest`），日常刷新不走它。
   *
   * ## ⚠️ 必须区分「读到 0」与「读不到」
   *
   * 只有 `opts.balanceKnown === true`（装配层确实拿到了一次读数）才降到 `warn`。
   * 读不到读数的渠道（LobsterAI / OpenCode / MonkeyCode 国际站——它们的
   * `balanceOfAccount` 返回 `undefined`，账号卡本来就显示空态）**不能**被标成
   * 「用尽」：那是两件完全不同的事，冤枉它们会把人引去充值。
   *
   * ## ⚠️ 只降级成 `warn`，不是 `err`
   *
   * 与 `WARN_CODES` 的既有口径一致（用户 2026-12-03 定案）：余额 0 **不是账号坏了**，
   * 不该让人去重新登录 —— 该做的是等重置或充值。
   */
  if (state.st === 'ok' && opts.balanceKnown === true
      && Number.isFinite(ptsForState) && ptsForState <= 0) {
    state = {
      st: 'warn',
      reason: makeReason('QUOTA_EMPTY', '余额为 0：额度已用尽（不是限流），重置或充值后恢复'),
    };
  }
  const id = String(entry?.id ?? '');
  const name = String(entry?.nickname ?? '') || id;
  const claimedRaw = opts.claimedByName?.get?.(name) ?? opts.claimedByName?.get?.(id) ?? 0;
  // 领取流水现在给的是 `{ amount, done }`；旧的纯数字形态继续支持。
  const claimedAmount = typeof claimedRaw === 'object' && claimedRaw !== null
    ? Number(claimedRaw.amount ?? 0) : Number(claimedRaw);
  const claimedDone = typeof claimedRaw === 'object' && claimedRaw !== null
    ? claimedRaw.done === true : claimedAmount > 0;
  const claimStatus = typeof claimedRaw === 'object' && claimedRaw !== null && typeof claimedRaw.status === 'string'
    ? claimedRaw.status : (claimedAmount > 0 ? 'ok' : null);
  // 账号级余额来自装配层的缓存（`GET /channels` 顺手回填），查不到就是 0 + 空桶：
  // 显示空态，绝不编数（用户 2026-11-20 定案）。
  const pts = Number.isFinite(Number(opts.pts)) ? Number(opts.pts) : 0;
  const buckets = Array.isArray(opts.buckets) ? opts.buckets : [];
  const bucketSum = buckets.reduce((n, b) => n + Number(b?.amount ?? 0), 0);
  return {
    id,
    name,
    cred: String(entry?.credentialRef ?? ''),
    st: state.st,
    pts,
    exp: formatDay(entry?.expiresAt),
    // 进度条百分比：有余额包就按「最早到期那批」占全额的比例，没有就 0。
    pct: bucketSum > 0 ? Math.min(100, Math.max(0, Math.round(((bucketSum - nearestExpiringShare(buckets, bucketSum)) / bucketSum) * 100))) : 0,
    buckets,
    bench: entry?.bench === true,
    benchAt: Number.isFinite(Number(entry?.benchAt)) && Number(entry?.benchAt) > 0 ? Number(entry.benchAt) : null,
    offManual: entry?.offManual === true,
    clm: Number.isFinite(claimedAmount) ? claimedAmount : 0,
    // 今天确实领过（含「上游说已签到、但没给金额」的那种）⇒ 前端显示「已领取」而不是「未领取」
    claimedToday: claimedDone,
    // 今日领取的真实结局：ok / already / inactive / failed / null（没跑过）
    claimStatus,
    // 领取失败/无可领时的**具体原因**（后端明细里的 note，可能缺席）
    ...(typeof claimedRaw === 'object' && claimedRaw !== null && typeof claimedRaw.note === 'string' && claimedRaw.note !== ''
      ? { claimNote: claimedRaw.note } : {}),
    ...(state.reason === null ? {} : { reason: state.reason }),
    /* ⚠️⚠️ **必须带上 `modelRateLimits`**（用户 2026-11-30 报障）：
       「限流详情不见了，看不到具体是哪个模型在限流。」
       原 `shapeAccount` 漏了这个字段 ⇒ API 不返回 ⇒ 前端 `accCard` 里
       `a.modelRateLimits` 是 `undefined` ⇒ `limitDetailHtml` 返回空 ⇒ 展开后看不到。
       ⚠️ 只在有未过期标记时才带（空对象不返回，避免无谓的字段膨胀）。 */
    ...(Object.keys(entry?.modelRateLimits ?? {}).some((m) => {
      const v = entry.modelRateLimits[m];
      return typeof v === 'number' && v > now;
    }) ? { modelRateLimits: entry.modelRateLimits } : {}),
  };
}

/**
 * 渠道级账号计数（`ok/warn/err/off`），入参是账号池条目数组。
 *
 * @param opts.balanceOf 可选：`(entry) => number | undefined`，返回该账号**已知**的余额
 *   （读不到就返回 `undefined`）。给了它就与账号卡**同一判定**（读到 0 ⇒ `warn`），
 *   否则渠道卡上的「需注意」个数会比点进去看到的少 —— 同一个数字两处不一致，
 *   正是本仓库反复修的「口径写两份」。
 */
export function countAccountStates(entries, now = Date.now(), opts = {}) {
  const out = { accounts: 0, ok: 0, warn: 0, err: 0, off: 0, bench: 0 };
  const balanceOf = typeof opts?.balanceOf === 'function' ? opts.balanceOf : null;
  for (const entry of Array.isArray(entries) ? entries : []) {
    out.accounts += 1;
    const known = balanceOf === null ? undefined : balanceOf(entry);
    const { st } = (() => {
      const raw = accountStateOf(entry, now, known);
      /* ⚠️ 与 `shapeAccount` 的「读到余额 0 ⇒ warn」**同一判据**（见那里的长注释）：
         渠道卡上的「需注意 N 个」必须和点进去看到的账号卡一致。 */
      if (raw.st === 'ok' && Number.isFinite(Number(known)) && Number(known) <= 0) {
        return { st: 'warn' };
      }
      return raw;
    })();
    if (st === 'ok') out.ok += 1;
    else if (st === 'warn') out.warn += 1;
    else if (st === 'err') out.err += 1;
    else out.off += 1;
    if (entry?.bench === true) out.bench += 1;
  }
  return out;
}

/** 渠道对象的基础形状（`/channels` 与 `/stats/overview` 共用同一条口径）。 */
export function shapeChannelBase({ id, name, on, unit, pts, tk }) {
  return {
    id: String(id),
    name: String(name ?? id),
    on: on !== false,
    unit: typeof unit === 'string' && ['pts', 'tok', 'money'].includes(unit) ? unit : 'pts',
    tk: Number.isFinite(Number(tk)) ? Number(tk) : 0,
    pts: Number.isFinite(Number(pts)) ? Number(pts) : 0,
  };
}

/** 前端的渠道选项开关默认值（`opts` 不可缺，缺了前端按这个渲染）。 */
export const DEFAULT_CHANNEL_OPTS = Object.freeze({ hdr: true, skip: true, strict: false });

/** 补齐 `opts`：只认真正的布尔，缺省回落默认值。 */
export function shapeChannelOpts(raw) {
  const row = raw !== null && typeof raw === 'object' ? raw : {};
  return {
    hdr: typeof row.hdr === 'boolean' ? row.hdr : DEFAULT_CHANNEL_OPTS.hdr,
    skip: typeof row.skip === 'boolean' ? row.skip : DEFAULT_CHANNEL_OPTS.skip,
    strict: typeof row.strict === 'boolean' ? row.strict : DEFAULT_CHANNEL_OPTS.strict,
  };
}

/** CSV 单元格转义（含逗号/引号/换行时加引号并翻倍内部引号）。 */
export function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 二维数组 → CSV 文本（不带 BOM，BOM 由服务端加）。 */
export function toCsv(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => (Array.isArray(row) ? row : []).map(csvCell).join(',')).join('\r\n');
}
