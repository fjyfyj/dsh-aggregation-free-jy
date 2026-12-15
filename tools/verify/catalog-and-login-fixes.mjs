// 四件 2026-12-12 的报障修复，逐条钉住。
// 运行：node tools/verify/catalog-and-login-fixes.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const IDX = strip(read('../../lib/index.js'));
const BASE = strip(read('../../lib/catalog-adapter.js'));
const MM = strip(read('../../lib/minimax-credits.js'));

// ---- ① 「全部关闭」不能把渠道的模型列表清空 ----
// 用户实拍：小力孩（xlh）45 个全关之后，模型管理里「已开启 0 · 已关闭 0」，再也找不到模型。
{
    assert.doesNotMatch(IDX, /showAllModels\s*&&\s*!models\.includes/,
        '全量目录不许再受「冻结/关闭」条件限制 —— 那会让「全关」的渠道 models 变空、off 也跟着空');
    assert.match(IDX, /if \(!models\.includes\(m\.id\)\) models\.push\(m\.id\)/,
        '全量目录必须无条件并进 models');
}

// ---- ② 「重新拉取目录」不能只支持 buddy ----
{
    assert.match(BASE, /catalogSources\(\)/, '目录型适配器基类必须提供 catalogSources');
    assert.match(BASE, /async refreshCatalog\(\)/, '目录型适配器基类必须提供 refreshCatalog');
    assert.match(BASE, /supported: false/, '没有可重拉的远端目录时要如实返回 supported:false');
    assert.match(IDX, /result\?\.supported === false/, '桥要把 supported:false 翻成可读原因，不能假装拉过');
}

// ---- ③ Accio：手机版网页登录不上，要写明切电脑版 ----
{
    assert.match(IDX, /needsDesktopWebMode/, '缺少 accio 的电脑版提示判据');
    assert.match(IDX, /电脑版 \/ 桌面版网页/, '提示文案要写清「切换成电脑版/桌面版网页」');
    assert.match(IDX, /channelId === 'accio'/, '这条提示只对用户实测过的那家生效（不许推广到所有渠道）');
}

// ---- ④ MiniMax：保留短重试，再加 5 分钟后台补领 ----
{
    assert.match(MM, /MINIMAX_CLAIM_LATE_RETRY_MS = 5 \* 60_000/, '5 分钟补领间隔常量缺失');
    assert.match(MM, /timer\.unref\?\.\(\)/, '5 分钟补领必须 unref，不能把宿主挂住');
    assert.match(MM, /lateRetryDone/, '5 分钟补领必须按账号+当天去重（否则连点会堆一串请求）');
    assert.match(MM, /\[1_200, 2_400\]/, '原来的短重试必须保留');
    assert.match(MM, /isRetryable\(result\) && shouldScheduleLateRetry/, '只有网络类/5xx 才安排补领');
}

// ---- 反向控制 ----
{
    const OLD = 'if (showAllModels && !models.includes(m.id)) models.push(m.id);';
    assert.match(OLD, /showAllModels/, '反向控制样本应含旧判据');
}

console.log('PASS 目录与登录修复：全关后仍列模型 / 通用重拉目录 / Accio 电脑版提示 / 5 分钟补领');
