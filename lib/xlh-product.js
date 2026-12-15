/**
 * 小力孩AI（www.ygxnhzy.cn）产品配置。
 *
 * **纯数据 + 纯常量，无副作用**。事实来源：OFM 插件的 `src/xlh.js`（实测协议）。
 *
 * 站点协议（已实测）：
 * - 登录 `POST /api/user/login` {username: phone, password} → Bearer token；
 *   字段名是 `username`（不是 phone/mobile，两者都被拒）；
 * - 额度 `GET /api/user/free-quota/overview`（Bearer）→ daily.{limit,used,remaining}，
 *   **每个账号每天 5,000,000 Token**，**00:00 北京时间**（凌晨）自动重置；
 *   ⚠️ 口径是 **Token**，不是积分 —— 实测账号 remaining 101763 / used 4898237 /
 *   limit 5000000（2026-11-20 核），故渠道 unit = `tok`（见 channel-units.js）；
 * - 推理 `https://www.ygxnhzy.cn/v1`（OpenAI 兼容），Bearer **登录态 token**；
 * - ⚠️ 2026-12-01：不再需要用户粘贴 apiKey —— 实测登录态 token 直接可推理
 *   （`GET /api/user/keys` 只回 key 前缀、拿不到完整 key，粘贴纯属多一步）；
 * - **无每日签到**（额度自动刷新），只做用量监控。
 *
 * @module lib/xlh-product.js
 */
/** 小力孩AI 站点常量。 */
export const XLH = {
    id: 'xlh',
    displayName: '小力孩AI',
    homepage: 'https://www.ygxnhzy.cn',   /* 产品文件里的 signupUrl 主机 */
    baseUrl: 'https://www.ygxnhzy.cn',
    loginPath: '/api/user/login',
    quotaPath: '/api/user/free-quota/overview',
    profilePath: '/api/user/me',
    keyHintsPath: '/api/user/keys',
    // ⚠️ chatBaseUrl 已含 `/v1`，下面的路径**不能再带 `/v1`**：
    //    原写法拼出 /v1/v1/chat/completions（上游会容忍，但日志/报错里的地址全是错的，
    //    且任何按路径做白名单的中间层都会拒），2026-11-22 修正。
    chatBaseUrl: 'https://www.ygxnhzy.cn/v1',
    chatPath: '/chat/completions',
    modelsPath: '/models',
    defaultCredentialRef: 'XLH_ACCOUNT',
    /** 注册页（2026-11-26 用户要求添加入口）：添加账号面板据此跳注册。 */
    signupUrl: 'https://www.ygxnhzy.cn/register',
};
/** 上游 User-Agent。 */
export const XLH_USER_AGENT = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';
/** 单账号数上限。 */
export const XLH_MAX_ACCOUNTS = 12;
/** 请求超时。 */
export const XLH_REQUEST_TIMEOUT_MS = 20_000;
/** 流式请求超时。 */
export const XLH_STREAM_TIMEOUT_MS = 300_000;
/**
 * **首字**空闲超时 / **块间**空闲超时。
 *
 * ⚠️⚠️ 必须显式传给 `consumeOpenAiSse`：它的 `readWithIdleTimeout` 用
 * `setTimeout(fn, timeoutMs)`，而 `timeoutMs === undefined` 会被当成 **0ms**
 * ⇒ 第一块还没到就报 `sse first-token timeout after undefinedms`。
 * 症状就是「账号明明登录好了，真测/聊天却立刻失败」（2026-11-22 报障）。
 */
export const XLH_FIRST_TOKEN_TIMEOUT_MS = 120_000;
export const XLH_CHUNK_IDLE_TIMEOUT_MS = 120_000;
/** 默认上下文窗口。 */
export const XLH_DEFAULT_CONTEXT_WINDOW = 131072;
/** 单账号每日免费额度（**Token**，不是积分）。 */
export const XLH_DAILY_TOKEN_LIMIT = 5_000_000;
/** 额度重置时刻（UTC+8 整点，凌晨 0 点）。 */
export const XLH_QUOTA_RESET_HOUR = 0;
/** 默认输出上限。 */
export const XLH_DEFAULT_MAX_OUTPUT = 524288;
