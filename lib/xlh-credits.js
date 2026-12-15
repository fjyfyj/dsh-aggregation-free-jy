/**
 * 小力孩AI（www.ygxnhzy.cn）额度监控。
 *
 * **无每日签到**（免费额度 00:00 北京时间自动刷新），只读今日剩余额度。
 *
 * @module lib/xlh-credits.js
 */
import { XLH, XLH_USER_AGENT, XLH_REQUEST_TIMEOUT_MS } from './xlh-product.js';

/** 解析凭据。 */
function parseXlhCredential(value) {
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

/** 从响应取 token。 */
function tokenOf(json) {
  return String(json?.token ?? json?.access_token ?? json?.data?.token ?? '').trim();
}

/**
 * **登录态 token 缓存**（2026-12-01 用户要求「能登录就直接用，别逼人贴 key」）。
 *
 * ⚠️ 为什么需要：小力孩的推理凭据本应是「用户粘贴的 apiKey」，但**上游同时也接受
 * 登录态 token**（实测 2026-12-01：拿 `/api/user/login` 下发的 token 当 `Bearer`
 * 调 `/v1/chat/completions` ⇒ **HTTP 200，模型真实返回内容**）。
 * 而 `slots()` 原实现只认 `apiKey`，为空就**静默把该账号剔出候选池**
 * ⇒ 「账号额度满、却一直报别的账号的错」这种怪现象。
 *
 * ⇒ 这里提供「按需登录拿 token」的共用入口，供 `slots()` 在 `apiKey` 缺失时兜底。
 *
 * ## 缓存
 * 键 = `username`；值 = `{ token, at }`。TTL **10 分钟**：
 * - 够长 ⇒ 不会每请求都登录一次（登录是一次额外往返）；
 * - 够短 ⇒ token 失效后最多 10 分钟自愈。
 * ⚠️ 失效（401）时**立即清除该条**，下次重新登录（见 `xlhLoginToken` 的 401 处理）。
 */
const XLH_TOKEN_TTL_MS = 10 * 60_000;
/** @type {Map<string, { token: string, at: number }>} */
const xlhTokenCache = new Map();

/** 供测试清缓存用。 */
export function clearXlhTokenCache() {
  xlhTokenCache.clear();
}

/**
 * 用手机号密码登录，拿到登录态 token（**推理凭据**）。
 *
 * @param credential - `{ username, password }`（或它的 JSON 字符串）
 * @returns 失败返回 `undefined`；成功返回 token 字符串
 */
export async function xlhLoginToken(credential, product = XLH, deps = {}) {
  const parsed = typeof credential === 'string' ? parseXlhCredential(credential) : credential;
  if (parsed === undefined || parsed.username === undefined || parsed.password === undefined)
    return undefined;
  const now = deps.now?.() ?? Date.now();
  const cached = xlhTokenCache.get(parsed.username);
  if (cached !== undefined && now - cached.at < XLH_TOKEN_TTL_MS)
    return cached.token;
  const doFetch = deps.fetch ?? fetch;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), XLH_REQUEST_TIMEOUT_MS);
    timer.unref?.();
    let response;
    try {
      response = await doFetch(`${product.baseUrl}${product.loginPath}`, {
        method: 'POST',
        headers: { 'user-agent': XLH_USER_AGENT, accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ username: parsed.username, password: parsed.password }),
        signal: controller.signal,
        redirect: 'error',
      });
    }
    finally {
      clearTimeout(timer);
    }
    if (response.status !== 200)
      return undefined;
    const token = tokenOf(await response.json().catch(() => null));
    if (token === '') return undefined;
    xlhTokenCache.set(parsed.username, { token, at: now });
    return token;
  }
  catch {
    return undefined;
  }
}

/**
 * 清掉某账号的 token 缓存（收到 401 时调用 ⇒ 下次重新登录）。
 *
 * ⚠️ 必须有：否则 token 过期后会被缓存住 10 分钟，用户看到「换号了但还是同样的错」。
 */
export function forgetXlhToken(username) {
  if (typeof username === 'string' && username !== '')
    xlhTokenCache.delete(username);
}

/**
 * 读今日免费额度。
 *
 * 返回 `{ balance: {...} }` 或 `{ balance: null, error }`。
 */
export async function fetchXlhBalanceDetailed(credential, product = XLH, deps = {}) {
  const parsed = typeof credential === 'string' ? parseXlhCredential(credential) : credential;
  if (parsed === undefined || parsed.username === undefined || parsed.password === undefined) {
    return { balance: null, error: '小力孩AI：凭据缺少手机号密码，无法读额度' };
  }
  try {
    /**
     * ⚠️⚠️ **必须复用登录态 token 缓存**（真实缺陷，用户 2026-12-07 报障）。
     *
     * ## 症状
     * 用户原话：「你逗我呢？每分钟登录？小力孩也是吗？为啥不用浏览器缓存呀？
     *   浏览器缓存直接读取啊，你为什么要每次都重新登录啊？你要把我号搞没呀？」
     *
     * ## 机制
     * 本函数原先**每次读额度都现登录一遍**（直接 POST `loginPath`），
     * 完全绕过本文件上面那份 `xlhTokenCache`（10 分钟 TTL）。
     * 而余额刷新器是**每 60 秒对每个账号刷一次** ⇒ 和小力孩号数相同频率的登录。
     * 那份缓存本来是给 `slots()` 用的，读额度这条路**漏接了**。
     *
     * ⇒ 改为先取缓存 token（`xlhLoginToken`），没有才登录一次并缓存。
     *   token 失效（401）时清缓存重登一次。
     */
    const token = await xlhLoginToken(parsed, XLH, deps);
    if (token === undefined) {
      return { balance: null, error: '小力孩AI：登录失败（凭据无效或上游拒绝）' };
    }
    const readQuota = async (useToken) => fetch(`${XLH.baseUrl}${XLH.quotaPath}`, {
      headers: { 'user-agent': XLH_USER_AGENT, accept: 'application/json', authorization: `Bearer ${useToken}` },
      redirect: 'error',
    });
    let quotaRes = await readQuota(token);
    /* token 过期（401/403）：清缓存、重登一次再读。一次过期不该变成「读数失败」。 */
    if (quotaRes.status === 401 || quotaRes.status === 403) {
      forgetXlhToken(parsed.username);
      const fresh = await xlhLoginToken(parsed, XLH, deps);
      if (fresh !== undefined) {
        quotaRes = await readQuota(fresh);
      }
    }
    if (quotaRes.status !== 200) {
      return { balance: null, error: `小力孩AI：读额度失败（HTTP ${quotaRes.status}）` };
    }
    const data = await quotaRes.json().catch(() => null);
    const daily = data?.daily ?? {};
    const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
    return {
      balance: {
        total: num(daily.remaining),
        daily: num(daily.remaining),
        used: num(daily.used),
        limit: num(daily.limit),
        unlimited: daily.unlimited === true,
      },
    };
  }
  catch (error) {
    return { balance: null, error: `小力孩AI：读额度失败（${String(error?.message ?? error)}）` };
  }
}
