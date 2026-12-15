// MonkeyCode 两站「粘贴网页登录态」建号（2026-12-11）。
// 运行：node tools/verify/monkeycode-session-add.mjs
//
// 背景：这两站的「浏览器授权」是 `loginViaBrowser()` —— 插件自己起一个**有窗口**的
// Chromium。桌面端没问题；安卓 proot 里只有 Xvfb 虚拟显示器，用户在手机屏幕上
// 看不见也点不到 ⇒ 真机上点「去授权」只看到「不跳转」（Chromium 确实起来了）。
//
// 平台侧真正需要的只有一样东西：网页会话 cookie（`monkeycode_ai_session`）。
// 有了它就能换出 `oma_…` + `signing_secret`，余额/签到也靠它。
//
// 本用例守四件事：
//   1. RPC 有 `addBySession`，且**用 cookie 换 Key**（不是要求用户去站点上找 Key）；
//   2. 判重按 `user_id`（兑换每次签发新的一对 key，用 key 派生 id 会一贴多一张卡）；
//   3. 面板上有 `session` 方式，且**排在第一位**（默认方式不能是那条死路）；
//   4. 桥能把 `type:'session'` 转成 RPC 调用。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
/** 去注释（本仓已多次因「断言匹配到自己写的注释」假绿）。 */
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const RPC = strip(read('../../lib/monkeycode-rpc.js'));
const IDX = strip(read('../../lib/index.js'));
const HTML = read('../../lib/ui/zhishu.html');

// ---- 1) RPC：addBySession 存在，且真的换 Key ----
{
    assert.match(RPC, /case 'addBySession':/, 'monkeycode-rpc 缺 addBySession 分支');
    const start = RPC.indexOf("case 'addBySession':");
    const end = RPC.indexOf("case 'setApiKey':", start);
    const body = RPC.slice(start, end);
    assert.match(body, /exchangeMonkeycodeSessionForKey\(/, '必须用会话 cookie 去换网关 Key（而不是让用户自己找 Key）');
    assert.match(body, /fetchMonkeycodeProfile\(/, '要读一次平台资料拿稳定 user_id / 昵称');
    assert.match(body, /user_id/, '要写 user_id 进凭据（判重靠它）');
    assert.match(body, /rawCookie/, 'session_cookie 必须落进凭据 —— 余额与签到只认它');
    assert.match(body, /existed: true/, '重复贴同一个账号要幂等，不能多建卡');
}

// ---- 2) 判重按 user_id，不按 api_key ----
{
    const start = RPC.indexOf("case 'addBySession':");
    const body = RPC.slice(start, RPC.indexOf("case 'setApiKey':", start));
    assert.match(body, /for \(const entry of pool\.listAccountsByProvider\(product\.id\)\)/,
        '要遍历该站已有账号做判重');
    assert.match(body, /parsed\?\.user_id !== userId/, '判据必须是 user_id');
    /* ⚠️ 这条查**未剥注释**的原文：要守的正是「有没有写下理由」。
       剥了注释就没得查了（本仓已因「拿剥注释后的文本找注释」踩过）。 */
    const rawRpc = read('../../lib/monkeycode-rpc.js');
    assert.match(rawRpc, /兑换每次签发\*\*新的一对\*\*|每次签发.{0,4}新的一对/,
        '要留一句「为什么不能用 api_key 派生身份」的说明（兑换每次都签发新 key）');
}

// ---- 3) 面板：session 方式必须存在且排第一 ----
{
    const start = IDX.indexOf('const methodsOfChannel = (channelId) => {');
    assert.notEqual(start, -1, '找不到 methodsOfChannel');
    const end = IDX.indexOf('return out;', start);
    const fn = IDX.slice(start, end);
    assert.match(fn, /type: 'session'/, '面板缺 session 方式');
    assert.match(fn, /out\.unshift\(\{[\s\S]*?type: 'session'/, 'session 必须 unshift 到第一位（默认方式不能是浏览器那条死路）');
    assert.match(fn, /monkeycode_ai_session/, '提示里要给出 cookie 名，用户才知道复制哪一条');
    assert.match(fn, /Application|开发者工具|F12|DevTools/, '要告诉用户去哪儿复制（否则等于没说）');
}

// ---- 4) 桥：type:'session' 要转到 RPC ----
{
    assert.match(IDX, /type === 'session'/, '桥没有处理 type:session');
    assert.match(IDX, /addBySession`|\.addBySession'/, '桥要调 <provider>.addBySession');
    assert.match(IDX, /fields\.sessionCookie/, '桥要取 fields.sessionCookie');
}

// ---- 5) 浏览器那条要如实说明「手机上看不到窗口」 ----
{
    assert.match(IDX, /needsDesktopBrowser/, '要能识别 loginViaBrowser 型渠道');
    assert.match(IDX, /虚拟显示器/, '要在浏览器方式上说明窗口在虚拟屏里（手机看不见）');
}

// ---- 6) 页面认得 session 这个方式（否则标签显示成裸 `session`） ----
{
    assert.match(HTML, /session:\s*\{label:/, 'AUTH_TYPES 缺 session 的展示名');
    assert.match(HTML, /m\.type==='session'/, '按钮/副标题没有为 session 分支');
}

// ---- 7) 兜底里不许再挂「粘贴凭据」（每个渠道一条假入口，用户明确要求去掉） ----
{
    assert.doesNotMatch(HTML, /var id = c && c\.id;[\s\S]{0,400}type:'token'/,
        'chAuth 兜底里又出现了「粘贴凭据」——那条对绝大多数渠道必然失败，用户已要求删除');
    const start = HTML.indexOf('window.chAuth = function(c){');
    const end = HTML.indexOf('\n};', start);
    const fn = strip(HTML.slice(start, end));
    assert.doesNotMatch(fn, /'token'/, '兜底方式里不许出现 token（需要粘贴的渠道必须自己声明）');
    assert.match(fn, /'browser'/, '兜底至少保留浏览器登录');
}

// ---- 8) 两站不许再暴露「粘贴 API Key」（站点没有生成入口，用户找不到） ----
{
    assert.match(IDX, /const API_KEY_CHANNELS = new Set\(\[([^\]]*)\]\)/);
    const m = /const API_KEY_CHANNELS = new Set\(\[([^\]]*)\]\)/.exec(IDX);
    assert.equal(/'?monkeycode'?/.test(m[1]), false, 'API_KEY_CHANNELS 里又出现了 monkeycode');
    assert.equal(/'?monkeycodeintl'?/.test(m[1]), false, 'API_KEY_CHANNELS 里又出现了 monkeycodeintl');
}

// ---- 9) 先按 cookie 判重，再换 Key（兑换每次都签发新的一对，重点一次会堆 Key） ----
{
    const start = RPC.indexOf("case 'addBySession':");
    const body = RPC.slice(start, RPC.indexOf("case 'setApiKey':", start));
    const idxCookieDedupe = body.indexOf('cookieNorm');
    const idxExchange = body.indexOf('exchangeMonkeycodeSessionForKey');
    assert.ok(idxCookieDedupe >= 0, '没有 cookie 归一化 / 判重');
    assert.ok(idxCookieDedupe < idxExchange,
        '必须**先**按 cookie 判重、再换 Key —— 顺序反了会在同一账号下反复堆新 Key');
    assert.match(body, /same === cookieNorm/, '判重要比归一化后的 cookie');
}

// ---- 10) 网络类偶发失败要重试一次，且文案不能是硬「失败」 ----
{
    const start = RPC.indexOf("case 'addBySession':");
    const body = RPC.slice(start, RPC.indexOf("case 'setApiKey':", start));
    assert.match(body, /isTransientNetworkError/, '要能识别网络类失败');
    assert.match(body, /setTimeout\(r, 800\)/, '网络类失败要有一次退避重试');
    assert.match(body, /cookie 本身没被拒，请再点一次/, '网络失败的文案要说清「cookie 没问题，再点一次」');
    // 判据只认网络栈措辞，不许把业务码也算进来
    const fnStart = RPC.indexOf('function isTransientNetworkError');
    assert.ok(fnStart > 0, '找不到 isTransientNetworkError');
    const fnBody = RPC.slice(fnStart, RPC.indexOf('}', fnStart));
    assert.match(fnBody, /fetch failed/, '判据要含 fetch failed');
    assert.doesNotMatch(fnBody, /code/, '判据不许按上游业务码决定重试');
}

console.log('PASS MonkeyCode 网页登录态建号：换 Key / cookie 先判重 / 网络重试 / 无假入口');


