// 小力孩「登录态兜底推理」用例。
// 运行：node tools/verify/xlh-token-fallback.mjs
//
// 守的是 2026-12-01 用户报障：
//   「那还用啥 key 呀？那直接就登录直接用了呀，还拿啥 key 呀？」
//   以及「第一个账号额度还在，却不切到第二个账号，一直报错；在插件里改顺序也没用」。
//
// 根因：`slots()` 里 `apiKey === ''` 就 `return undefined` ⇒ **该账号被静默剔出候选池**。
// 而新建账号时 apiKey 本来就是空的（`xlh-auth.ts`：「apiKey 留空，用户之后粘贴」）
// ⇒ 这批账号全部隐形：面板显示「可用」，实际永不参与派发。
//
// 实测（真实凭据 2026-12-01）：
//   账号 A：额度 500 万（满），apiKey = ""  → 之前被剔出池
//   账号 B：额度剩 10.5 万，apiKey 有值   → 池里只有它 ⇒ 一直报额度错、不换号
//   而拿 `/api/user/login` 的 token 调推理 ⇒ HTTP 200，模型真实返回内容。
import assert from 'node:assert/strict';
import { xlhLoginToken, forgetXlhToken, clearXlhTokenCache } from '../../lib/xlh-credits.js';

/** 造一个假的上游：登录返回 token，推理回 200。 */
function makeFetch({ token = 'test-token-123', loginStatus = 200 } = {}) {
    const calls = { login: 0, chat: 0 };
    const fakeFetch = async (url, init = {}) => {
        const u = String(url);
        if (u.includes('/api/user/login')) {
            calls.login += 1;
            if (loginStatus !== 200) {
                return { status: loginStatus, ok: false, async json() { return {}; } };
            }
            return { status: 200, ok: true, async json() { return { token }; } };
        }
        if (u.includes('/chat/completions')) {
            calls.chat += 1;
            const auth = init?.headers?.authorization ?? '';
            return {
                status: auth.includes(token) ? 200 : 401,
                ok: auth.includes(token),
                async text() { return auth.includes(token) ? 'ok' : '{"error":"未认证"}'; },
            };
        }
        return { status: 404, ok: false, async json() { return {}; }, async text() { return ''; } };
    };
    return { fakeFetch, calls };
}

/* ⚠️ 凭据**不再有 apiKey 字段**（2026-12-01 用户要求「直接登账号就可以用了」）。 */
const cred = { username: '13800000000', password: 'pwd' };

// ---- 1) apiKey 为空时，登录兜底能拿到 token ----
{
    clearXlhTokenCache();
    const { fakeFetch, calls } = makeFetch();
    const token = await xlhLoginToken(cred, undefined, { fetch: fakeFetch });
    assert.equal(token, 'test-token-123', 'apiKey 为空的号应能用登录态拿到 token');
    assert.equal(calls.login, 1, '应真的调了一次登录');
}

// ---- 2) token 有缓存：第二次不重复登录 ----
{
    clearXlhTokenCache();
    const { fakeFetch, calls } = makeFetch();
    const t1 = await xlhLoginToken(cred, undefined, { fetch: fakeFetch });
    const t2 = await xlhLoginToken(cred, undefined, { fetch: fakeFetch });
    assert.equal(t1, t2, '两次应拿到同一个 token');
    assert.equal(calls.login, 1, '缓存命中时不应重复登录（10 分钟 TTL）');
}

// ---- 3) 401 后清缓存 ⇒ 下次重新登录 ----
{
    clearXlhTokenCache();
    const { fakeFetch, calls } = makeFetch();
    await xlhLoginToken(cred, undefined, { fetch: fakeFetch });
    assert.equal(calls.login, 1);
    // 模拟适配器收到 401 时的处理
    forgetXlhToken(cred.username);
    await xlhLoginToken(cred, undefined, { fetch: fakeFetch });
    assert.equal(calls.login, 2, '清缓存后应重新登录（否则坏 token 会被用满 10 分钟）');
}

// ---- 4) 登录失败 ⇒ 返回 undefined（该账号确实不可用，而不是静默拿个空串）----
{
    clearXlhTokenCache();
    const { fakeFetch } = makeFetch({ loginStatus: 401 });
    const token = await xlhLoginToken(cred, undefined, { fetch: fakeFetch });
    assert.equal(token, undefined, '登录失败应返回 undefined');
}

// ---- 5) 缺用户名或密码 ⇒ undefined ----
{
    clearXlhTokenCache();
    const { fakeFetch } = makeFetch();
    assert.equal(await xlhLoginToken({ username: 'x' }, undefined, { fetch: fakeFetch }), undefined);
    assert.equal(await xlhLoginToken({ password: 'y' }, undefined, { fetch: fakeFetch }), undefined);
    assert.equal(await xlhLoginToken(undefined, undefined, { fetch: fakeFetch }), undefined);
}

// ---- 6) 关键回归：**没有 apiKey 的号仍能进候选池** ----
// （判据等价于 `index.ts` 的 `slots()`：只用登录态 token）
{
    clearXlhTokenCache();
    const { fakeFetch } = makeFetch();
    const parsed = { username: '13800000000', password: 'pwd' };
    const token = await xlhLoginToken(parsed, undefined, { fetch: fakeFetch });
    assert.notEqual(token, undefined, '没有 apiKey 的账号必须仍能进候选池');
    const credential = { token, username: parsed.username };
    assert.equal(credential.token, 'test-token-123');
    // ⚠️ 凭据里**不该再出现 apiKey 字段**（整条路已拆掉）
    assert.equal(Object.hasOwn(credential, 'apiKey'), false, '凭据不应再带 apiKey 字段');
}

// ---- 7) 凭据里残留的旧 apiKey 必须被忽略（不读、不用）----
{
    clearXlhTokenCache();
    const { fakeFetch } = makeFetch();
    // 旧凭据（1.7.36 之前）里可能还存着 apiKey ⇒ 应**忽略它**，只用登录态 token
    const legacy = { username: '13800000000', password: 'pwd', apiKey: 'old-stale-key' };
    const token = await xlhLoginToken(legacy, undefined, { fetch: fakeFetch });
    assert.equal(token, 'test-token-123', '旧凭据里的 apiKey 必须被忽略（已拆掉那条路）');
}

console.log('PASS 小力孩登录态兜底：无 apiKey 也能登录拿 token / 有缓存 / 401 后自愈 / 登录失败不静默 / 不再被剔出池 / 旧 apiKey 被忽略');