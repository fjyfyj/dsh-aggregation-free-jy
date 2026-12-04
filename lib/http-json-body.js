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