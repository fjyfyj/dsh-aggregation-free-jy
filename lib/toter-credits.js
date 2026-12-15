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

/**
 * **会话 cookie 的进程内缓存**（键 = 用户名）。
 *
 * ## ⚠️⚠️ 为什么必须有（用户 2026-12-07 报障：「我不用的时候它一直在打上游」
 * + 「有账号被检测出插件异常」）
 *
 * 原实现**每次读余额都重新登录一遍**（`sessionFor` 无条件打 `POST /api/auth/login`），
 * 而余额刷新器原先**每 60 秒对每个账号刷一次**（现为 `BALANCE_REFRESH_PERIOD_MS` = 10 分钟）。
 * 本机 5 个肖恩账号 ⇒ **每分钟 5 次登录**、一天 7200 次。
 * 上游的回应就是日志里那句：
 *
 * ```
 * 肖恩AI：登录失败（登录尝试次数过多，请 1 分钟后重试）
 * ```
 *
 * 这就是「账号被检测出异常」的来源 —— 是**我们的刷新节奏**触发的风控，
 * 不是账号本身有问题。
 *
 * ## 缓存策略
 *
 * - 命中就直接用 cookie 读 `/api/auth/me`，**不再登录**；
 * - cookie 失效（`/api/auth/me` 回 401/403 或 success≠true）⇒ 清掉缓存重登一次；
 * - TTL 30 分钟（会话本身远长于此，但留一个上界避免真的过期后一直用死 cookie）。
 *
 * ⚠️ **只缓存 cookie，不缓存余额**：余额每次都要真读（用户明确要求余额要新鲜）。
 * ⚠️ 键用**用户名**：同一账号重复登录才会被合并；不同账号互不影响。
 */
const SESSION_TTL_MS = 30 * 60_000;
const sessionCache = new Map();

/**
 * **被上游限流后的退避表**（2026-12-10 补，键 = 用户名）。
 *
 * ## 为什么需要
 *
 * 用户报障（日志实拍，6 条）：
 * ```
 * 肖恩AI：登录失败（登录尝试次数过多，请 1 分钟后重试）
 * ```
 * 登录太频繁的根因早就修了（cookie 缓存 + 10 分钟刷新间隔），
 * 但**被限流之后没有任何退避**：`sessionForCached` 失败就清缓存，
 * 10 分钟后的下一轮刷新**立刻又去登录**；若上游还没解封，就再撞一次。
 * 结果是这个账号的余额**长期读不出来**，而每次失败又都在加重风控。
 *
 * ## 策略
 *
 * - 登录失败且文案命中「尝试次数过多 / 频繁 / 稍后重试」⇒ 记下 `until`；
 * - `until` 之前**直接返回失败、一个请求都不发**（不登录、不读余额）；
 * - 上游自己会给「请 N 分钟后重试」⇒ 优先采用它给的时间（+10 秒余量）；
 *   文案里没有分钟数时用 {@link LOGIN_LIMIT_DEFAULT_BACKOFF_MS}；
 * - 最长不超过 {@link LOGIN_LIMIT_MAX_BACKOFF_MS}，防止一个坏文案把账号永久锁死；
 * - 一旦某次登录成功，**立刻清掉该账号的退避记录**。
 *
 * ⚠️ 只影响**读余额**这条路径；真正调用模型走的是另一套（`toter.js`），不受这里影响。
 */
const LOGIN_LIMIT_DEFAULT_BACKOFF_MS = 5 * 60_000;
const LOGIN_LIMIT_MAX_BACKOFF_MS = 60 * 60_000;
const loginBackoff = new Map();

/** 从上游文案里读「请 N 分钟后重试」；读不到返回 undefined。 */
function retryAfterMsOf(message) {
    const text = String(message ?? '');
    if (!/尝试次数过多|登录过于频繁|请稍后重试|请 \d+ 分钟后重试/.test(text)) return undefined;
    const m = /(\d+)\s*分钟/.exec(text);
    if (m !== null) {
        const minutes = Number(m[1]);
        if (Number.isFinite(minutes) && minutes > 0 && minutes <= 120) return minutes * 60_000;
    }
    /* 文案说「稍后」但没给时长（实测上游两种都出现过）⇒ 用默认值。 */
    return /稍后重试/.test(text) ? LOGIN_LIMIT_DEFAULT_BACKOFF_MS : undefined;
}

/** 该账号现在是否还在退避期内。 */
function loginBackoffRemaining(key) {
    const row = loginBackoff.get(key);
    if (row === undefined) return 0;
    const left = row.until - Date.now();
    if (left <= 0) { loginBackoff.delete(key); return 0; }
    return left;
}

/**
 * 记一次限流退避；**不是限流就返回 `undefined`**（调用方据此决定要不要算限流）。
 *
 * ⚠️ 这个区分很重要：密码错 / 网络断 / 服务端 5xx 都**不该**退避 ——
 * 它们重试很快就能好，退避只会让余额白白晚 5 分钟才显示。
 */
function noteLoginLimited(key, message) {
    const limited = retryAfterMsOf(message);
    /* `retryAfterMsOf` 命中「稍后重试」这类文案时返回默认值，未命中返回 undefined。
       两条分支都表示「上游在说我们太频繁」，才值得退避。 */
    const text = String(message ?? '');
    const isLimited = limited !== undefined
        || /尝试次数过多|登录过于频繁/.test(text);
    if (!isLimited) return undefined;
    const wait = Math.min(limited ?? LOGIN_LIMIT_DEFAULT_BACKOFF_MS, LOGIN_LIMIT_MAX_BACKOFF_MS);
    /* ⚠️ +10 秒余量：上游说「1 分钟后重试」，准点再打仍可能落在窗口边界上。 */
    loginBackoff.set(key, { until: Date.now() + wait + 10_000 });
    return wait;
}

/** 取一个可用的会话 cookie：缓存命中就直接用，否则登录一次并缓存。 */
async function sessionForCached(credential, { forceRelogin = false } = {}) {
  const key = String(credential?.username ?? '');
  const hit = sessionCache.get(key);
  if (forceRelogin !== true && hit !== undefined && Date.now() - hit.at < SESSION_TTL_MS) {
    return { ok: true, cookie: hit.cookie, cached: true };
  }
  /* ⚠️ 退避期内**一个请求都不发**：连登录都不试。
     否则「被限流 → 10 分钟后硬闯 → 又被限流」会一直循环，账号余额永远读不出来，
     而且每轮都在加重上游风控（用户 2026-12-10 报障）。 */
  const waitMs = loginBackoffRemaining(key);
  if (waitMs > 0) {
    return {
      ok: false,
      error: `还在限流退避中（约 ${Math.ceil(waitMs / 60_000)} 分钟后重试）`,
      rateLimited: true,
    };
  }
  const session = await sessionFor(credential);
  if (session.ok) {
    sessionCache.set(key, { cookie: session.cookie, at: Date.now() });
    loginBackoff.delete(key);   // 登录成功 ⇒ 立刻解除退避
  }
  else {
    sessionCache.delete(key);
    /* 只有「被限流」才退避；密码错、网络断这类不该退避（重试很快就能好）。 */
    const waited = noteLoginLimited(key, session.error);
    if (waited !== undefined) return { ...session, rateLimited: true, waitMs: waited };
  }
  return session;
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
  const session = await sessionForCached(parsed);
  if (!session.ok) return { balance: null, error: `肖恩AI：登录失败（${session.error}）` };
  let me = await request('/api/auth/me', { cookie: session.cookie });
  /* cookie 可能已失效（会话被上游清掉）：**清缓存重登一次**，而不是直接判失败。
     这既是正确性（一次过期不该变成「读数失败」），也避免下一次刷新又白打一枪。 */
  if (me.status === 401 || me.status === 403 || me.json?.success !== true) {
    if (session.cached === true) {
      const relogin = await sessionForCached(parsed, { forceRelogin: true });
      if (relogin.ok) me = await request('/api/auth/me', { cookie: relogin.cookie });
    }
  }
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
  /* ⚠️ 签到也走**会话缓存**（与读余额同一条）：否则签到与余额各登一次，
     同一分钟里对上游打两次 login —— 正是风控最容易命中的形态。 */
  const session = await sessionForCached(parsed);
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
