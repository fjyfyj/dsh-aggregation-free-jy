// 两个用户报障（2026-12-07）：
//   ① 「魔塔（魔搭）的积分都为 0 了，它为什么不显示积分余额用尽呢？应该是忘加了吧」
//   ② 「我那个链路有 8 个模型，为什么候选才 6 个？没进候选的应该在诊断里提醒」
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accountStateOf, countAccountStates, shapeAccount, makeReason } from '../../lib/ui-shape.js';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';

const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const quiet = { warn() {}, info() {}, error() {} };

// ── ① 读到余额 0 ⇒ 显示「额度已用尽」─────────────────────────────────────
{
  const acct = { id: 'a', enabled: true };
  // 读到 0：必须降级成 warn + QUOTA_EMPTY
  const zero = shapeAccount(acct, { pts: 0, buckets: [], balanceKnown: true });
  assert.equal(zero.st, 'warn', '读到余额 0 必须标成 warn（不是 ok，也不是 err）');
  assert.equal(zero.reason?.code, 'QUOTA_EMPTY', '原因码要能翻成「额度用尽」');
  assert.match(zero.reason.msg, /用尽/, '文案要说「用尽」');

  // 读不到（没有 balanceKnown）⇒ 仍是 ok，不能冤枉
  const unknown = shapeAccount(acct, { pts: 0, buckets: [] });
  assert.equal(unknown.st, 'ok', '读不到余额时不能标成「用尽」（那是两件事）');
  const undefinedPts = shapeAccount(acct, { pts: undefined, balanceKnown: false });
  assert.equal(undefinedPts.st, 'ok', 'balanceKnown=false 时不能标「用尽」');

  // 余额 > 0 ⇒ 正常 ok
  const has = shapeAccount(acct, { pts: 1234, buckets: [{ amount: 1234, kind: 'perm' }], balanceKnown: true });
  assert.equal(has.st, 'ok', '有余额时不该被这条新规则影响');

  // 已有更具体的原因时**不覆盖**（例如封禁 / 限流）
  const limited = shapeAccount({ id: 'b', enabled: true, modelRateLimits: { m: Date.now() + 3_600_000 } },
    { pts: 0, buckets: [], balanceKnown: true });
  assert.equal(limited.st, 'warn');
  assert.equal(limited.reason?.code, 'RATE_LIMITED_429', '已有原因时必须保留，不能被「余额 0」盖掉');
}

// 渠道级计数与账号卡同口径
{
  const entries = [{ id: 'a', enabled: true }, { id: 'b', enabled: true }];
  const known = new Map([['a', 0], ['b', 500]]);
  const counts = countAccountStates(entries, Date.now(), { balanceOf: (e) => known.get(e.id) });
  assert.equal(counts.warn, 1, '读到 0 的那个账号要计入「需注意」');
  assert.equal(counts.ok, 1);
  // 不传 balanceOf ⇒ 与改前行为一致（不能凭空改口径）
  const legacy = countAccountStates(entries, Date.now());
  assert.equal(legacy.ok, 2, '不传 balanceOf 时行为必须与改前一致');
}

// 装配层必须真的把 balanceKnown 传下去（漏了上面的逻辑就永远不会触发）
assert.match(idx, /balanceKnown:\s*bal !== undefined/, '`/channels` 必须传 balanceKnown');

// ── ② 候选构成：8 个成员 → 6 个进候选，其余为什么没进 ────────────────────
{
  const adapter = new AggregateAdapter({ logger: quiet }, { comboStore: { load: () => [] }, now: () => Date.now() });
  // 直接驱动私有记账路径（通过公开的 candidatesFor 太重，这里用同一份数据形状）
  adapter.candidateAudit.set('combo:x', {
    at: Date.now(), members: 8, entered: 6,
    excluded: [
      { provider: 'toter', model: 'deepseek-v4.1-flash', kind: 'no-account' },
      { provider: 'codearts', model: 'glm-5', kind: 'cooldown', untilMs: Date.now() + 60_000 },
    ],
  });
  const snap = adapter.diagnostics('combo:x');
  assert.equal(snap.candidates?.members, 8, '诊断必须回传成员总数');
  assert.equal(snap.candidates?.entered, 6, '诊断必须回传进候选数');
  assert.equal(snap.candidates?.excluded?.length, 2, '诊断必须回传每个被剔除的成员');
  assert.equal(snap.candidates.excluded[0].kind, 'no-account', '剔除原因要如实带出');

  // 没指定 modelKey 时不该凭空给一份构成
  assert.equal(adapter.diagnostics().candidates, undefined, '不指定链路时不该回传构成');
}

// 面板必须真的把它画出来，且每种 kind 都有中文文案
for (const kind of ['channel-closed', 'zero-output', 'first-token', 'cooldown', 'no-balance', 'balance-unknown', 'no-account']) {
  assert.match(html, new RegExp(`case '${kind}':\\s*return '`), `面板必须给 ${kind} 一句人话文案`);
}
assert.match(html, /这条链路配了 /, '面板要显示「配了几个候选渠道」');
assert.match(html, /本轮进入候选序/, '面板要显示「本轮进了几个」');
assert.match(html, /没进候选，原因如下/, '面板要逐条列出没进候选的原因');

// 后端要把剔除原因记进 candidateAudit（不是只在内部分账本里用一次就扔）
assert.match(readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8'),
  /#noteCandidateAudit\(/, 'candidatesFor 必须把构成记进 candidateAudit');

console.log('zero-balance-and-candidates ✓');
