// 真胶囊（显示积分/余额那颗，`.dim-jh-cap`）的尺寸要**可调**（用户 2026-12-17）。
//
// ## 用户原话
//
// > 「那个显示那个分积分的胶囊，它不仅是那个占位胶囊比较大……现在连那个积分显示
// >   的胶囊好像也是挺大的，把它也改成可以改大小的那种吧，可以改尺寸那种，因为
// >   在我另个手机，那个显示积分的那个胶囊，它还是一样把那个输入框顶上去了。」
//
// ## 为什么单独一条闸门
//
// 占位小球（`pending-chip-size.mjs`）已可调，但真胶囊仍是写死的 `height:22px` +
// `font-size:10px`。同一台机器上于是「小的可调、大的依旧顶框」。
//
// 本闸门守五件事：
//   ① 后端 `capsule.pillFz`，范围 9–11，默认 9（比原来的 10 号小一档，偏向不顶）；
//   ② 真胶囊基类**不写死 height**、子元素字号用 em 跟父级走（否则缩档只有外框变）；
//   ③ 聊天界面点胶囊换档：先本地生效、再落库、失败回滚；
//   ④ 与占位小球的 `dockH` **互不共用**（两件东西可能同时出现）；
//   ⑤ 插件设置页也能调（同一份字段）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_UI_SETTINGS, normalizeCapsule } from '../../lib/ui-settings.js';

const client = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 剥注释再匹配（本仓库踩过 6 次「注释里写了也算通过」）。 */
const strip = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

// ── ① 后端字段与范围 ────────────────────────────────────────────────────
{
    assert.equal(DEFAULT_UI_SETTINGS.capsule.pillFz, 9,
        '默认 9 号（比原 CSS 的 10 号小一档）—— 顶框是明确故障，默认偏向不顶');
    assert.equal(normalizeCapsule({}).pillFz, 9);
    assert.equal(normalizeCapsule({ pillFz: 9 }).pillFz, 9, '最小档要能用');
    assert.equal(normalizeCapsule({ pillFz: 10 }).pillFz, 10, '原样档要能用');
    assert.equal(normalizeCapsule({ pillFz: 11 }).pillFz, 11, '最大档要能用');
    assert.equal(normalizeCapsule({ pillFz: 3 }).pillFz, 9, '低于下限夹回 9');
    assert.equal(normalizeCapsule({ pillFz: 99 }).pillFz, 11, '高于上限夹回 11');
    assert.equal(normalizeCapsule({ pillFz: 'abc' }).pillFz, 9, '非法值回落默认');
    assert.equal(normalizeCapsule({ pillFz: 10.6 }).pillFz, 11, '取整（客户端拼进 font-size）');
    /* 与占位小球分开存：改 pillFz 不能动 dockH，反之亦然。 */
    const a = normalizeCapsule({ dockH: 10, pillFz: 11 });
    assert.equal(a.dockH, 10);
    assert.equal(a.pillFz, 11);
    assert.equal(normalizeCapsule({ dockH: 8 }).pillFz, 9, '没给 pillFz 时回落默认，不跟着 dockH 走');
    assert.equal(normalizeCapsule({ pillFz: 11 }).dockH, 7, '改 pillFz 不影响 dockH 的默认');
}

// ── ② CSS：不写死 height，子元素用 em ────────────────────────────────────
{
    const base = /\n\.dim-jh-cap \{([^}]*)\}/.exec(client);
    assert.ok(base !== null, '要有 .dim-jh-cap 基类');
    assert.equal(/[^-]height:/.test(base[1]), false,
        '基类不许写死 height —— 钉死后缩字号它不会变矮（「怎么调都没变化」）');
    const val = /\n\.dim-jh-capVal \{([^}]*)\}/.exec(client);
    assert.ok(val !== null, '要有 .dim-jh-capVal 规则');
    assert.equal(/font-size:\s*[\d.]+px/.test(val[1]), false, 'capVal 字号必须用 em');
    const unit = /\n\.dim-jh-capUnit \{([^}]*)\}/.exec(client);
    assert.ok(unit !== null, '要有 .dim-jh-capUnit 规则');
    assert.equal(/font-size:\s*[\d.]+px/.test(unit[1]), false, 'capUnit 字号必须用 em');
    const dot = /\n\.dim-jh-capDot \{([^}]*)\}/.exec(client);
    assert.ok(dot !== null, '要有 .dim-jh-capDot 规则');
    assert.match(dot[1], /width:\s*\.?\d*em/, '色点宽度要跟字号（em），写死 px 缩档后还是肥');
}

// ── ③ 聊天界面：点一下换档，先本地生效再落库，失败回滚 ──────────────────
{
    const helper = /function capFzOf\(capsule\)[\s\S]{0,400}?Math\.min\(11, Math\.max\(9, n\)\)/.exec(client);
    assert.ok(helper !== null, '客户端也要夹到 9–11（后端会夹，前端不能先渲染出界值）');
    assert.match(client, /function capNextFzOf\(current\)/, '要有「下一档」轮换函数');
    assert.match(client, /style: \{ fontSize: `\$\{capFzNow\}px` \}/,
        '档位必须以内联 font-size 落到真胶囊上（pillFz 生效的唯一途径）');
    assert.match(client, /"data-fz": capFzNow/, 'data-fz 方便排查当前档');

    const at = client.indexOf('function UsageBadgeActive(');
    assert.notEqual(at, -1, '要有 UsageBadgeActive');
    const nextFn = client.indexOf('\nfunction ', at + 10);
    const comp = strip(client.slice(at, nextFn === -1 ? undefined : nextFn));
    assert.match(comp, /setCapFz\(next\)/, '点击后要本地先换档');
    assert.match(comp, /writeCapsule\(\{ pillFz: next \}\)/, '点击后要落库（不是只改本地）');
    const localAt = comp.indexOf('setCapFz(next)');
    const writeAt = comp.indexOf('writeCapsule({ pillFz: next })');
    assert.ok(localAt > 0 && writeAt > localAt, '必须先本地生效再落库');
    assert.match(comp, /setCapFz\(previous\)/, '写失败必须回滚到上一个值');
    /* 点胶囊不再直接展开面板 —— 否则调大小要先开面板，而面板自己就会顶输入区。 */
    assert.match(comp, /onClick,/, '胶囊的 onClick 要走换档处理器');
    assert.match(comp, /onContextMenu:/, '长按/右键仍要能打开面板');
    assert.match(comp, /onPointerDown,/,  '手机上要有 pointer 长按兜底（onContextMenu 部分 WebView 不触发）');
    assert.match(comp, /fired/, '长按触发后随后的 click 不能再换档（否则一次长按 = 开面板 + 又缩一档）');
}

// ── ④ 设置页：同一份字段 ────────────────────────────────────────────────
{
    const page = strip(html);
    assert.match(page, /pillFz:9\}/, 'CAP_DEF 的默认值要与后端一致（9）');
    assert.match(page, /window\.capSetPill = function/, '设置页也要能调真胶囊字号');
    assert.match(page, /\[9,10,11\]\.map/, '设置页的档位要与客户端同一组');
    assert.match(page, /pillFz:Math\.round\(u\.pillFz\|\|9\)/, '保存时要把 pillFz 一起带上');
    assert.match(page, /capSetPill\('\+h\+'\)/, '档位按钮要能点');
}

console.log('cap-pill-size ✓ pillFz 9–11 / 不写死高度 / 点胶囊换档当场生效 / 失败回滚 / 与 dockH 分开');
