/**
 * OAuth 类渠道的**凭据解析**（全仓唯一一份）。
 *
 * ## 它在消除什么（2026-12-03 实测）
 *
 * `accio / buddy / cline / lobsterai / loomy / qoder / trae` 七份 `*-auth.js`
 * 各自内联了**逐字节相同**的 `parseCredential()`（把七份函数体去空白后分组，
 * 只有 **1 组、7 个成员**）。那条判据是「必须解析成对象，且 `access_token`
 * 是非空字符串」—— 一旦要改，七处都得改，正是本仓库那条
 * 「同一语义两套判据，必有一处是错的」的**七个副本**。
 *
 * ## ⚠️ 为什么判据要求 `access_token`（别顺手放宽）
 *
 * `AccountPool.findAccountIdByCredential` 对**非 codearts** 的 provider
 * 取的就是 `access_token` 作账号身份标识；缺了它，这条凭据**无法归属到账号**
 * ⇒ 表现为「登录成功但卡片/选号里找不到这个号」。
 *
 * ## ⚠️ 刻意**不**合并 `service.js` 里的同名函数
 *
 * 那个只做 `JSON.parse`（codearts 的凭据形状不需要 `access_token`）。
 * 合并会把这条**更强的**判据抬到它身上 ⇒ codearts 的凭据会被判成无效。
 * ⇒ 两个判据各自正确，不是重复。
 *
 * @module lib/auth-credential.js
 */

/**
 * 解析 OAuth 凭据的存储值。
 *
 * @param value - 凭据原文（`ctx.credentials.resolve()` 的 `value`，或登录流程里的 JSON 串）。
 * @returns 解析后的对象；**不是对象 / 缺非空 `access_token` / JSON 坏掉** ⇒ `undefined`。
 *
 * ⚠️ 任何失败都返回 `undefined` 而不是抛错：调用方（七个 auth 服务的
 *    `resolveCredential` / 登录流程）把「拿不到凭据」与「凭据坏了」都按
 *    「这个账号暂时不可用」处理，抛错会把一次坏数据放大成整条链路失败。
 */
export function parseCredential(value) {
    try {
        const parsed = JSON.parse(value);
        /* ⚠️⚠️ **必须是「非空」字符串**（2026-12-04 定案，补上 `length > 0`）。
         *
         * 改前只判 `typeof === 'string'` ⇒ `{"access_token":""}` 会被当成**合法凭据**
         * 放行。后果不是「立刻报错」而是**静默错位**：这条凭据被记为存在、
         * 账号被当成可用，直到真正发请求时才 401 —— 而错误信息指向的是
         * 「上游拒绝」而不是「凭据是空的」，排查方向直接被带偏。
         *
         * 判据本来就是这个意图：文件头与 JSDoc 一直写着「非空字符串」，
         * 只是代码漏了那半句。后来 `baizhi / minimax / modelscope / qiniu`
         * 四个 `parse*Credential` 都各自写了 `length > 0`（它们是对的），
         * 于是同一语义出现两种判据 —— 合并到这四条时才发现。
         * ⇒ 现在全仓统一走这一条：**空 `access_token` 一律视为无效凭据**。 */
        return typeof parsed === 'object' && parsed !== null
            && typeof parsed.access_token === 'string' && parsed.access_token.length > 0
            ? parsed
            : undefined;
    }
    catch {
        return undefined;
    }
}
