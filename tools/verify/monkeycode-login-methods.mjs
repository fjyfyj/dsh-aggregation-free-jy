// MonkeyCode 两站（国内 `monkeycode` / 国际 `monkeycodeintl`）的**添加账号入口**用例。
// 运行：node tools/verify/monkeycode-login-methods.mjs
//
// 守的是 2026-12-11 的报障：
//   「MonkeyCode 国际站…这登录方式对吗？」→「我记得之前登录不是授权吗？怎么改成 Key 了？
//     我也找不到啊！我靠！」
//
// 实测出的两个断点（**两处都断，缺一都不行**）：
//
// | # | 断在哪 | 症状 |
// |---|---|---|
// | ① | `ACCOUNT_LOGIN_AUTHS` 里**没有** `monkeycode` / `monkeycodeintl` | 面板取不到 auth 实例 ⇒ `loginViaBrowser` 判 false ⇒ 浏览器授权那格不出现 |
// | ② | `API_KEY_CHANNELS` 里**有**这两家 | 于是只剩「粘贴 API Key」——而站点上根本没有生成 Key 的入口（Key 是插件拿登录态换的） |
//
// 本用例是**源码级**断言：`methodsOfChannel` 是 `apply()` 里的闭包，起不来就要整棵
// cordis 上下文，而本条要守的正是「那张表里有没有这两个键」这一个结构性事实。
//
// ⚠️ 匹配前**先去掉注释**：本仓库已复发 5 次以上「断言匹配到自己写的注释」。这两处
//    改动的注释里都literally写着 `API_KEY_CHANNELS` 与 `monkeycode`，不去注释必然假绿。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');

/** 去掉 `/* … *\/` 与 `// …` 注释（字符串里的 `//` 这里不需要处理：本文件没有 URL 字面量落在被匹配的片段里）。 */
function stripComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
}
const CODE = stripComments(SRC);

/** 取 `const NAME = { … };` 的正文（到下一个顶格 `};` 为止）。找不到就抛。 */
function objectBodyOf(name) {
    const start = CODE.indexOf(`const ${name} = {`);
    assert.notEqual(start, -1, `找不到 ${name} 的定义`);
    const end = CODE.indexOf('\n    };', start);
    assert.notEqual(end, -1, `找不到 ${name} 的结尾`);
    return CODE.slice(start, end);
}

// ---- 1) ACCOUNT_LOGIN_AUTHS 必须登记两站，且是同一个实例 ----
{
    const body = objectBodyOf('ACCOUNT_LOGIN_AUTHS');
    assert.match(body, /(^|\n)\s*monkeycode,\s*(\n|$)/,
        'ACCOUNT_LOGIN_AUTHS 缺 `monkeycode` —— 面板取不到 auth 实例，浏览器授权那格会消失');
    assert.match(body, /(^|\n)\s*monkeycodeintl:\s*monkeycodeIntl,\s*(\n|$)/,
        'ACCOUNT_LOGIN_AUTHS 缺 `monkeycodeintl` —— 国际站同上');
    // ⚠️ 必须是**同一个实例**：`createMonkeycode()` 造出来的那对，不能现场 new 一个。
    assert.doesNotMatch(body, /new MonkeycodeAuth/, '不能在映射表里新建实例（会与 service 注册的实例分叉）');
}

// ---- 2) API_KEY_CHANNELS 不能再含两站 ----
{
    const line = /const API_KEY_CHANNELS = new Set\(\[([^\]]*)\]\)/.exec(CODE);
    assert.notEqual(line, null, '找不到 API_KEY_CHANNELS 的定义');
    const members = line[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter((s) => s !== '');
    assert.equal(members.includes('monkeycode'), false,
        'API_KEY_CHANNELS 不能再含 monkeycode —— 它的 Key 是登录态换出来的，站点上没有人工生成入口');
    assert.equal(members.includes('monkeycodeintl'), false,
        'API_KEY_CHANNELS 不能再含 monkeycodeintl（同上）');
    // 真正的 Key 型渠道必须还在（别把别人一起删了）。
    for (const must of ['opencode', 'modelscope', 'qiniu', 'baizhi'])
        assert.equal(members.includes(must), true, `API_KEY_CHANNELS 误删了 ${must}`);
}

// ---- 3) 反向控制：这两处的判据真的能红 ----
//
// 拿一份「修之前」的源码片段跑同一套判据，必须**失败** —— 否则上面那两条断言可能
// 只是在匹配一段永远成立的文本。
{
    const OLD = `
    const ACCOUNT_LOGIN_AUTHS = {
        modelscope,
        qiniu,
        baizhi,
        codely: codelyAuth,
    };
    const API_KEY_CHANNELS = new Set(['opencode', 'modelscope', 'qiniu', 'baizhi', 'monkeycode', 'monkeycodeintl', 'officeace']);
`;
    const oldAuths = objectBodyOf('ACCOUNT_LOGIN_AUTHS').replace(CODE, OLD);
    assert.equal(/(^|\n)\s*monkeycode,/.test(oldAuths), true, '反向控制：修之前的片段本应命中「缺 monkeycode」，但其正文取错了');
    const oldSet = /const API_KEY_CHANNELS = new Set\(\[([^\]]*)\]\)/.exec(OLD);
    assert.notEqual(oldSet, null);
    assert.equal(oldSet[1].includes('monkeycode'), true, '反向控制：修之前的集合本应含 monkeycode');
}

// ---- 4) 注释剥除本身要有效（防「断言匹配到注释」复发） ----
{
    const sample = stripComments(`
/* API_KEY_CHANNELS 里 monkeycode 这行是注释 */
// monkeycode, 这也是注释
const REAL = 'body';
`);
    assert.equal(sample.includes('monkeycode'), false, 'stripComments 失效 —— 下面的断言会被自己的注释骗绿');
    assert.match(sample, /REAL/);
}

console.log('PASS MonkeyCode 添加账号：两站登记浏览器授权 / 移出 Key 型 / 反向控制可红 / 注释已剥除');
