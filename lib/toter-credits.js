/**
 * 肖恩AI（go.toter.me）余额读取与每日签到。
 *
 * ## 凭据与协议
 *
 * 凭据形态 `{ username, password, apiKey, apiBaseUrl }`。余额与签到都要**会话 cookie**
 *（`auth_token`），而凭据里不存 cookie（会话级、易过期）⇒ 每次用 password 重登拿
 * cookie（与 `toter-auth.js` 的续期同一条腿）。
 *
 * - 余额 `GET /api/auth/me` → quota / permanentQuota / dailyQuota；
 * - 签到 `POST /api/user/signin`，已签回 HTTP 400 +「今天已经签到过了」= 已签，不算失败。
 *
 * @module lib/toter-credits.js
 */
import { TOTER, TOTER_USER_AGENT, TOTER_REQUEST_TIMEOUT_MS } from './toter-product.js';
import { cookieValue } from './toter-cookie.js';

/**
 * 从 set-cookie 里取 auth_token。
 *
 * ⚠️ 走共享的 {@link cookieValue}：站点自 2026-11-27 起同一次登录下发
 * `xe_did` + `auth_token` **两个** cookie，`headers.get('set-cookie')` 会把它们
 * 拼成一个字符串 ⇒ 这里若只按 `';'` 取第一段，就永远拿到 `xe_did`、永远读不到
 * `auth_token`（真实故障：余额与签到一律报「登录成功但没有发会话」）。
 */
function cookieFrom(setCookie) {
  return cookieValue(setCookie, 'auth_token');
}

/** 解析凭据。 */
function parseToterCredential(value) {
  if (typeof value !== 'string' || value === '') return undefined;
  try {
    const parsed = JSON.parse(value);
    if (typeof parsed?.username !== 'string' || typeof parsed?.password !== 'string') return undefined;
    return parsed;
  }
  catch {
    return undefined;
  }
}

/** 带 cookie 的站点请求。 */
async function request(pathname, { method = 'GET', cookie, body, timeoutMs = TOTER_REQUEST_TIMEOUT_MS } = {}) {
  const headers = { 'user-agent': TOTER_USER_AGENT, accept: 'application/json' };
  if (cookie !== undefined && cookie !== '') headers.cookie = `auth_token=${cookie}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    const response = await fetch(`${TOTER.baseUrl}${pathname}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      redirect: 'error',
    });
    const setCookie = response.headers;
    let json = null;
    try { json = await response.json(); } catch { /* 非 JSON */ }
    return { status: response.status, setCookie, json };
  }
  finally {
    clearTimeout(timer);
  }
}

/** 用密码重登拿会话 cookie。 */
async function sessionFor(credential) {
  const result = await request('/api/auth/login', {
    method: 'POST',
    body: { username: credential.username, password: credential.password },
  });
  if (result.status !== 200 || result.json?.success !== true) {
    return { ok: false, error: String(result.json?.message ?? `HTTP ${result.status}`).slice(0, 160) };
  }
  const cookie = cookieFrom(result.setCookie);
  if (cookie === '') return { ok: false, error: '登录成功但没有发会话' };
  return { ok: true, cookie };
}

/**
 * 读余额（三档：总额 / 永久 / 每日）。
 *
 * 返回 `{ balance: {...} }` 或 `{ balance: null, error }`。
 */
export async function fetchToterBalanceDetailed(credential, product = TOTER, deps = {}) {
  const parsed = typeof credential === 'string' ? parseToterCredential(credential) : credential;
  if (parsed === undefined || parsed.username === undefined || parsed.password === undefined) {
    return { balance: null, error: '肖恩AI：凭据缺少账号密码，无法读余额' };
  }
  const session = await sessionFor(parsed);
  if (!session.ok) return { balance: null, error: `肖恩AI：登录失败（${session.error}）` };
  const me = await request('/api/auth/me', { cookie: session.cookie });
  if (me.status !== 200 || me.json?.success !== true) {
    return { balance: null, error: '肖恩AI：读取账号信息失败' };
  }
  const data = me.json.data ?? {};
  const quota = Number(data.quota ?? 0);
  const permanent = Number(data.permanentQuota ?? 0);
  const grantedDaily = Number(data.dailyQuota ?? 0);
  /* ⚠️⚠️⚠️ **肖恩的余额只有一个数字可信：`permanentQuota`**（用户 2026-12-04 定案）。

     ## 上游报文实测（5 个账号，同一次真读）

     | 账号 | `quota` | `permanentQuota` | `dailyQuota` |
     |---|---|---|---|
     | 2797… | 0 | 0 | 0 |
     | 3859… | 1600 | **0** | 1600 |
     | 5366… | 1639 | **39** | 1600 |
     | 3952… | 1448 | **48** | 1400 |
     | 3836… | 1046 | **46** | 1000 |

     `quota === permanentQuota + dailyQuota` 对每个号**逐字成立** ——
     这说明 `quota` 不是「实时余额」，而是拿两个字段**现算出来的和**。

     ## 为什么 `dailyQuota` 是死的
     用户原话：「那个剩余已领取额度它一直是不变的，除非我自己在网站上登上那个账号，
     它才会变成真实的值。」⇒ `dailyQuota` 只在网页端登录时被刷新，插件侧读到的是
     **发放额**，不随消耗下降。于是 `quota` 也跟着虚高：
     面板显示 1639，实际可用的只有 39。

     ## 与「最低 50 余额才能调一次」互相印证
     用户：「它里面的模型每调取一次，最低都要 50 余额」。
     上表四个可用号分别是 39 / 48 / 46 / 0 —— **全部低于 50** ⇒ 真测全部报「额度用尽」，
     与实情一致；而 `quota` 那一列（1639 / 1448 / 1046 / 1600）会让人以为明明有额度。

     ## ⇒ 采用的折算
     - `total` = `permanentQuota`：**真实剩余**。面板主数字、「额度用尽」判定都用它。
     - `daily` = 同一个值、`permanent` = 0：只为了让下游拆出**一个**桶
       （`buildAccountBalanceRecord` 的缺省分支按 `daily`/`permanent` 拆桶）。
       两个字段都填会显示成「每日 + 永久」两份，正是用户报的错形态。
     - `bucketKind: 'left'`：桶标签显式说「剩余」，不再叫「每日」或「永久」。
     - 到期时刻 = **当日 24:00**：用户明确要求「把它改成剩余额度的可用日期就是今日的吧
       —— 它每天领的额度只有当日有效」。这条也让 `toterExpiry` 走 `daily > 0 →
       nextUtc8DayStartMs()` 那条既有分支，不需要另加判据。

     ⚠️ 哪天上游把 `dailyQuota` 改成「实时剩余」，这里应当回退成
        `total = quota`、`daily = max(0, quota - permanent)`，并删掉 `bucketKind`。
        判据：`quota - permanentQuota` 与网页端显示的今日剩余一致。 */
  const total = Number.isFinite(permanent) ? Math.max(0, permanent) : 0;
  return {
    balance: {
      total,
      // ⚠️ 见上：`permanent` 留 0，`daily` 承载唯一那个桶，避免拆成两份。
      permanent: 0,
      daily: total,
      bucketKind: 'left',
      // 发放额单独留一份，供「今日发了多少」这类展示需要；不要拿它当余额。
      grantedDaily: Number.isFinite(grantedDaily) ? grantedDaily : 0,
      // 上游原始 `quota` 一并带出，便于排障时对照（不当余额用）。
      upstreamQuota: Number.isFinite(quota) ? quota : 0,
      isVip: data.isVip === true,
    },
  };
}

/** 重复签到只认整句成功态文案；失败报文里的「已签/已领」子串不算已领取。 */
const ALREADY_CLAIMED_TEXT = [
  /^(今天|今日)?已(经)?签到(过了|过的|过|了)?[。.!！]?$/i,
  /^(今天|今日)?已(经)?领取(过了|过的|过|了)?[。.!！]?$/i,
  /^already (checked in|claimed)( today)?[.!]?$/i,
];

/**
 * 每日签到。返回 `{ outcome: 'claimed'|'already'|'failed', message }`。
 */
export async function claimToterDailyCheckin(credential, entry, call = {}) {
  const parsed = typeof credential === 'string' ? parseToterCredential(credential) : credential;
  if (parsed === undefined || parsed.username === undefined || parsed.password === undefined) {
    return { outcome: 'failed', message: '肖恩AI：凭据缺少账号密码，无法签到' };
  }
  const session = await sessionFor(parsed);
  if (!session.ok) return { outcome: 'failed', message: `肖恩AI：登录失败（${session.error}）` };
  const result = await request(TOTER.signinPath, { method: 'POST', cookie: session.cookie });
  const message = String(result.json?.message ?? '').slice(0, 160);
  const errorCode = String(result.json?.errorCode ?? '');
  const okShape = result.status === 200 && result.json?.success === true && errorCode === '';
  if (okShape) {
    /**
     * ⚠️ **肖恩的签到响应里没有 `credit` 字段**（2026-11-23 实测）：
     * 真正的金额只写在文案里 —— `🎉 签到成功！获得 +1182 额度 (当日有效)`。
     * 不下发金额的后果有两个，用户都报障过：
     *   1. 明细账 `amount` 恒为 0 → 领取详情显示「0 分」；
     *   2. points-ledger 记 0 → 今日已领 / 总积分都不增加。
     * ⇒ 从文案里把 `+1182` 抠出来当金额。抠不到就**保持 undefined**
     *   （宁可不记金额，也不编一个数 —— 与「不可测 ≠ 0」同一条纪律）。
     */
    const gained = /\+\s*(\d+(?:\.\d+)?)\s*(?:额度|积分|分|点)/.exec(message);
    const amount = gained === null ? undefined : Number(gained[1]);
    return {
      outcome: 'claimed',
      message,
      ...(Number.isFinite(amount) && amount > 0 ? { credit: amount } : {}),
    };
  }
  // 明确业务码或整句重复成功文案才记 already，其余失败报文保留 failed 以便重试。
  if (errorCode === 'already_claimed' || ALREADY_CLAIMED_TEXT.some((pattern) => pattern.test(message))) {
    return { outcome: 'already', message };
  }
  if (result.status === 401 || result.status === 403) {
    return { outcome: 'failed', message: '肖恩AI：会话已失效，请重新登录' };
  }
  return { outcome: 'failed', message: message || `HTTP ${result.status}` };
}
