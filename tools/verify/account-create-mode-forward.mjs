// 添加账号时 `type` → `mode` 的转发（2026-12-11 报障）。
// 运行：node tools/verify/account-create-mode-forward.mjs
//
// 守的是这一串：
//   「你改的那个，我点那个登录，它怎么弹这个？unknown provider: …」
//
// ## 链路
//
//   页面 `addOpenLogin()`
//     → `POST /channels/:id/accounts`  body `{ auth: { type: 'browser' } }`
//     → `bridge.addAccount()`（`lib/index.js`）按 `body.auth.type` 分派
//     → `callJetHubMethod('account.create', { provider, mode })`
//     → `jet-hub-rpc.js` 各分支判 **`req.mode === 'browser'`**
//
// ## 断在哪
//
// 转发时只取 `body.auth.mode`，而页面发的是 **`type`** ⇒ `mode` 永远是 `undefined`
// ⇒ 每个 provider 的浏览器分支都被跳过 ⇒ 落到最后那个 `else`：
// `unknown provider: <provider>`。
//
// 这条路径以前没人走到：MonkeyCode 两站之前**没有**浏览器授权按钮（2.1.4 才补），
// 所以缺陷一直藏着。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');

/** 去掉注释（本仓已多次因「断言匹配到自己写的注释」假绿）。 */
function stripComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
}
const CODE = stripComments(SRC);

/** 取 `callJetHubMethod('account.create', { … })` 那段实参文本。 */
function forwardBlock() {
    const start = CODE.indexOf("callJetHubMethod('account.create'");
    assert.notEqual(start, -1, '找不到 account.create 的转发点');
    const end = CODE.indexOf('});', start);
    assert.notEqual(end, -1, '找不到转发调用的结尾');
    return CODE.slice(start, end);
}

// ---- 1) 转发时必须真的把 mode 送出去，且允许用 type 兜底 ----
{
    const blk = forwardBlock();
    assert.match(blk, /provider:\s*channelId/, '转发要带 provider');
    assert.match(blk, /mode:/, '转发必须带 mode —— 不带的话 jet-hub-rpc 的浏览器分支全部跳过');
    // 兜底链：优先 body.auth.mode，其次 type
    assert.match(blk, /body\?\.auth\?\.mode/, '要优先认前端显式给的 mode');
    assert.match(blk, /\btype\b/, '`mode` 缺失时要用 `type` 兜底（页面发的键名是 type）');
    // ⚠️ 只认 mode 的旧写法必须消失
    assert.doesNotMatch(
        blk.replace(/\btype\b/g, 'TYPE_TOKEN'),
        /\.\.\.\(typeof body\?\.auth\?\.mode === 'string' \? \{ mode: body\.auth\.mode \} : \{\}\),/,
        '旧写法（只认 auth.mode、没有兜底）必须被替换掉，否则本缺陷原样复发',
    );
}

// ---- 2) 页面发的确实是 `type`，不是 `mode` ----
//
// 这一条把「两边键名不一致」这个事实钉住：若哪天页面改成发 `mode`，本用例应当
// 提醒去复核转发兜底还需要不需要。
{
    const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
    assert.match(html, /\/channels\/'\+encodeURIComponent\(c\.id\)\+'\/accounts'/,
        '页面的添加账号端点不再是 /channels/:id/accounts —— 请复核本用例');
    assert.match(html, /body:\{auth:\{type:'browser'\}\}/,
        '页面载荷的形状变了（不再是 auth.type）—— 请复核转发的 mode 兜底');
}

// ---- 3) jet-hub-rpc 侧判的确实是 `req.mode` ----
{
    const rpc = stripComments(readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8'));
    assert.match(rpc, /req\.mode === 'browser'/,
        'jet-hub-rpc 不再按 req.mode 判浏览器型 —— 请复核本用例');
    assert.match(rpc, /unknown provider: \$\{provider\}/,
        '找不到 `unknown provider` 那条出口 —— 用户看到的就是它');
}

// ---- 4) 反向控制：旧片段跑同一套判据必须红 ----
{
    const OLD = `const forwarded = await callJetHubMethod('account.create', {
                    provider: channelId,
                    ...(typeof body?.auth?.mode === 'string' ? { mode: body.auth.mode } : {}),
                    ...(typeof body?.auth?.loginType === 'string' ? { loginType: body.auth.loginType } : {}),
                })`;
    assert.doesNotMatch(OLD, /\btype\b/, '反向控制样本本身就不该含 type');
    assert.match(OLD, /body\?\.auth\?\.mode/, '反向控制样本应保留旧写法');
}

// （结尾统一打印一次 PASS）
// ---- 5) 后台登录型必须启动轮询，不能落到「不需要打开登录页」那句 ----
//
// MonkeyCode / Magicrew / 百智云的 `loginViaBrowser()` 是插件自己起窗口，
// 返回的 `loginUrl` 是空串 ⇒ `pending` 为 false。旧代码因此落到
// 「这个渠道不需要打开登录页（直接填凭据即可）」：既误导，也**不启动轮询**，
// 用户登完了界面不会自己刷新。
{
    const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
    const start = html.indexOf('window.addOpenLogin = function(){');
    assert.notEqual(start, -1, '找不到 addOpenLogin');
    const end = html.indexOf('\n};', start);
    /* ⚠️ 必须剥注释：本轮改动**在函数体注释里**也写了「这个渠道不需要打开登录页」，
       不剥就会拿注释的下标去比顺序，直接假红（本仓已复发 5 次以上）。 */
    const fn = stripComments(html.slice(start, end));

    assert.match(fn, /r\.accountId \|\| r\.pendingId/, '后台登录型要靠 accountId/pendingId 认出（它没有 loginUrl）');
    assert.match(fn, /startLoginWatch/, '后台登录型必须启动轮询');
    // 那句兜底提示必须排在后头（先判 accountId 再兜底）
    const backIdx = fn.indexOf('r.accountId || r.pendingId');
    const fallbackIdx = fn.indexOf('这个渠道不需要打开登录页');
    assert.ok(backIdx >= 0 && fallbackIdx > backIdx,
        '「不需要打开登录页」必须排在 accountId 判定之后 —— 否则后台登录型永远走不到轮询');
}

console.log('PASS 添加账号的 mode 转发：type 兜底 / 页面发 type / RPC 判 mode / 后台登录会轮询 / 反向控制可红');
