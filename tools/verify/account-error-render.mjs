// 账号行「错误原因」渲染用例。运行：node tools/verify/account-error-render.mjs
//
// 守的是 2026-11-27 的报障：单个账号下面的错误原因被截断、看不全。
// 根因不是后端截断（实测 reason.msg 27 字完整），而是 UI 把原因塞进 `.acc-line2`
//（与凭据/到期同一个 flex 行）且样式是 `nowrap + text-overflow:ellipsis`。
// 现在必须是：**独占一行、完整换行、不截断**。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

// ---- 1) 样式：不得再出现单行省略号截断的错误原因 ----
{
    assert.ok(!/\.err-note\s*\{/.test(html), '旧的 .err-note 单行省略号样式应已移除');
    const css = /\.acc-err\s*\{([^}]*)\}/.exec(html);
    assert.ok(css !== null, '应存在 .acc-err 样式');
    const body = css[1];
    assert.match(body, /white-space:\s*normal/, '必须换行显示，不能 nowrap');
    assert.doesNotMatch(body, /text-overflow:\s*ellipsis/, '不得用省略号截断');
    assert.match(body, /overflow-wrap:\s*anywhere|word-break:\s*break-word/, '长串（URL/无空格）也要能断行');
}

// ---- 2) 取真实的渲染代码片段，用最小 DOM 桩跑一遍 ----
const marker = "  if(a.st==='err'){";
// 页里有三处 `if(a.st==='err'){`（渠道详情、账号卡、领取状态）。要的是**账号卡**那一处，
// 判据是它负责创建 `.acc-err` 元素。
const candidates = [];
for (let i = html.indexOf(marker); i !== -1; i = html.indexOf(marker, i + 1)) candidates.push(i);
const start = candidates.find((i) => html.slice(i, i + 600).includes('acc-err'));
assert.ok(start !== undefined, '没找到账号卡的错误渲染分支');
// 按花括号配对精确截取这一段（不能按 \n  } 猜，会把下一段也算进来）。
const depthOf = (from) => {
    let depth = 0;
    for (let i = from; i < html.length; i += 1) {
        if (html[i] === '{') depth += 1;
        else if (html[i] === '}') {
            depth -= 1;
            if (depth === 0) return i + 1;
        }
    }
    return -1;
};
const end = depthOf(start);
assert.ok(end > start, '错误渲染分支的花括号不配对');
const snippet = html.slice(start, end);
// ⚠️ 先去掉注释再判断：注释里会提到 `.acc-line2`（说明「为什么不再用它」），
//    直接匹配字符串会把解释文字当成代码。
const code = snippet.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
assert.ok(code.includes('.acc-body'), '渲染应追加到 .acc-body（独占一行）');
assert.ok(!code.includes('.acc-line2'), '不得再追加到 .acc-line2（那里会与凭据挤一行）');

/** 极简 DOM 桩：记录 appendChild 落到了哪个容器。 */
function run(text, reason) {
    const made = [];
    const container = { children: [], appendChild(node) { this.children.push(node); } };
    const document = {
        createElement(tag) {
            const el = { tag, className: '', textContent: '', title: '' };
            made.push(el);
            return el;
        },
    };
    const el = {
        querySelector(sel) {
            if (sel === '.acc-body') return container;
            if (sel === '.acc-line2') throw new Error('不应再往 .acc-line2 追加错误原因');
            return null;
        },
    };
    const a = { st: 'err', reason };
    // eslint-disable-next-line no-new-func
    new Function('document', 'el', 'a', `${snippet.replace(/^ {2}/gm, '')}`)(document, el, a);
    return { node: made[0], container, text };
}

// ---- 3) 完整原因必须原样保留（一个字都不能少） ----
{
    const full = '读余额失败：肖恩AI：登录失败（登录成功但没有发会话）';
    const { node, container } = run(full, { msg: full, code: 'AUTH', at: '2026-11-27 14:32' });
    assert.equal(container.children.length, 1, '应恰好往 .acc-body 追加一个元素');
    assert.equal(node.className, 'acc-err');
    assert.equal(node.textContent, `⚠ ${full}`, '原因必须完整保留，不得截断');
    assert.ok(node.title.includes('2026-11-27 14:32'), 'title 应带上报时刻');
}

// ---- 4) 长报文（200 字，后端上限）也必须全部留下 ----
{
    const long = `读余额失败：${'上游返回了很长的错误说明，'.repeat(15)}结束`;
    assert.ok(long.length > 150);
    const { node } = run(long, { msg: long });
    assert.equal(node.textContent, `⚠ ${long}`, `长报文被截断了：留 ${node.textContent.length} / 原 ${long.length}`);
}

// ---- 5) 没有 msg 时回落到 code；两者都没有时给一句人话 ----
{
    assert.equal(run('', { code: 'AUTH' }).node.textContent, '⚠ AUTH');
    assert.equal(run('', {}).node.textContent, '⚠ 不可用，原因未上报');
}

// ---- 6) 重测提示不得再按 60 字硬切 ----
{
    assert.ok(!/row\.readError\).*\.slice\(0,\s*60\)/.test(html), '重测提示不应再 slice(0,60)');
}

console.log('PASS 账号错误原因：独占一行 / 完整换行不截断 / 长报文与回落文案都对');