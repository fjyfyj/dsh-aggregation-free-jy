/**
 * 从响应头里安全取出 `set-cookie` 列表与 `auth_token`。
 *
 * ## ⚠️⚠️ 为什么必须有这个模块（2026-11-27 真实故障）
 *
 * 肖恩AI（go.toter.me）在 2026-11-27 前后开始**一次下发两个 cookie**：
 * `xe_did=…`（站点访客标识）与 `auth_token=…`（登录态）。
 *
 * 旧代码在两处（`toter-credits.js`、`toter-auth.js`）各自写了同一段解析：
 *
 * ```js
 * const raw = response.headers.get('set-cookie')   // 两个 cookie 被拼成一个字符串
 * const pair = raw.split(';')[0]                   // ← 只取到第一个 cookie
 * if (pair.slice(0, pair.indexOf('=')) === 'auth_token') …
 * ```
 *
 * Node 的 `headers.get('set-cookie')` 把多个 `Set-Cookie` 用 `", "` **拼在一起**，
 * 而旧代码按 `';'` 切第一段 ⇒ 永远只看到第一个 `xe_did`，永远匹配不到 `auth_token`
 * ⇒ 返回空串 ⇒ 余额读取与每日签到一律报「登录成功但没有发会话」。
 * 表现就是：**账号密码明明是对的、网页能登进去，插件却说登录失败**。
 *
 * ## 为什么不能简单按 `','` 切
 *
 * cookie 的 `Expires` 属性本身就带逗号：
 * `Path=/; Expires=Wed, 26 May 2027 06:37:12 GMT; ...` ⇒ 按逗号裸切会把一条 cookie
 * 切成两半。故切分必须要求「逗号 + 空白 + 形如 `name=` 的开头」。
 *
 * 首选 `headers.getSetCookie()`（标准、无歧义）；它不可用或返回空时才走上面的兜底切分。
 *
 * @module lib/toter-cookie
 */

/** 看起来像新 cookie 开头的分界：`, name=`（`name` 为合法 cookie 名）。 */
const COOKIE_BOUNDARY = /,\s*(?=[!#$%&'*+\-.^_`|~0-9A-Za-z]+=)/;

/**
 * 把响应头里的 `set-cookie` 归一成**字符串数组**（每项一条 cookie）。
 *
 * @param headers `fetch` 的响应头对象；也接受已经取好的字符串 / 数组（便于单测）。
 */
export function setCookieList(headers) {
  if (headers === undefined || headers === null) return [];
  // 调用方直接给了字符串或数组（单测 / 已归一过的场景）。
  if (typeof headers === 'string') return splitJoined(headers);
  if (Array.isArray(headers)) return headers.filter((item) => typeof item === 'string' && item !== '');
  // 首选标准接口：一条 cookie 一项，没有拼接歧义。
  if (typeof headers.getSetCookie === 'function') {
    const list = headers.getSetCookie();
    if (Array.isArray(list) && list.length > 0) {
      return list.filter((item) => typeof item === 'string' && item !== '');
    }
  }
  const raw = typeof headers.get === 'function' ? headers.get('set-cookie') : undefined;
  return typeof raw === 'string' ? splitJoined(raw) : [];
}

/** 按「逗号 + 空白 + `name=`」切分被拼起来的多个 cookie。 */
function splitJoined(raw) {
  if (raw === '') return [];
  return raw
    .split(COOKIE_BOUNDARY)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/**
 * 取某条 cookie 的值（找不到返回空串）。
 *
 * @param headers 响应头对象 / 已归一数组 / 已拼接字符串
 * @param name    cookie 名，默认 `auth_token`
 */
export function cookieValue(headers, name = 'auth_token') {
  for (const raw of setCookieList(headers)) {
    const pair = raw.split(';')[0];
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    if (pair.slice(0, eq).trim() === name) return pair.slice(eq + 1).trim();
  }
  return '';
}