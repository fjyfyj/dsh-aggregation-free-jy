// 用户 2026-12-14 要求：
//   「在各个渠道的卡片那里再加一个按钮，就是只连接不领取的吧。
//     关掉之后就不自动领取，但是还继续连接着。
//     现在不是有个按钮是只领取，但是不使用它的模型吗？再加一个只连接不领取的。」
//
// ## 为什么这是**第四**个渠道级开关，而不是改现成的那个
//
// 已有三个，语义各不相同，每一个都有用户明确要维护的场景：
//
// | 开关 | 连接/续期 | 自动领取 | 模型路由 |
// | --- | --- | --- | --- |
// | 卡片右上 `{on:false}`（停用此渠道的模型） | ✓ | ✓ | ✗ |
// | 「管理渠道」`{frozen:true}`（冻结） | ✗ | ✗ | ✗ |
// | 模型黑名单（模型管理里关某个模型） | ✓ | ✓ | 部分 ✗ |
// | **本闸门** `{claimDisabled:true}` | ✓ | **✗** | ✓ |
//
// 合并任意两个都会让用户失去一种组合 —— 所以本闸门按「四件互不覆盖」验收。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../../lib/ui/zhishu.html');
const server = read('../../lib/openai-gateway/server.js');
const pool = read('../../lib/account-pool.js');
const store = read('../../lib/jet-hub-store.js');
const rpc = read('../../lib/jet-hub-rpc.js');
const idx = read('../../lib/index.js');
const auto = read('../../lib/auto-checkin.js');

/** 剥掉注释再匹配：否则「注释里写了这个词」也算通过（本仓库踩过 6 次）。 */
const stripComments = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

const poolCode = stripComments(pool);
const idxCode = stripComments(idx);
const autoCode = stripComments(auto);
const htmlCode = stripComments(html);

// ── ① 账号池：字段、读写、落盘 ──────────────────────────────────────────
{
    assert.match(poolCode, /claimDisabledCache\s*=\s*\{\}/, '要有一张独立的 claimDisabled 表');
    assert.match(poolCode, /claimDisabledFor\(provider\)/, '要有读方法');
    assert.match(poolCode, /setClaimDisabled\(provider, disabled\)/, '要有写方法');
    /* 写入必须走同一条「只认显式 true / false 删键」的口径。 */
    /* ⚠️ 按**函数边界**取，不能用「起点 + 固定长度」：那样会把下一个方法
       （`setProviderClosed`）一起圈进来，下面那条「不许调 providerClosed」就会误报。
       写这闸门时踩过一次。 */
    const setterStart = poolCode.indexOf('async setClaimDisabled(');
    /* 切到**下一个类方法**（缩进 4 空格的 `xxx(`）为止。别用「某个已知方法名」当右界：
       类里方法的先后顺序改过几次，用名字当界会切错（写这闸门时踩了两次）。 */
    const nextMethod = /\n {4}(?:async )?[A-Za-z_][A-Za-z0-9_]*\(/g;
    nextMethod.lastIndex = setterStart + 10;
    const hit = nextMethod.exec(poolCode);
    assert.ok(hit !== null, '找不到 setClaimDisabled 之后的下一个方法，正则可能失效');
    const setter = poolCode.slice(setterStart, hit.index);
    assert.ok(setter.length > 300 && setter.length < 2500, `取到的 setClaimDisabled 源码长度异常：${setter.length}`);
    assert.match(setter, /=== disabled\)\s*return/, '重复写入要短路（与 setProviderClosed 同形）');
    assert.match(setter, /delete next\[provider\]/, 'false 要删键，不留 false 噪音');
    /* ⚠️ 绝不能牵连 providerClosed —— 那是「停用整个渠道」。 */
    assert.equal(/setProviderClosed\s*\(/.test(setter), false,
        'setClaimDisabled 不许调 setProviderClosed（那是另一件事，会把渠道整个停掉）');
}

// ── ② 落盘：store schema + 三处归一化 ──────────────────────────────────
{
    const storeCode = stripComments(store);
    assert.match(storeCode, /claimDisabled: Schema\.dict/, 'schema 要有 claimDisabled');
    const normCount = (storeCode.match(/claimDisabled: sanitizeProviderClosed\(/g) ?? []).length;
    assert.equal(normCount, 3, `三处归一化（读文档 / 归一 / 回退）都要带上它，实际 ${normCount} 处`);
    /* 与 providerClosed **共用同一个清洗函数**：口径必须逐字一致。 */
    assert.match(storeCode, /claimDisabled: sanitizeProviderClosed\(state\.claimDisabled\)/,
        '必须复用 sanitizeProviderClosed（只认显式 true），不能另写一份');
}

// ── ③ 自动领取循环：跳过、但要与「需手动签到」分开 ─────────────────────
{
    assert.match(autoCode, /deps\.isClaimDisabled\?\.\(provider\)/, '自动领取要查这个判据');
    const at = autoCode.indexOf('deps.isClaimDisabled?.(provider)');
    const branch = autoCode.slice(at, at + 600);
    assert.match(branch, /'只连接不领取'/, '要给出可读的跳过原因');
    /* ⚠️ 不能进 unretryable：那是「本轮到别再试」，而用户随时可能改这个开关；
       一旦粘在 unretryable 里，同一轮内改了也要等下一轮才生效。 */
    assert.equal(/unretryable\.add\(provider\)[\s\S]{0,20}continue/.test(branch.slice(0, branch.indexOf('isAutoCheckinExcluded'))),
        false, '不能被塞进 unretryable（那是「上游有代价、永远别领」，本开关是用户可随时改的意图）');
    /* 与既有的「需手动签到」必须是两段，不能合并成一个判据。 */
    assert.match(branch, /isAutoCheckinExcluded\(provider\)/, '要与「需手动签到」分开两段');
}

// ── ④ 装配层：判据注入（与 isProviderFrozen 同一处）────────────────────
{
    assert.match(idxCode, /isClaimDisabled: \(channelId\) =>/, 'extras 要注入 isClaimDisabled');
    const hook = idxCode.slice(idxCode.indexOf('isClaimDisabled: (channelId) =>'), idxCode.indexOf('isClaimDisabled: (channelId) =>') + 400);
    assert.match(hook, /pool\.claimDisabledFor\(channelId\)/, '判据要读账号池');
    assert.match(rpc, /isClaimDisabled:/, 'autoCheckin 的 deps 要接上它');
}

// ── ⑤ 网关：独立的 PATCH 分支，不许与 on / frozen 混 ───────────────────
{
    const srv = stripComments(server);
    assert.match(srv, /typeof body\.claimDisabled === 'boolean'/, '网关要收 claimDisabled');
    const at = srv.indexOf("typeof body.claimDisabled === 'boolean'");
    const branch = srv.slice(at, at + 220);
    assert.match(branch, /bridge\.setChannelClaimDisabled\(/, '要走独立方法');
    /* 顺序不重要，但**必须三个分支都在**：合成一个会让一种意图顶掉另一种。 */
    const patchBlock = srv.slice(srv.indexOf('const channelMatch'), srv.indexOf('/channels/:id/accounts/order'));
    for (const f of ['frozen', 'claimDisabled', 'body.on']) {
        assert.match(patchBlock, new RegExp(f.replace('.', '\\.')), `PATCH 分支里要有 ${f}`);
    }
    assert.match(idxCode, /async setChannelClaimDisabled\(channelId, claimDisabled\)/, 'bridge 方法要实现');
    /* 同上：按下一个**对象方法**边界切（缩进 8 空格的 `xxx(`），不用固定长度。 */
    const implStart = idxCode.indexOf('async setChannelClaimDisabled(');
    assert.ok(implStart > 0, '找不到 setChannelClaimDisabled 实现');
    const nextMember = /\n {8}(?:async )?[A-Za-z_][A-Za-z0-9_]*\(/g;
    nextMember.lastIndex = implStart + 10;
    const implHit = nextMember.exec(idxCode);
    assert.ok(implHit !== null, '找不到 setChannelClaimDisabled 之后的下一个方法');
    const impl = idxCode.slice(implStart, implHit.index);
    assert.ok(impl.length > 200 && impl.length < 2000, `实现切片长度异常：${impl.length}`);
    assert.equal(/pool\.setProviderClosed\(/.test(impl), false,
        '不许顺带动 providerClosed（那会连模型一起停掉）');
    assert.equal(/broadcastCatalogChanged/.test(impl), false,
        '本开关不改模型目录，不该广播（会让选择器白重读一遍）');
}

// ── ⑥ /channels 要回传这个字段（否则卡片永远显示默认值）───────────────
{
    assert.match(idxCode, /claimDisabled: \(\(\) => \{[\s\S]{0,200}claimDisabledFor\(d\.id\)/,
        '/channels 的每条渠道要带 claimDisabled');
}

// ── ⑦ 界面：一个开关、正向语义、失败回滚 ───────────────────────────────
{
    assert.match(htmlCode, /id="chClaim"/, '卡片上要有这个开关');
    assert.match(htmlCode, /claimDisabled: c\.claimDisabled === true/, 'chNormalize 要带上字段');
    assert.match(htmlCode, /window\.dshCall\('\/channels\/'\+encodeURIComponent\(c\.id\), \{method:'PATCH', body:\{claimDisabled:/,
        '要真的 PATCH 落库');
    /* 失败要回滚，不留假成功。 */
    const handler = htmlCode.slice(htmlCode.indexOf('var csw=document.getElementById'),
        htmlCode.indexOf('var csw=document.getElementById') + 3000);
    assert.match(handler, /self\.checked=wantClaim/, '失败要回滚勾选状态');
    /* 关掉之后要说清「连接与模型都照旧」，否则用户不敢点。 */
    assert.match(handler, /账号仍连接、模型仍可用/, '提示要讲清副作用范围');
}

// ── ⑧ 四件互不覆盖：卡片上那两个开关必须是两个控件 ─────────────────────
{
    const cardAt = htmlCode.indexOf('id="chCard"');
    const card = htmlCode.slice(cardAt, cardAt + 3000);
    assert.match(card, /id="chSw"/, '原有的「停用此渠道模型」开关要留着');
    assert.match(card, /id="chClaim"/, '新开关要在同一张卡上');
    assert.notEqual(card.indexOf('id="chSw"'), card.indexOf('id="chClaim"'), '必须是两个不同的控件');
}

console.log('✓ 渠道「只连接、不领取」：独立开关 / 落盘 / 自动领取跳过 / 与冻结和停用互不覆盖');
