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
  /* ⚠️⚠️ **`dailyQuota` 是「今天发了多少」，不是「今天还剩多少」**（用户 2026-12-03 报障）。

     用户原话：「他们有显示那个永久额度和今日额度，但是那个永久额度才是现在剩余的
     额度，而那个今日额度已经被耗光了，但是它还显示在那里。」

     实测口径（今日实测报文）：`quota === permanentQuota + dailyQuota` 恒成立 ——
     那是「今日额度**一分没用**」时的巧合。今日额度被烧掉之后，`quota` 会下降而
     `permanentQuota` 不动、`dailyQuota` **仍报发放额** ⇒ 直接把 `dailyQuota`
     当余额显示，就会展示一笔**已经不存在**的额度（面板上的「今日 1400」）。

     ⇒ 真正的「今日剩余」只能由 `quota - permanentQuota` 导出（下限 0）。
       这与「先烧每日、再烧永久」的上游扣费顺序一致。
     ⚠️ `total` 仍取 `quota`（真实剩余总额），**不**用 `permanent + daily` 重算 ——
        重算会凭空多出已消耗的每日额度。 */
  const total = Number.isFinite(quota) ? quota : 0;
  const perm = Number.isFinite(permanent) ? permanent : 0;
  const dailyLeft = Math.max(0, total - perm);
  return {
    balance: {
      total,
      permanent: perm,
      // ⚠️ 这里的 `daily` 是**剩余**日额度（下游 `buildAccountBalanceRecord` 直接当桶用）。
      daily: dailyLeft,
      // 发放额单独留一份，供「今日发了多少」这类展示需要；不要拿它当余额。
      grantedDaily: Number.isFinite(grantedDaily) ? grantedDaily : 0,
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
