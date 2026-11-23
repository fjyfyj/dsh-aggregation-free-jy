/**
 * 肖恩AI（go.toter.me）账号登录与凭据续期。
 *
 * ## 协议（与 OFM `src/toter.js` 同源，搬运不改事实）
 *
 * - 登录 `POST /api/auth/login` {username,password} → 成功回 `set-cookie: auth_token=…`；
 * - 信息 `GET /api/auth/me`（带 cookie）→ quota / permanentQuota / dailyQuota /
 *   apiKey / apiBaseUrl；apiKey + apiBaseUrl 是**推理凭据**，绝不外泄给面板；
 * - 推理 `<apiBaseUrl>/v1/chat/completions`，Bearer apiKey，SSE 流式；
 * - 每日签到 `POST /api/user/signin`（已签 HTTP 400 +「今天已经签到过了」= 已签）。
 *
 * ## 凭据形态
 *
 * 存 `{ username, password, apiKey, apiBaseUrl }`（password 必须存：续期就是重新
 * login 拿新 cookie；apiKey 随 session 走，session 失效要重登）。密码不进
 * settings.json（会被整页轮询），只落 credentials 服务（0600 文件）。
 *
 * ## 续期判据
 *
 * 本家没有 expires_at 字段：apiKey 的有效性只能靠「me 接口还认不认」判断。
 * 续期动作 = 用密码重登 → 重读 me → 重写凭据。失败则保留旧凭据并告警，不打断其余账号。
 *
 * @module lib/toter-auth.js
 */
import { Service } from '@deepseek-ai/cordis';
import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { TOTER, TOTER_USER_AGENT, TOTER_REQUEST_TIMEOUT_MS } from './toter-product.js';

/** 登录成功但没发会话。 */
const REASON_NO_SESSION = 'no_session';
/** 账号密码错误。 */
const REASON_WRONG_CREDENTIALS = 'wrong_credentials';

/** 从 set-cookie 头里取 auth_token 的值。 */
function cookieFrom(setCookie) {
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  for (const raw of list) {
    if (typeof raw !== 'string' || raw === '') continue;
    const pair = raw.split(';')[0];
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    if (pair.slice(0, eq).trim() === 'auth_token') return pair.slice(eq + 1).trim();
  }
  return '';
}

/** 解析存下来的凭据字符串。 */
function parseToterCredential(value) {
  if (typeof value !== 'string' || value === '') return undefined;
  try {
    const parsed = JSON.parse(value);
    if (typeof parsed?.username !== 'string' || typeof parsed?.password !== 'string') return undefined;
    return {
      username: parsed.username,
      password: parsed.password,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      apiBaseUrl: typeof parsed.apiBaseUrl === 'string' ? parsed.apiBaseUrl : '',
    };
  }
  catch {
    return undefined;
  }
}

/**
 * 肖恩AI 账号登录与续期服务。
 *
 * 登录入口走「账号密码」：面板提交 username/password，`login()` 一次完成登录、
 * 读 me、落凭据，回传账号展示字段。续期（`refreshAccountCredential`）用密码重登。
 */
export class ToterAuth extends Service {
  product;
  credentialRefName;
  active = true;
  constructor(ctx, options = {}) {
    const product = options.product ?? TOTER;
    super(ctx, options.serviceName ?? `${product.id}Auth`);
    this.product = product;
    this.credentialRefName = product.defaultCredentialRef;
  }
  async readCredential(refName) {
    const resolved = await this.ctx.credentials
      .resolve(credentialRef(refName))
      .catch(() => undefined);
    if (resolved === undefined) return undefined;
    return parseToterCredential(resolved.value);
  }
  /** 一次 HTTP 请求（带 cookie 与 UA）。 */
  async request(pathname, { method = 'GET', cookie, body, timeoutMs = TOTER_REQUEST_TIMEOUT_MS } = {}) {
    const headers = { 'user-agent': TOTER_USER_AGENT, accept: 'application/json' };
    if (cookie !== undefined && cookie !== '') headers.cookie = `auth_token=${cookie}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      const response = await fetch(`${this.product.baseUrl}${pathname}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error',
      });
      const setCookie = response.headers.get('set-cookie');
      let json = null;
      try { json = await response.json(); } catch { /* 非 JSON 响应体 */ }
      return { status: response.status, setCookie, json };
    }
    finally {
      clearTimeout(timer);
    }
  }
  /**
   * 用账号密码登录，返回 { ok, cookie } 或 { ok:false, reason, message }。
   */
  async loginWithPassword(username, password) {
    const result = await this.request('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    if (result.status === 401) return { ok: false, reason: REASON_WRONG_CREDENTIALS, message: '用户名或密码不对' };
    if (result.status !== 200 || result.json?.success !== true) {
      return { ok: false, reason: 'login_failed', message: String(result.json?.message ?? `HTTP ${result.status}`).slice(0, 160) };
    }
    const cookie = cookieFrom(result.setCookie);
    if (cookie === '') return { ok: false, reason: REASON_NO_SESSION, message: '登录成功但没有发会话' };
    return { ok: true, cookie };
  }
  /** 读 me，拿额度与推理凭据（apiKey/apiBaseUrl 不外泄给面板）。 */
  async readMe(cookie) {
    const result = await this.request('/api/auth/me', { cookie });
    if (result.status !== 200 || result.json?.success !== true) return null;
    const data = result.json.data ?? {};
    return {
      quota: Number(data.quota ?? 0),
      permanentQuota: Number(data.permanentQuota ?? 0),
      dailyQuota: Number(data.dailyQuota ?? 0),
      inviteCount: Number(data.inviteCount ?? 0),
      isVip: data.isVip === true,
      apiKey: typeof data.apiKey === 'string' ? data.apiKey : '',
      apiBaseUrl: typeof data.apiBaseUrl === 'string' ? data.apiBaseUrl.slice(0, 120) : '',
    };
  }
  /**
   * 面板「新建账号」入口：账号密码登录，成功落凭据并回传展示字段。
   *
   * 返回 `{ credential, me }` 供 RPC 层落库 + 建池条目；失败抛错（带可读文案）。
   */
  async login(username, password) {
    const step = await this.loginWithPassword(username, password);
    if (!step.ok) throw new Error(step.message);
    const me = await this.readMe(step.cookie);
    if (me === null) throw new Error('登录成功但读取账号信息失败，请重试');
    const credential = {
      username: String(username).trim(),
      password: String(password),
      apiKey: me.apiKey,
      apiBaseUrl: me.apiBaseUrl,
    };
    return { credential, me };
  }
  /**
   * 续期单账号：用存的密码重登 + 重读 me + 重写凭据。
   *
   * 失败保留旧凭据并抛出，不静默删号。
   */
  async refreshAccountCredential(refName, pool, accountId, credentials) {
    const store = credentials ?? this.ctx.credentials;
    const current = await this.readCredential(refName);
    if (current === undefined) {
      throw new Error(`肖恩AI：凭据 ${refName} 不可用，请在 JY First! 的肖恩AI 面板重新登录。`);
    }
    const step = await this.loginWithPassword(current.username, current.password);
    if (!step.ok) throw new Error(`肖恩AI 重新登录失败：${step.message}`);
    const me = await this.readMe(step.cookie);
    if (me === null) throw new Error('肖恩AI 重新登录成功但读取账号信息失败');
    const next = {
      username: current.username,
      password: current.password,
      apiKey: me.apiKey,
      apiBaseUrl: me.apiBaseUrl,
    };
    await store.set(credentialRef(refName), JSON.stringify(next));
    return { credential: next, me };
  }
  /**
   * 批量续期（启动首轮 + 定时器）。不看 enabled / refreshable，判据用凭据自己。
   */
  async refreshAll(pool) {
    if (pool === undefined) return;
    const entries = pool.listAccountsByProvider(this.product.id);
    for (const entry of entries) {
      try {
        await this.refreshAccountCredential(entry.credentialRef, pool, entry.id);
      }
      catch (error) {
        this.ctx.logger?.warn?.(`[toter] 账号 ${entry.id} 续期失败，跳过：${String(error?.message ?? error)}`);
      }
    }
  }
  /** 面板状态（不含密码 / apiKey）。 */
  statusOf(credential) {
    if (credential === undefined) return { configured: false, refreshable: false };
    return { configured: true, refreshable: true, hasApiKey: credential.apiKey !== '' };
  }
}
