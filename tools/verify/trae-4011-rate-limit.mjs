// TRAE 流内 4011（限流类业务码）必须①有自己的文案、②不得落 `SERVER`。
//
// ## 为什么这两条各自独立
//
// 2026-12-15 实测（两个账号 × 全部模型 × 两种 function × 跨整点与跨零点）：
// 上游一律回流内 `{"code":4011,"message":"...exceeded the rate limit..."}`，
// 换号/换模型/换通道/跨日全部无效，而同一时刻 token 续期正常 200。
//
// 所以用户能做的事**只剩「换渠道」**，这条出路必须写进文案；而归类上它既不是
// 额度（4008/1005），也不是上游 5xx —— 落 `SERVER` 会被 harness 判成可重试并
// 连发 5 次，限流期间越重试越难恢复（`dsh-connect-trae` issue #33 实测同形态）。
//
// 两条断言刻意分开：只改文案不改归类 ⇒ 第二条红；只改归类不改文案 ⇒ 第一条红。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TraeAdapter } from '../../lib/trae-adapter.js';

const SRC = readFileSync(new URL('../../lib/trae-adapter.js', import.meta.url), 'utf8');

/**
 * 取一个平铺函数的完整源码。
 *
 * ⚠️ 用「下一个 `\nfunction ` / `\n}` 边界」而不是固定长度切片：本仓库已两次
 * 因固定长度切片圈进相邻函数导致假绿/假红（见 `channel-claim-disabled.mjs` 注释）。
 */
function bodyOf(declarationLine) {
  const at = SRC.indexOf(declarationLine);
  assert.ok(at >= 0, `找不到 ${declarationLine}`);
  // 同名函数前面可能有注释，从声明行自身往后取到与之配对的收尾 `}`。
  let depth = 0;
  let started = false;
  for (let i = at; i < SRC.length; i += 1) {
    const ch = SRC[i];
    if (ch === '{') { depth += 1; started = true; }
    else if (ch === '}') {
      depth -= 1;
      if (started && depth === 0) return SRC.slice(at, i + 1);
    }
  }
  throw new Error(`${declarationLine} 没有配对的收尾花括号`);
}

// ── ① 文案：4011 必须说明「换账号/换模型/换通道都无效」，并给出路 ──
const msgBody = bodyOf('function traeStreamErrorMessage(code, message, model) {');
assert.ok(msgBody.includes('code === 4011'), 'traeStreamErrorMessage 必须单独处理 4011（不得回落到裸原文）');
const branch = msgBody.slice(msgBody.indexOf('code === 4011'));
const branchTail = branch.slice(0, branch.indexOf('if (code !== 4001)') >= 0 ? branch.indexOf('if (code !== 4001)') : branch.length);
/* ⚠️ 2026-12-18 更正：4011 的主因是「对话身份不是派生格式」。
   对照 OFM 3.1.3 实测：同一批账号在 OFM 正常、在本插件恒 4011，
   差别就在 `X-Device-Id` / `X-Machine-Id` 的派生。故文案改成
   「已按官方格式派生；仍出现才算限流」，不再断言「换账号无效」。 */
assert.ok(branchTail.includes('派生') && branchTail.includes('身份'), '4011 文案必须说明身份派生这一主因');
assert.ok(branchTail.includes('限流'), '仍要保留「确实被限流」这条可能');
assert.ok(branchTail.includes('渠道') || branchTail.includes('账号'), '4011 文案必须给出路（换账号/换渠道）');
assert.ok(!/额度已用尽|积分不足/.test(branchTail), '4011 不得被说成额度问题（额度另有 4008/1005）');

// ── ② 归类：4011 必须落 RATE_LIMIT，不得落到 SERVER 兜底 ──
const codeBody = bodyOf('function streamErrorCode(code) {');
assert.ok(codeBody.includes('code === 4011'), 'streamErrorCode 必须显式登记 4011');
assert.ok(/code === 4011\)\s*return 'RATE_LIMIT';/.test(codeBody), "4011 必须映射成 'RATE_LIMIT'");
assert.ok(!/code === 4011\)\s*return 'SERVER';/.test(codeBody), "4011 不得落到 'SERVER'（那会让 harness 连发 5 次）");

// ── ③ 真跑一遍：流内 4011 抵达用户时，文案与 error code 都必须对得上 ──
//
// 前两段是静态判据（文案存在 / 映射存在），这段证明**它在运行时真的走通**：
// 静态判据改对了但调用点没接上，正是本仓库复发多次的形态。
const SSE_4011 = [
  'event:error',
  'data:{"code":4011,"message":"We\'re sorry, your requests have exceeded the rate limit. Please wait and try again later.","extra":null}',
  '',
  'event:done',
  'data:{"finish_reason":"stop"}',
  '',
  '',
].join('\n');

const adapter = new TraeAdapter({
  credentialRef: 'TRAE_ACCOUNT_X',
  resolveCredential: async () => ({
    access_token: 'tok', uid: '1',
    machine_id: 'a'.repeat(32), device_id: 'b'.repeat(32), refresh_token: 'r',
  }),
  refresh: async () => {},
  fetchImpl: async () => new Response(SSE_4011, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
});

let caught;
try {
  for await (const _chunk of adapter.stream({ model: 'deepseek-V3', messages: [{ role: 'user', content: 'hi' }] })) { /* drain */ }
} catch (error) { caught = error; }

assert.ok(caught, '流内 4011 必须抛出错误，不得静默当成正常结束');
assert.match(String(caught.message), /code=4011/, '错误文案必须保留上游业务码（用户要能搜到同一个码）');
assert.match(String(caught.message), /渠道|账号/, '错误文案必须给出「换渠道/换账号」这条出路');
assert.equal(caught.code, 'RATE_LIMIT', "4011 对外的 error code 必须是 RATE_LIMIT，不能是误导性的 QUOTA_EXCEEDED");

console.log('trae-4011-rate-limit ✓ 4011 有专门文案（身份派生 + 限流两种可能）、归类 RATE_LIMIT、且运行时真的这样抛出');
