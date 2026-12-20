// 「聚合 · 待发」那颗占位小球的高度要**可调**（用户 2026-12-13 要求）。
//
// ## 用户原话
//
// > 「它在这个手机是正常不会把那个输入框顶起来的，但是在另一个手机它又会把它顶起来。
// >   他说可不可以把它弄成可调的，点击那个小球的时候就可以调那个小球的大小…
// >   我更倾向于直接在对话框那里点那个小球就可以调整大小了。」
//
// ## 为什么要可调（不是「再调一个固定值」）
//
// 输入区那一行的高度由**最高的子元素**决定，而同一份 CSS 在不同屏幕密度 /
// 系统字号缩放下算出来的实际像素不同 ⇒ 写死任何一个值都注定有一台机器不对。
// 只能让用户在**出问题的那台**上就地调。
//
// 本闸门守四件事：
//   ① 后端有 `capsule.dockH`，范围 14–22，默认 18（老行为不变）；
//   ② 聊天界面点那颗球能换档，且**先本地生效再落库**（否则调完看不出效果）；
//   ③ 存失败要**回滚**并给回执（显示一个没存上的尺寸比不显示更糟）；
//   ④ 插件设置页也能调（同一份字段），两处口径一致。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_UI_SETTINGS, normalizeCapsule } from '../../lib/ui-settings.js';

const client = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const rpc = readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8');
const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');

/** 剥注释再匹配（本仓库踩过 6 次「注释里写了也算通过」）。 */
const strip = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

// ── ① 后端字段与范围 ────────────────────────────────────────────────────
//
// ⚠️ 2026-12-13 第二轮：档位从「高度 14/18/22」改成「字号 7–10」。
//    第一版调高度，用户实测「怎么改都不变」，因为顶框的是**宽度**不是高度，
//    而且 22 那档比原来的 18 还大（「变成肥肥一个大球」）。
{
    assert.equal(DEFAULT_UI_SETTINGS.capsule.dockH, 7,
        '默认必须是最小档 7 —— 顶框是明确的故障，默认就该偏向不顶');
    assert.equal(normalizeCapsule({}).dockH, 7);
    assert.equal(normalizeCapsule({ dockH: 7 }).dockH, 7, '最小档要能用');
    assert.equal(normalizeCapsule({ dockH: 10 }).dockH, 10, '最大档要能用');
    assert.equal(normalizeCapsule({ dockH: 3 }).dockH, 7, '低于下限夹回 7');
    assert.equal(normalizeCapsule({ dockH: 99 }).dockH, 10, '高于上限夹回 10');
    assert.equal(normalizeCapsule({ dockH: 'abc' }).dockH, 7, '非法值回落默认，不能变成 NaN');
    assert.equal(normalizeCapsule({ dockH: 8.6 }).dockH, 9, '取整（客户端要拼进 fontSize: Npx）');
    /* 老值（14/18/22）必须被夹进新范围，不能让存量配置把球又撑大。 */
    assert.equal(normalizeCapsule({ dockH: 22 }).dockH, 10, '存量的 22 要夹回 10，不能照旧撑大');
    assert.equal(normalizeCapsule({ dockH: 14 }).dockH, 10);
}

// ── ② 聊天界面：点一下换档，先本地生效再落库，失败回滚 ──────────────────
{
    const at = client.indexOf('function UsageBadgePendingDock(');
    assert.notEqual(at, -1, '必须有那颗小球的组件');
    const end = client.indexOf('function UsageBadgeActive(', at);
    const comp = strip(client.slice(at, end));
    assert.ok(comp.length > 500, '要能找到小球组件的函数体');

    assert.match(comp, /role: "button"/, '那颗球要真的可点（role=button）');
    assert.match(comp, /onClick/, '要有点击处理');
    assert.match(comp, /writeCapsule\(/, '点击后要落库（不是只改本地）');
    /* 先本地设置，再异步写：`setDockH(next)` 必须出现在 `writeCapsule` 之前。 */
    const localAt = comp.indexOf('setFontPx(next)');
    const writeAt = comp.indexOf('writeCapsule(');
    assert.ok(localAt > 0 && writeAt > localAt,
        '必须先把本地值改掉再落库 —— 否则调完看不出效果，用户以为没生效');
    assert.match(comp, /catch\(/, '写失败要有分支');
    assert.match(comp, /setFontPx\(previous\)/, '写失败必须回滚到上一个值（显示一个没存上的尺寸更糟）');
    assert.match(comp, /STEPS = \[10, 9, 8, 7\]/, '档位是字号 10/9/8/7 四档，只小不大');
    assert.equal(/STEPS = \[[^\]]*22/.test(comp), false,
        '不许再出现 22 那档 —— 它比原来的 18 还大（用户报「变成肥肥一个大球」）');
    /* 顶框的成因是宽度：必须缩字号/内边距，且**不再写死 height**。 */
    assert.match(comp, /styleOf\(fontPx\)/, '要按档位算内联样式');
    assert.match(comp, /fontSize:\s*`\$\{fontPx\}px`/, '档位要落到 font-size 上（那才决定宽与高）');
    assert.equal(/style: \{ height:/.test(comp), false,
        '不许再只改 height —— 高度不是顶框的成因，实测「怎么改都不变」');
}

// ── ③ 客户端高度夹取与后端同源 ──────────────────────────────────────────
{
    const helper = /function pendingScaleOf\(capsule\) \{[\s\S]{0,400}?Math\.min\(10, Math\.max\(7, n\)\)/.exec(client);
    assert.ok(helper !== null, '客户端也要夹到 7–10（后端会夹，前端不能先渲染出界值）');
    /* 样式必须真的挂到那颗球上（这是 capsule.dockH 生效的唯一途径）。 */
    assert.match(client, /style: styleOf\(fontPx\)/, '档位样式必须内联挂到那颗球上');
    /* CSS 里不许再钉死 height：钉死后缩字号它也不会变矮。 */
    const baseRule = /\n\.dim-jh-badgePending \{([^}]*)\}/.exec(client);
    assert.ok(baseRule !== null, '要有 .dim-jh-badgePending 基类');
    assert.equal(/[^-]height:/.test(baseRule[1]), false,
        '基类里不许写死 height —— 缩字号后它才可能变矮、变窄');
}

// ── ④ RPC + 设置页：同一份字段 ──────────────────────────────────────────
{
    assert.match(strip(rpc), /case 'usage\.capsuleSize':/, '要有读取/写入的 RPC');
    assert.match(strip(rpc), /saveUiSettings\(\{ capsule: req\.capsule \}\)/,
        '写入必须经装配层的 saveUiSettings（归一化 + 落盘在那边）');
    assert.match(strip(idx), /saveUiSettings: \(patch\) => uiSettingsStore\.save\(patch \?\? \{\}\)/,
        '装配层要提供 saveUiSettings');

    const page = strip(html);
    assert.match(page, /window\.capSetDock = function/, '插件设置页也要能调（同一份字段）');
    assert.match(page, /dockH:Math\.round\(u\.dockH\|\|7\)/, '设置页保存时要把 dockH 一起带上');
    assert.match(page, /dockH:7,\s*pillFz:7\}/, 'CAP_DEF 的默认值要与后端一致（dockH 7 / pillFz 7），否则一进界面跳一下');
    /* ⚠️ 2026-12-20 抽屉重排后，档位按钮由 `segs()` 统一生成，
       列表作为实参传入（`segs('占位小球…',[10,9,8,7],…)`），不再是 `.map` 内联。
       ⇒ 断言改为「同一组档位确实作为实参传给了 segs」，语义不变。 */
    assert.match(page, /segs\('占位小球（「聚合 · 待发」）',\[10,9,8,7\]/,
        '设置页的档位要与客户端同一组（字号，不是 px 高度）');
    /* 占位小球的回执也走浮动提示框（2026-12-18：同行回执被截断）。 */
    assert.match(client, /renderCapToast\(notice, null\)/, '占位小球的回执要走浮动提示框');
    assert.equal(/\.dim-jh-dockNotice/.test(client), false, '同行截断回执已废弃');
}

console.log('pending-chip-size ✓ 字号档 7–10 / 只小不大 / 点球换档当场生效 / 失败回滚 / 设置页同源');
