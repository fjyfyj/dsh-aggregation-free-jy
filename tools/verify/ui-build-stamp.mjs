// 页面「构建戳」必须由服务端注入，且页面能自己发现「我是旧版」。
// 运行：node tools/verify/ui-build-stamp.mjs
//
// 背景（2026-12-13）：连续几轮「改了前端但界面没变」，用户只能猜「是不是没生效」。
// 根因之一是页面里手写的 `JY_UI_BUILD='1.7.18'` 从没人跟着改，看不出页面新旧。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SERVER = readFileSync(new URL('../../lib/openai-gateway/server.js', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const IDX = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');

// ---- ① 服务端按 package.json 注入版本 ----
{
    assert.match(SERVER, /package\.json/, '服务端要读 package.json 拿版本');
    /* ⚠️ 这条要匹配**源码里的正则字面量**（含转义），别写成会匹配到注释的松散式样。 */
    assert.match(SERVER, /raw\.replace\(\/window\\\.JY_UI_BUILD/, '要把页面里的占位戳替换成真实版本');
    assert.match(SERVER, /buildId/, '注入值变量名 buildId');
}

// ---- ② 页面里的戳只是占位，不许再写死版本号 ----
{
    assert.match(HTML, /window\.JY_UI_BUILD = 'unknown';/, '页面里写 unknown 占位');
    assert.doesNotMatch(HTML, /JY_UI_BUILD = '1\\.[0-9]+\.[0-9]+'/, '不许再手写死版本号');
}

// ---- ③ 页面能自愈：版本不一致就 reload 一次 ----
{
    assert.match(HTML, /jy-ui-build-reloaded-/, '要有「本版本已刷过」的标记，避免无限刷新');
    assert.match(HTML, /location\.reload\(\)/, '版本不一致时自动 reload');
    assert.match(HTML, /X-Device-Key/, 'health 要带设备 Key（/dsh/* 免鉴权会 401）');
}

// ---- ④ /dsh/health 必须带 version ----
{
    assert.match(IDX, /version: PLUGIN_VERSION/, 'health 要返回插件版本');
    assert.match(IDX, /const PLUGIN_VERSION/, '要有 PLUGIN_VERSION 常量');
}

console.log('PASS 构建戳：服务端注入 / 页面占位 / 版本不一致自动 reload / health 带版本');

// ---- ⑤ 没有 v=<version> 时要 302 到带版本号的 URL（破 WebView 缓存） ----
{
    assert.match(SERVER, /searchParams\.get\('v'\) !== buildIdForUrl/, '要判断 URL 是否已带当前版本号');
    assert.match(SERVER, /writeHead\(302/, '要 302 到带 v 的同一 URL');
    assert.match(SERVER, /searchParams\.set\('v'/, '要写入 v 参数');
    assert.match(SERVER, /api/, '跳转必须保留 api/key 参数（否则页面拿不到网关地址）');
}

console.log('PASS 缓存破除：没带 v 时 302 到带版本号的 URL');
