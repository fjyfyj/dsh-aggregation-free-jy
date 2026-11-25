/**
 * 肖恩AI（go.toter.me）产品配置。
 *
 * **纯数据 + 纯常量，无副作用**：不读环境变量、不发网络请求、不写日志。
 * 单测可以直接 import 而不需要搭 cordis 运行时。
 *
 * 事实来源：OFM 插件的 `src/toter.js`（对该站点的实测协议），本文件只做
 * 搬运与命名对齐（`toter` → 肖恩AI），不改动协议事实。
 *
 * 站点协议（已实测）：
 * - 登录 `POST /api/auth/login` {username,password} → `auth_token` cookie；
 * - 信息 `GET /api/auth/me` → quota / permanentQuota / dailyQuota / apiKey / apiBaseUrl；
 * - 每日签到 `POST /api/user/signin`（已签时 HTTP 400 +「今天已经签到过了」，不算失败）；
 * - 推理 `<apiBaseUrl>/v1/chat/completions`（OpenAI 兼容，Bearer apiKey，SSE 流式）；
 * - 模型列表 `<apiBaseUrl>/v1/models`（模型按邀请数解锁，两账号可能不同）。
 *
 * 凭据：密码与 apiKey 存 0600 文件，不进 settings.json（会被整页轮询）。
 *
 * @module lib/toter-product.js
 */
/** 肖恩AI 站点常量。 */
export const TOTER = {
    id: 'toter',
    displayName: '肖恩AI',
    baseUrl: 'https://go.toter.me',
    loginPath: '/api/auth/login',
    mePath: '/api/auth/me',
    signinPath: '/api/user/signin',
    chatPath: '/v1/chat/completions',
    modelsPath: '/v1/models',
    defaultCredentialRef: 'TOTER_ACCOUNT',
    /** 注册页（2026-11-26 用户要求添加入口）：首页 href="/register" 实测。 */
    signupUrl: 'https://go.toter.me/register',
};
/** 上游 User-Agent（与 OFM toter.js 同源）。 */
export const TOTER_USER_AGENT = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';
/** 单账号数上限。 */
export const TOTER_MAX_ACCOUNTS = 12;
/** 请求超时。 */
export const TOTER_REQUEST_TIMEOUT_MS = 20_000;
/** 流式请求超时（聊天比信息/签到慢得多）。 */
export const TOTER_STREAM_TIMEOUT_MS = 300_000;
/**
 * 首字 / 块间空闲超时（**必须显式传**，见 `consumeOpenAiSse`）。
 *
 * ⚠️ 不传时 `readWithIdleTimeout` 的 `setTimeout(fn, undefined)` 等于 0ms
 * ⇒ 秒失败并报 `timeout after undefinedms`（2026-11-22 与小力孩同一处缺陷）。
 */
export const TOTER_FIRST_TOKEN_TIMEOUT_MS = 120_000;
export const TOTER_CHUNK_IDLE_TIMEOUT_MS = 120_000;
/** 默认上下文窗口（站点未在 /v1/models 发布窗口/输出上限）。 */
export const TOTER_DEFAULT_CONTEXT_WINDOW = 131072;
/** 默认输出上限。 */
export const TOTER_DEFAULT_MAX_OUTPUT = 524288;
/** 每日签到项（唯一真正每日发放的 claim；其余活动是邀请解锁，不 daily）。 */
export const TOTER_DAILY_CLAIMS = [
    { id: 'signin', label: '每日签到', claim: '/api/user/signin' },
];
