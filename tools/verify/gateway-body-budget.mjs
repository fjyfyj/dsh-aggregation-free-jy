// 网关请求体预算：`BODY_LIMIT` 必须容得下图片声明，又不得大到能 OOM 手机。
//
// ## 为什么需要这条
//
// 2026-12-16 审查：`BODY_LIMIT` 曾是 300 MiB，是为了容下
// `DEFAULT_IMAGE_LIMITS.maxMessageImageBytes = 200 MiB` 反推出来的。但
// `readJson` 的峰值内存是请求体的 2~3 倍（`Buffer.concat` 一份 + `toString('utf8')`
// 的 UTF-16 字符串一份 + 解析后的对象一份），300 MiB ⇒ 峰值 0.9~1.2 GB，
// 在手机上足以把进程 OOM 掉。而 `size > limit` 是**边读边判**的 ⇒ 上限本身就是
// 内存峰值的硬约束。
//
// ## 三段判据（各自独立，不能互替）
//
// 1. **够用**：`BODY_LIMIT ≥ maxMessageImageBytes × 4/3 + 余量`。
//    否则「单张 20 MiB」这类声明在真实链路上永不可达（Issue IKKUBJ 的原形态）。
// 2. **有界**：`BODY_LIMIT ≤ 96 MiB`。防止有人又把它调回 300 MiB。
// 3. **预检真实存在**：`readJson` 里必须有 `content-length` 前置判断，
//    且**在 `request.on('data')` 之前** reject —— 否则超大 body 会先被读起来。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BODY_LIMIT } from '../../lib/openai-gateway/server.js';
import { DEFAULT_IMAGE_LIMITS } from '../../lib/openai-gateway/images.js';

const MiB = 1024 * 1024;
const SERVER_SRC = readFileSync(new URL('../../lib/openai-gateway/server.js', import.meta.url), 'utf8');

// ── 判据 1：够用 ────────────────────────────────────────────────────────────
const imageBytes = DEFAULT_IMAGE_LIMITS.maxMessageImageBytes;
const base64Bytes = Math.ceil(imageBytes * 4 / 3);
const SLACK = 8 * MiB; // 文本 + tools + JSON 外壳的余量
assert.ok(
  BODY_LIMIT >= base64Bytes + SLACK,
  `BODY_LIMIT (${BODY_LIMIT / MiB} MiB) 必须 ≥ maxMessageImageBytes 的 base64 形态 `
  + `(${(base64Bytes / MiB).toFixed(1)} MiB) + 余量 (${SLACK / MiB} MiB) —— `
  + '否则图片声明在真实链路上不可达（Issue IKKUBJ）',
);

// ── 判据 2：有界（手机内存） ────────────────────────────────────────────────
const HARD_CAP = 96 * MiB;
assert.ok(
  BODY_LIMIT <= HARD_CAP,
  `BODY_LIMIT (${BODY_LIMIT / MiB} MiB) 超过手机上的安全上限 (${HARD_CAP / MiB} MiB)：`
  + 'parse 峰值是 body 的 2~3 倍，会 OOM',
);

// ── 判据 3：content-length 预检真实存在，且在读取 body 之前 ─────────────────
const readJsonStart = SERVER_SRC.indexOf('function readJson(');
assert.ok(readJsonStart > 0, 'readJson 必须存在');
const readJsonBody = SERVER_SRC.slice(readJsonStart, readJsonStart + 3000);

const declaredIdx = readJsonBody.indexOf("headers['content-length']");
const dataListenerIdx = readJsonBody.indexOf("request.on('data'");
assert.ok(declaredIdx > 0, 'readJson 里必须有 content-length 前置判断');
assert.ok(dataListenerIdx > 0, 'readJson 里必须有 request.on("data")');
assert.ok(
  declaredIdx < dataListenerIdx,
  'content-length 预检必须写在 request.on("data") 之前 —— 否则超大 body 会先被读起来再拒',
);

// ⚠️ 明细先打印，`: ok` **必须是最后一行** —— regress.sh 用 `tail -1` 取结论，
// 末尾若是一条数据行，闸门会被判成失败（本闸门第一版就这样错过一次）。
console.log(`  BODY_LIMIT             = ${BODY_LIMIT / MiB} MiB`);
console.log(`  maxMessageImageBytes   = ${imageBytes / MiB} MiB`);
console.log(`  base64 形态            = ${(base64Bytes / MiB).toFixed(1)} MiB`);
console.log(`  余量                   = ${((BODY_LIMIT - base64Bytes) / MiB).toFixed(1)} MiB`);
console.log('gateway-body-budget: ok');
