// 用户 2026-12-13 报障：
//   「我在插件里面开启和关闭模型，在模型选择器这里没有显示，重启后它才会显示。」
//
// ## 根因
//
// 插件面板的模型开关走 `PATCH /channels/:id/models/:model` → `bridge.setModel()`，
// 它**只写盘、不发 `llm/adapters-updated`**。而对话框的模型选择器
// （`ModelCatalogDirectory`）把目录缓存进 `status === 'ready'` 就短路返回的 store，
// 只在宿主事件上才重读 ⇒ 开关落库了，选择器一直显示旧目录，只能重启。
//
// 同一件事有三处写入点，另两处（RPC 的 `model.setDisabled` / `provider.setEnabled`）
// 早就接了广播 —— **只漏了插件面板走的这一处**。
//
// 本闸门做的是**派生式普查**：凡是改「模型目录可见性」的写入点，后面都必须跟一次
// `broadcastCatalogChanged`。漏一处就会复发，所以按规则查而不是按行号点名。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const rpc = readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 剥掉注释再匹配：否则「注释里写了这个词」也算通过（本仓库踩过 6 次）。 */
const stripComments = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

const idxCode = stripComments(idx);
const rpcCode = stripComments(rpc);
const htmlCode = stripComments(html);

/**
 * 取一个方法/函数的体（从 `签名` 起到括号配平结束）。
 * 用括号计数而不是「到下一个 case 为止」：case 之间还有嵌套对象。
 */
function bodyAfter(src, signature) {
    const at = src.indexOf(signature);
    assert.notEqual(at, -1, `找不到 ${signature}`);
    let i = src.indexOf('{', at + signature.length - 1);
    if (i < 0) i = src.indexOf('{', at);
    assert.notEqual(i, -1, `${signature} 后面没有函数体`);
    let depth = 0;
    for (let j = i; j < src.length; j += 1) {
        const c = src[j];
        if (c === '{') depth += 1;
        else if (c === '}') {
            depth -= 1;
            if (depth === 0) return src.slice(i, j + 1);
        }
    }
    throw new Error(`${signature} 的函数体没有配平`);
}

// ── ① 插件面板那条路（用户报障的正是这条）必须广播 ──────────────────────
{
    const body = bodyAfter(idxCode, 'async setModel(channelId, modelId, enabled)');
    assert.match(body, /pool\.setModelDisabled\(/, '要真的写盘');
    assert.match(body, /broadcastCatalogChanged\(ctx\)/,
        'setModel 必须广播 llm/adapters-updated —— 不广播 ⇒ 选择器要重启才更新（2026-12-13 报障）');
    /* 顺序：写盘在广播之前。写失败时广播只会白打一次上游。 */
    assert.ok(body.indexOf('setModelDisabled') < body.indexOf('broadcastCatalogChanged'),
        '广播必须排在写盘之后');
    /* 与 RPC 同口径：用户主动改目录设置 ⇒ 该 provider 的目录读数立即失效。 */
    assert.match(body, /invalidateCatalogCache\(channelId\)/,
        'setModel 还要失效该 provider 的目录缓存（否则要等满 20 分钟）');
}

// ── ② 另两处已知写入点不能回退 ─────────────────────────────────────────
{
    const rpcSetDisabled = bodyAfter(rpcCode, "case 'model.setDisabled': {");
    assert.match(rpcSetDisabled, /broadcastCatalogChanged\(ctx\)/, 'model.setDisabled 的广播被删了');
    const rpcProvider = bodyAfter(rpcCode, "case 'provider.setEnabled': {");
    assert.match(rpcProvider, /broadcastCatalogChanged\(ctx\)/, 'provider.setEnabled 的广播被删了');
}

// ── ③ 派生式普查：每个改目录可见性的写入点后面都要有广播 ────────────────
{
    /* 这些调用会改变「模型选择器里看得到什么」。每个都必须配一次广播。 */
    const writers = [
        ['setModelDisabled', 'lib/index.js'],
        ['setProviderClosed', 'lib/index.js'],
        ['setModelDisabled', 'lib/jet-hub-rpc.js'],
        ['setModelsDisabled', 'lib/jet-hub-rpc.js'],
        ['clearDisabledModels', 'lib/jet-hub-rpc.js'],
    ];
    /* ⚠️ **启动自检那一路刻意豁免**：`reconcileOnBoot` 在插件装配时就跑，
       那一刻还没有任何客户端连着、选择器也还没建过，广播无处可去。
       （它同步的是「上次退出前的冻结状态」，用户重新打开时读到的是磁盘上的真值。）
       豁免按**函数边界**判，不按行号 —— 行号会漂。 */
    const bootAt = idxCode.indexOf('const reconcileOnBoot = async () =>');
    assert.notEqual(bootAt, -1, '找不到 reconcileOnBoot（豁免判据要跟着它走）');
    const bootBody = bodyAfter(idxCode.slice(bootAt), 'const reconcileOnBoot = async () =>');
    const bootStart = bootAt;
    const bootEnd = bootAt + idxCode.slice(bootAt).indexOf(bootBody) + bootBody.length;
    const inBoot = (index) => index >= bootStart && index < bootEnd;

    for (const [fn, file] of writers) {
        const src = file.endsWith('index.js') ? idxCode : rpcCode;
        const re = new RegExp(`await pool\\.${fn}\\(`, 'g');
        let m;
        let checked = 0;
        while ((m = re.exec(src)) !== null) {
            if (file.endsWith('index.js') && inBoot(m.index)) continue;
            checked += 1;
            /* 往前 1500 / 往后 1500 字符内必须能找到广播：
               `case` 体里的广播常常在 `await` 之后十来行（中间夹着日志）。 */
            const from = Math.max(0, m.index - 1500);
            const window = src.slice(from, m.index + 1500);
            assert.match(window, /broadcastCatalogChanged\(ctx\)/,
                `${file} 里 pool.${fn}(...) 附近没有 broadcastCatalogChanged —— `
                + '这一处改了目录却不会通知选择器（2026-12-13 报障的形态）');
        }
        assert.ok(checked > 0, `${file} 里应当至少有一处非启动路径的 pool.${fn}(...)`);
    }
}

// ── ④ 插件面板确实走的是那个桥接方法（别把 UI 改了、后端那条没接）────────
{
    const m = /window\.dshCall\('\/channels\/'\+encodeURIComponent\(c\.id\)\+'\/models\/'\+encodeURIComponent\(m\)/.test(htmlCode);
    assert.ok(m, '面板的模型开关要打 /channels/:id/models/:model');
    /* 服务端这条路由必须转发到 bridge.setModel（而不是自己另写一份写盘）。 */
    const server = readFileSync(new URL('../../lib/openai-gateway/server.js', import.meta.url), 'utf8');
    const serverCode = stripComments(server);
    assert.match(serverCode, /bridge\.setModel\(decodeURIComponent\(modelMatch\[1\]\), decodeURIComponent\(modelMatch\[2\]\), enabled\)/,
        '网关要把 PATCH /channels/:id/models/:model 转给 bridge.setModel');
}

console.log('✓ 模型开关落库后必须广播目录变更（插件面板那条路已接线）');
