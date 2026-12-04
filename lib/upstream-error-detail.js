/**
 * 把上游失败响应的正文压成一句可读的详情（错误提示拼给人看时用）。
 *
 * ## 它在消除什么（2026-12-04 实测）
 *
 * `modelscope-product.js` / `opencode-product.js` / `qiniu-product.js`
 * 各内联了一份**逐字节相同**的 `readableDetail(body)`。
 *
 * ## ⚠️ 字段顺序宽容度是刻意留的
 *
 * 上游各家用 `message` / `msg` / `error` 三种写法，`error` 还可能是
 * **对象**（`{error:{message}}`）或**字符串**。这里把三种都收，
 * 是为了「换一家渠道不用重写一遍」。**不要**为了整齐只认 `message` ——
 * 那会让某些渠道的失败详情退化成 `（上游未返回错误详情）`，
 * 用户就拿不到真正原因了（本仓库反复报障过的形态）。
 *
 * ## ⚠️ 非 JSON 正文要截断
 *
 * 上游故障时可能回一整页 HTML（登录页、网关错误页）。原样塞进错误提示会
 * 撑爆 toast / 日志，故截到 500 字并加省略号。
 *
 * @param {string} body 上游响应正文（原始文本）
 * @returns {string} 一句话详情；正文为空时给固定占位文案
 */
export function readableDetail(body) {
    const text = body.trim();
    if (text === '')
        return '（上游未返回错误详情）';
    try {
        const data = JSON.parse(text);
        const nested = typeof data.error === 'object' && data.error !== null
            ? data.error.message
            : data.error;
        const parts = [data.message, nested, data.msg]
            .filter((v) => typeof v === 'string' && v.length > 0);
        if (parts.length > 0)
            return parts.join(' ');
    }
    catch {
        // 非 JSON：直接截断原文
    }
    return text.length > 500 ? `${text.slice(0, 500)}…` : text;
}