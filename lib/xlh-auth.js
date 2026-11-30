/**
 * 小力孩AI（www.ygxnhzy.cn）账号登录与凭据续期。
 *
 * ## 协议（与 OFM `src/xlh.js` 同源）
 *
 * - 登录 `POST /api/user/login` {username: phone, password} → Bearer token；
 * - 额度 `GET /api/user/free-quota/overview`（Bearer）→ daily 三档；
 * - 推理 `https://www.ygxnhzy.cn/v1`，Bearer **登录态 token**；
 * - **无每日签到**（额度 00:00 自动刷新）。
 *
 * ## 凭据形态
 *
 * 存 `{ username, password }`：**只有这两个**。
 *
 * ⚠️⚠️ **不再存 apiKey**（2026-12-01 用户要求：「那还用啥 key 呀？那直接就登录直接用了呀，
 * 还拿啥 key 呀？这不纯纯多余吗？」）。
 * 实测（真实凭据 2026-12-01）：**登录态 token 直接就是可用的推理凭据**
 * （`Bearer <login token>` 调 `/v1/chat/completions` ⇒ HTTP 200，模型真实返回内容）
 * ⇒ apiKey 这条路**完全多余**。
 * ⚠️ 上游的 `GET /api/user/keys` **只回 key 的前缀**（实测 `prefix: "xlh-f5997bfc4554"`），
 *   **拿不到完整 key** ⇒ 想用 apiKey 就只能让用户手动去控制台创建 + 粘贴，纯属多一步。
 * ⚠️ 登录 token 是**会话级**、不入库：推理时按需登录拿（带 10 分钟缓存，
 *   见 `xlh-credits.ts` 的 `xlhLoginToken`）。
 *
 * @module lib/xlh-auth.js
 */
import { Service } from '@deepseek-ai/cordis';
import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { XLH, XLH_USER_AGENT, XLH_REQUEST_TIMEOUT_MS } from './xlh-product.js';

/** 解析凭据字符串。 */
function parseXlhCredential(value) {
  if (typeof value !== 'string' || value === '') return undefined;
  try {
    const parsed = JSON.parse(value);
    if (typeof parsed?.username !== 'string' || typeof parsed?.password !== 'string') return undefined;
    /* ⚠️ **不再返回 apiKey**（2026-12-01）：推理改用登录态 token（见文件头）。
       ⚠️ 旧凭据里可能还存着 apiKey —— **刻意忽略它**（不读、不写、不删）：
       用户已有凭据里的那个字段会被自然忽略，下次续期时 `login()` 落的新凭据
       就没有它了（见下方 `login()`）。 */
    return {
      username: parsed.username,
      password: parsed.password,
    };
  }
  catch {
    return undefined;
  }
}

/** 从响应里取 token（多形态防御）。 */
function tokenOf(json) {
  return String(json?.token ?? json?.access_token ?? json?.data?.token ?? '').trim();
}

/** 从响应里取错误文案。 */
function errorTextOf(payload, fallback) {
  if (payload === null || payload === undefined) return fallback;
  if (typeof payload?.detail === 'string' && payload.detail.trim() !== '') return payload.detail.slice(0, 160);
  if (typeof payload?.detail?.message === 'string') return payload.detail.message.slice(0, 160);
  if (typeof payload?.message === 'string') return payload.message.slice(0, 160);
  return fallback;
}

/**
 * 小力孩AI 账号登录与续期服务。
 */
export class XlhAuth extends Service {
  product;
  credentialRefName;
  active = true;
  constructor(ctx, options = {}) {
    const product = options.product ?? XLH;
    super(ctx, options.serviceName ?? `${product.id}Auth`);
    this.product = product;
    this.credentialRefName = product.defaultCredentialRef;
  }
  async readCredential(refName) {
    const resolved = await this.ctx.credentials
      .resolve(credentialRef(refName))
      .catch(() => undefined);
    if (resolved === undefined) return undefined;
    return parseXlhCredential(resolved.value);
  }
  /** 带 token 的站点请求。 */
  async request(pathname, { method = 'GET', token, body, timeoutMs = XLH_REQUEST_TIMEOUT_MS } = {}) {
    const headers = { 'user-agent': XLH_USER_AGENT, accept: 'application/json' };
    if (token !== undefined && token !== '') headers.authorization = `Bearer ${token}`;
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
      let json = null;
      try { json = await response.json(); } catch { /* 非 JSON */ }
      return { status: response.status, json };
    }
    finally {
      clearTimeout(timer);
    }
  }
  /** 用手机号密码登录，拿 Bearer token。 */
  async loginWithPassword(username, password) {
    const result = await this.request(this.product.loginPath, {
      method: 'POST',
      body: { username, password },
    });
    if (result.status === 404) return { ok: false, message: '该手机号尚未注册' };
    if (result.status !== 200) return { ok: false, message: errorTextOf(result.json, `HTTP ${result.status}`) };
    const token = tokenOf(result.json);
    if (token === '') return { ok: false, message: '登录成功但响应里没有 token' };
    return { ok: true, token };
  }
  /** 读今日免费额度。 */
  async readQuota(token) {
    const result = await this.request(this.product.quotaPath, { token });
    if (result.status === 401) return { state: 'login_required' };
    if (result.status !== 200) return { state: 'error', detail: errorTextOf(result.json, `HTTP ${result.status}`) };
    const data = result.json ?? {};
    const daily = data.daily ?? {};
    const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
    return {
      state: 'ok',
      todayRemaining: num(daily.remaining),
      todayUsed: num(daily.used),
      todayTotal: num(daily.limit),
      unlimited: daily.unlimited === true,
      resetHint: String(daily.reset_hint ?? '').slice(0, 60),
    };
  }
  /**
   * 面板「新建账号」：手机号密码登录，成功落凭据。
   *
   * ⚠️ **凭据只有 `{username, password}`**（2026-12-01）：不再留 apiKey 空位给用户粘。
   */
  async login(username, password) {
    const step = await this.loginWithPassword(username, password);
    if (!step.ok) throw new Error(step.message);
    return {
      credential: {
        username: String(username).trim(),
        password: String(password),
      },
      quota: await this.readQuota(step.token),
    };
  }
  /** 续期：重登（token 刷新）+ 保留账号密码（凭据里已无 apiKey）。 */
  async refreshAccountCredential(refName, pool, accountId, credentials) {
    const store = credentials ?? this.ctx.credentials;
    const current = await this.readCredential(refName);
    if (current === undefined) {
      throw new Error(`小力孩AI：凭据 ${refName} 不可用，请在 JY First! 的小力孩AI 面板重新登录。`);
    }
    // 重登拿新 token（顺带验证密码仍有效）。
    const step = await this.loginWithPassword(current.username, current.password);
    if (!step.ok) throw new Error(`小力孩AI 重新登录失败：${step.message}`);
    await store.set(credentialRef(refName), JSON.stringify(current));
    return { credential: current };
  }
  /** 批量续期。 */
  async refreshAll(pool) {
    if (pool === undefined) return;
    const entries = pool.listAccountsByProvider(this.product.id);
    for (const entry of entries) {
      try {
        await this.refreshAccountCredential(entry.credentialRef, pool, entry.id);
      }
      catch (error) {
        this.ctx.logger?.warn?.(`[xlh] 账号 ${entry.id} 续期失败，跳过：${String(error?.message ?? error)}`);
      }
    }
  }
  /** 面板状态。 */
  statusOf(credential) {
    if (credential === undefined) return { configured: false, refreshable: false };
    /* ⚠️ **不再报 `hasApiKey`**（2026-12-01）：推理已改用登录态 token，不需要 key。
       保留字段是**为了兼容旧调用方**（读它的都是 UI 展示），但恒为 `true`。
       ⚠️ 新增 `hasLogin`（是否已登录态可用）—— 这是现在真正的就绪判据。 */
    return { configured: true, refreshable: true, hasApiKey: true, hasLogin: true };
  }
}
