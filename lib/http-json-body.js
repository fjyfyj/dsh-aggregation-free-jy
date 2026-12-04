/**
 * 读本地回调服务器的 JSON 请求体（OAuth 回调 / 微信扫码 / 浣熊授权页共用）。
 *
 * ## 它在消除什么（2026-12-04 实测）
 *
 * `astudio-oauth.js` / `loomy-wechat-login.js` / `raccoon-login-page.js`
 * 各内联了一份**逐字节相同**的 `readJsonBody(request)`。
 * 三处都是「本地起一个 127.0.0.1 随机端口，浏览器把授权结果 POST 回来」，
 * 所以连 64 KiB 上限和那三句错误文案都一致。
 *
 * ## ⚠️ 判据为什么长这样
 *
 * | 情形 | 返回 | 原因 |
 * |---|---|---|
 * | 空 body | `{}` | 有的回调是 `POST` 无 body，按「没有字段」处理而不是报错 |
 * | 合法 JSON **对象** | 解析结果 | 正常路径 |
 * | 合法 JSON 但**不是对象**（数组 / 数字 / null） | `{}` | 下游一律按对象取字段，数组进来会在 `body.x` 处静默变 `undefined` |
 * | 非法 JSON | **抛错** | 这条路径是「浏览器回传的结果」，坏了必须让用户看见，不能当空对象放行 |
 * | 超过 64 KiB | **抛错** | 防本地任意进程往这个端口灌数据把内存吃满 |
 *
 * @param {import('node:http').IncomingMessage} request
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readJsonBody(request) {
    const chunks = [];
    let total = 0;
    for await (const chunk of request) {
        const buf = chunk;
        total += buf.length;
        if (total > 64 * 1024)
            throw new Error('请求体过大');
        chunks.push(buf);
    }
    const text = Buffer.concat(chunks).toString('utf-8');
    if (text.length === 0)
        return {};
    try {
        const parsed = JSON.parse(text);
        return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? parsed
            : {};
    }
    catch {
        throw new Error('请求体不是合法 JSON');
    }
}
/**
 * 在 `127.0.0.1` 的随机空闲端口上启动服务器，返回实际端口。
 *
 * ## 它在消除什么（2026-12-04）
 *
 * `lobsterai-oauth.js` / `loomy-wechat-login.js` / `raccoon-login-page.js`
 * 各写了一份**逻辑完全相同**的实现，只有失败文案里的 provider 名不一样
 * （`LobsterAI 登录回调服务器未能获得端口` / `Loomy 微信登录服务器未能获得端口` /
 * `raccoon: 本地登录页服务器未能获得端口`）—— 所以文案改由调用方传入，
 * 逐字保持不变，不做「顺手统一措辞」。
 *
 * ## ⚠️ 为什么绑 `127.0.0.1` 而不是 `0.0.0.0`
 *
 * 这些服务器只服务**本机浏览器**打开的授权页。绑 `0.0.0.0` 会把
 * 「等用户点授权」的端口暴露给同一局域网，等于开了个无鉴权的回调入口。
 *
 * ## ⚠️ `port === 0` 必须当成失败
 *
 * `server.listen(0)` 成功时 `server.address()` 一定给出真实端口；拿到 0 说明
 * 拿不到地址（例如 socket 已被关闭）。此时若当成成功，调用方会把
 * `http://127.0.0.1:0/...` 写进浏览器 URL —— 用户看到一个打不开的页面，
 * 而错误信息里不会有任何线索。
 *
 * @param {import('node:net').Server} server 尚未 listen 的服务器
 * @param {string} label 失败文案里的主体名（保持各家原文，逐字不改）
 * @returns {Promise<number>} 实际监听端口
 */
export function listenOnRandomPort(server, label) {
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address !== null ? address.port : 0;
            if (port === 0) {
                reject(new Error(`${label}未能获得端口`));
                return;
            }
            resolve(port);
        });
    });
}
