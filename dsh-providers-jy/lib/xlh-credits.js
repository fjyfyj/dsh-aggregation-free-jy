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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), XLH_REQUEST_TIMEOUT_MS);
    timer.unref?.();
    let response;
    try {
      response = await fetch(`${XLH.baseUrl}${XLH.loginPath}`, {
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
    if (response.status !== 200) {
      return { balance: null, error: `小力孩AI：登录失败（HTTP ${response.status}）` };
    }
    const loginJson = await response.json().catch(() => null);
    const token = tokenOf(loginJson);
    if (token === '') return { balance: null, error: '小力孩AI：登录成功但响应里没有 token' };
    const quotaRes = await fetch(`${XLH.baseUrl}${XLH.quotaPath}`, {
      headers: { 'user-agent': XLH_USER_AGENT, accept: 'application/json', authorization: `Bearer ${token}` },
      redirect: 'error',
    });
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
