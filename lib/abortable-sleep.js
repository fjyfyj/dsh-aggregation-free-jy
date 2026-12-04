/**
 * 可中止的等待（OAuth 轮询里「隔几秒再问一次」用）。
 *
 * ## 它在消除什么（2026-12-04 实测）
 *
 * `cline-oauth.js` / `codely-auth.js` / `qoder-oauth.js` 各内联了一份
 * **逐字节相同**的 `sleep(ms, signal)`（三份函数体 md5 一致）。
 * 这三个模块都是「开本地页面 → 等用户授权 → 轮询令牌」的同一种流程，
 * 所以连取消语义都一模一样：中止时抛 `登录已取消`。
 *
 * ## ⚠️ 三处细节都别改
 *
 * 1. **先判 `aborted` 再起定时器**：已经取消的 signal 上 `addEventListener`
 *    在部分运行时**不会**补发事件，后判就会永远等下去。
 * 2. **`{ once: true }`**：轮询循环里同一个 signal 会被传进很多次，
 *    不摘监听器会越积越多。
 * 3. **resolve 前先摘监听器**：否则正常结束之后 signal 上的残留监听器
 *    还会在取消时再 reject 一次（Promise 已 settle，静默吞掉，但会泄漏）。
 *
 * @param {number} ms 等待毫秒数
 * @param {AbortSignal} [signal] 取消信号；中止时以 `登录已取消` reject
 * @returns {Promise<void>}
 */
export function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted === true) {
            reject(new Error('登录已取消'));
            return;
        }
        const onAbort = () => {
            clearTimeout(timer);
            reject(new Error('登录已取消'));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        signal?.addEventListener('abort', onAbort, { once: true });
    });
}