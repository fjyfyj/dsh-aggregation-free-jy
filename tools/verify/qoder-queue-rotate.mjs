import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Qoder 排队的两个行为契约（用户 2026-12-05 报障：「Qoder 中国版一直思考中、十几分钟不出」）。
//
// ## 真实现场（探针 /tmp/qoder-probe.log 抓到的）
//
// ```
// 16:27:58 准备请求 account=qodercn-a4ba5c0f
// 16:28:08 准备请求 account=qodercn-a4ba5c0f   ← +10.6s
// 16:28:19 准备请求 account=qodercn-a4ba5c0f   ← +10.8s
// …连续 16 次，全部同一个账号，无一条「请求失败」…
// ```
//
// 上游一直回 `QUEUE`(10605)，插件等 ~10s（`retryAfter`）后在**同一个账号**上重试，
// 而同池里的第二个号（`0cbe1415`）**一次都没被试过**。用户看到的就是「永远在思考」。
//
// ## 契约
//
// ① 排队时**先换号**，别死等同一个（有别的号可用时）；
// ② 排队等待默认必须**可见**（`visible`：每 5 秒一个心跳帧 + 排队提示），
//    不能用 `wait`（完全静默 ⇒ 界面只能显示「思考中」，与卡死同形）。

const src = readFileSync(new URL('../../lib/qoder-adapter.js', import.meta.url), 'utf8');

// ── ① 排队分支必须先尝试换号 ──
{
  // 定位排队分支（`parseQoderQueueError` 命中后的那一段）
  const queueAt = src.indexOf('const queueInfo = parseQoderQueueError(errorText);');
  assert.ok(queueAt > 0, '应能定位排队分支');
  const branch = src.slice(queueAt, queueAt + 6000);

  const switchAt = branch.indexOf('switchAccountOnQuota(options, triedAccounts, activeAccountId, \'other\')');
  const waitAt = branch.indexOf('waitForQueueFrames(queueInfo,');
  assert.ok(switchAt > 0, '排队分支必须尝试 switchAccountOnQuota 换号');
  assert.ok(waitAt > 0, '排队分支仍要保留 waitForQueueFrames（无号可换时才等）');
  assert.ok(switchAt < waitAt, '必须先换号、换不到再等 —— 顺序反了就等于死等同一个号');

  // ⚠️ 换号后必须 `continue`（回外层 for(;;) 重发）。`break` 会跳出外层循环 ⇒ 空回答。
  const afterSwitch = branch.slice(switchAt, waitAt);
  assert.match(afterSwitch, /\bcontinue;/,
    '换号后必须 continue 回外层 for(;;) 重发（break/return 会结束整条流 ⇒ 用户看到空回答）');
  assert.doesNotMatch(afterSwitch, /\bbreak;/,
    '换号后不得用 break（会结束整条流）');

  // ⚠️ 换号前要关掉排队那条响应体，否则并发会话越积越多 ⇒ 上游更容易判排队（自激）。
  assert.match(afterSwitch, /response\.body\?\.cancel/,
    '换号前必须关闭排队响应体（不关会累积上游会话，反过来加剧排队）');
}

// ── ② 默认排队档必须是 visible ──
{
  const { resolveQueueWaitMode } = await import('../../lib/qoder-adapter.js');
  // 环境变量没设时取默认
  const saved = process.env.DSH_QODER_QUEUE_WAIT_MODE;
  delete process.env.DSH_QODER_QUEUE_WAIT_MODE;
  try {
    assert.equal(resolveQueueWaitMode(), 'visible',
      '默认排队档必须是 visible（wait 完全静默 ⇒ 界面只显示「思考中」，与卡死同形）');
  } finally {
    if (saved !== undefined) process.env.DSH_QODER_QUEUE_WAIT_MODE = saved;
  }

  // 显式选 wait 仍要生效（有些客户端对未知字段敏感）
  process.env.DSH_QODER_QUEUE_WAIT_MODE = 'wait';
  try {
    assert.equal(resolveQueueWaitMode(), 'wait', '显式 wait 仍须生效');
  } finally {
    if (saved === undefined) delete process.env.DSH_QODER_QUEUE_WAIT_MODE;
    else process.env.DSH_QODER_QUEUE_WAIT_MODE = saved;
  }
}

// ── ③ 默认排队上限必须是 3 分钟，不是 30 分钟 ──
{
  assert.match(src, /const DEFAULT_QUEUE_TIMEOUT_MS = 3 \* 60_000;/,
    '默认排队上限必须是 3 分钟（原 30 分钟会让一次排队把请求锁死半小时）');
  assert.doesNotMatch(src, /return 30 \* 60_000;/,
    '不得再出现「默认 30 分钟」的直写字面量');
}

console.log('qoder-queue-rotate ✓ 排队先换号 / 换号后 continue 不结束流 / 关响应体 / 默认 visible + 3 分钟');