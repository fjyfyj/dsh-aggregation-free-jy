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
    /* ⚠️ 2026-12-18 用户反馈「最小的好像跟原来那个一样，应该能往小的弄」
       ⇒ 档位从 9–11 下探到 7–11，默认落最小档 7。 */
    assert.equal(DEFAULT_UI_SETTINGS.capsule.pillFz, 7,
        '默认 7 号（最小档）—— 顶框是明确故障，默认偏向不顶');
    assert.equal(normalizeCapsule({}).pillFz, 7);
    for (const fz of [7, 8, 9, 10, 11]) {
        assert.equal(normalizeCapsule({ pillFz: fz }).pillFz, fz, `${fz} 号档要能用`);
    }
    assert.equal(normalizeCapsule({ pillFz: 3 }).pillFz, 7, '低于下限夹回 7');
    assert.equal(normalizeCapsule({ pillFz: 99 }).pillFz, 11, '高于上限夹回 11');
    assert.equal(normalizeCapsule({ pillFz: 'abc' }).pillFz, 7, '非法值回落默认');
    assert.equal(normalizeCapsule({ pillFz: 10.6 }).pillFz, 11, '取整（客户端拼进 font-size）');
    /* 比原来的 10 号还小两档必须存在（用户明确要求再小两号）。 */
    assert.ok(normalizeCapsule({ pillFz: 7 }).pillFz === 7, '7 号档必须真的能存下来（不小于下限）');
    /* 与占位小球分开存：改 pillFz 不能动 dockH，反之亦然。 */
    const a = normalizeCapsule({ dockH: 10, pillFz: 11 });
    assert.equal(a.dockH, 10);
    assert.equal(a.pillFz, 11);
    assert.equal(normalizeCapsule({ dockH: 8 }).pillFz, 7, '没给 pillFz 时回落默认，不跟着 dockH 走');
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
    const helper = /function capFzOf\(capsule\)[\s\S]{0,400}?Math\.min\(11, Math\.max\(7, n\)\)/.exec(client);
    assert.ok(helper !== null, '客户端也要夹到 7–11（后端会夹，前端不能先渲染出界值）');
    assert.match(client, /function capNextFzOf\(current\)/, '要有「下一档」轮换函数');
    assert.match(client, /style: \{ fontSize: `\$\{capFzNow\}px` \}/,
        '档位必须以内联 font-size 落到真胶囊上（pillFz 生效的唯一途径）');
    assert.match(client, /"data-fz": capFzNow/, 'data-fz 方便排查当前档');

    const at = client.indexOf('function UsageBadgeActive(');
    assert.notEqual(at, -1, '要有 UsageBadgeActive');
    const nextFn = client.indexOf('\nfunction ', at + 10);
    const comp = strip(client.slice(at, nextFn === -1 ? undefined : nextFn));
    assert.match(comp, /setCapFz\(next\)/, '长按换档要本地先换');
    assert.match(comp, /writeCapsule\(\{ pillFz: next \}\)/, '换档后要落库（不是只改本地）');
    const localAt = comp.indexOf('setCapFz(next)');
    const writeAt = comp.indexOf('writeCapsule({ pillFz: next })');
    assert.ok(localAt > 0 && writeAt > localAt, '必须先本地生效再落库');
    assert.match(comp, /setCapFz\(previous\)/, '写失败必须回滚到上一个值');
    /* 用户 2026-12-17 更正：点击 = 展开面板（主操作），长按 = 换尺寸（低频操作）。 */
    const clickAt = comp.indexOf('const onClick = () => {');
    const clickBody = comp.slice(clickAt, clickAt + 400);
    assert.match(clickBody, /setOpen\(/, '点击必须展开/收起面板（主操作保持原样）');
    assert.equal(/cycleSize\(\)/.test(clickBody), false, '点击不得换尺寸 —— 换尺寸放在长按');
    const downAt = comp.indexOf('const onPointerDown =');
    const downBody = comp.slice(downAt, downAt + 400);
    assert.match(downBody, /setTimeout\(fireLongPress, 500\)/, '长按（pointer 计时 500ms）触发换档');
    assert.match(comp, /const fireLongPress = \(\) => \{[\s\S]{0,120}?cycleSize\(\)/, '长按触发换档');
    assert.match(comp, /onPointerDown,/, '按钮要挂 pointer 长按');
    assert.match(comp, /fired/, '长按触发后随后的 click 不能再展开面板（否则一次长按 = 换档 + 又开面板）');
    assert.match(comp, /onContextMenu:/, '桌面右键也要能换档');
    assert.match(comp, /长按换尺寸/, '提示文案要说明「长按换尺寸」');
    /* 根因（2026-12-18 用户报障）：UsageBadgeActive 没解构 writeCapsule，长按永远走
       「尺寸要在插件里调」分支 —— 长按必须能直接调，不能限制只能在插件里调。 */
    assert.match(comp, /const \{[^}]*writeCapsule[^}]*\} = props/, 'UsageBadgeActive 必须从 props 解构 writeCapsule，否则长按只提示去插件里调');
    assert.match(comp, /writeCapsule\(\{ pillFz: next \}\)/, '长按必须真的写 pillFz');
    /* 回执改成浮动提示框：同行回执会被截断（用户 2026-12-18）。 */
    assert.match(client, /className: "dim-jh-capToast"/, '换档回执要用浮动提示框，不能塞在胶囊同行');
    assert.match(client, /function renderCapToast\(/, '要有 renderCapToast 浮动提示组件');
    assert.equal(/\.dim-jh-dockNotice/.test(client), false, '同行截断回执 .dim-jh-dockNotice 已废弃，不应残留');
}

// ── ④ 设置页：同一份字段 ────────────────────────────────────────────────
{
    const page = strip(html);
    assert.match(page, /pillFz:7\}/, 'CAP_DEF 的默认值要与后端一致（7）');
    assert.match(page, /window\.capSetPill = function/, '设置页也要能调真胶囊字号');
    /* 2026-12-20 抽屉重排：档位由 segs() 统一生成，列表与回调名作为实参传入。
       断言改为「同一组档位 + 回调确实是 capSetPill」，语义不变。 */
    assert.match(page, /segs\('积分胶囊（显示余额那颗）',\[7,8,9,10,11\]/,
        '设置页的档位要与客户端同一组');
    assert.match(page, /pillFz:Math\.round\(u\.pillFz\|\|7\)/, '保存时要把 pillFz 一起带上');
    assert.match(page, /'capSetPill'/, '档位按钮要真的调 capSetPill');
}

console.log('cap-pill-size ✓ pillFz 7–11 / 不写死高度 / 点击开面板、长按换档 / 失败回滚 / 与 dockH 分开');
