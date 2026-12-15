// 网关主密钥不得留在浏览器可见的 URL 里。
//
// ## 为什么
//
// `zhishu.html` 由 `jet-hub.js` 以 `?api=...&key=<网关主密钥>` 注入 iframe。
// 那个 key 同时是 `/v1/*` 的 Bearer 与 `/dsh/*` 的 `X-Device-Key` —— 拿到它等于拿到
// 全部账号的调用权。而它出现在 URL 里就会进：地址栏、历史记录、WebView 的
// back-forward 缓存，以及任何一次截图。
//
// 现在页面读完参数后会 `history.replaceState` 把它从地址栏抹掉（值已存进 localStorage，
// 功能不受影响）。本闸门锁住这段逻辑，防止被后续重构悄悄删掉。
//
// ## 判据
//
// 1. 页面里存在把 `key` 排除掉的 `history.replaceState` 调用；
// 2. 抹除发生在**读取参数之后**（否则 key 还没读到就被删，面板会连不上）；
// 3. `api` 参数**不被**抹掉（用户要能在地址栏看见连的是哪台）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

// ── 判据 1：存在排除 key 的 replaceState ───────────────────────────────────
const replaceIdx = html.indexOf('history.replaceState');
assert.ok(replaceIdx > 0, 'zhishu.html 必须用 history.replaceState 把 key 从 URL 抹掉');

// 取 replaceState 前后一段，确认过滤条件是 `!== 'key'`
const around = html.slice(Math.max(0, replaceIdx - 600), replaceIdx + 400);
assert.match(
  around,
  /k\s*!==\s*'key'|k\s*!=\s*"key"/,
  'replaceState 的过滤条件必须把 key 排除掉（`k !== \'key\'`）',
);

// ── 判据 2：抹除在读取参数之后 ─────────────────────────────────────────────
// 读取参数的特征：解析 location.search 或读 pa.api
const readIdx = html.indexOf("location.search.replace");
assert.ok(readIdx > 0, 'zhishu.html 必须解析 location.search');
assert.ok(
  readIdx < replaceIdx,
  '必须先读完参数再抹 URL —— 顺序反过来会导致 key 还没取到就被删，面板连不上网关',
);

// ── 判据 3：api 不被抹掉 ──────────────────────────────────────────────────
assert.match(
  around,
  /k\s*!==\s*'key'/,
  '过滤条件只能排除 key，不能把 api 一起抹掉',
);
assert.ok(
  !/k\s*!==\s*'key'\s*&&\s*k\s*!==\s*'api'/.test(around),
  'api 必须保留在 URL 里（用户要能看见连的是哪台）',
);

// ── 判据 4：key 仍然被写进 localStorage（抹 URL 不能抹掉功能） ──────────────
assert.match(
  html,
  /localStorage\.setItem\(LS,\s*JSON\.stringify\(cfg\)\)/,
  'key 必须仍存进 localStorage —— 只抹 URL，不能因此丢掉登录态',
);

console.log(`  replaceState 位置 = ${replaceIdx}, 参数解析位置 = ${readIdx}`);
console.log('key-not-in-url: ok');
