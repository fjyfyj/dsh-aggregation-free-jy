// 账号状态标签必须说真话（用户 2026-12-03 报障三连）：
//   1. 余额真的是 0 ⇒ 是「额度用尽」，不是「账号坏了 / 凭据失效」；
//   2. 额度用尽不得显示成「429 限流」（肖恩不会限流，最低 50 余额才能调一次）；
//   3. 今日额度用完后不得再显示成一笔还在的额度。
import assert from 'node:assert/strict';
import { accountStateOf, makeReason } from '../../lib/ui-shape.js';
import { fetchToterBalanceDetailed } from '../../lib/toter-credits.js';

const DAY = 86_400_000;
const utc8 = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h - 8, mi, 0, 0);
const NOW = utc8(2026, 12, 3, 18, 0);
const NEXT_DAY = utc8(2026, 12, 4, 0, 0);

// 1) 额度用尽（冻结到次日 00:00）⇒ 必须标 QUOTA_EMPTY / warn，**不是** 429
{
  const s = accountStateOf({ id: 'a', provider: 'toter', enabled: true, modelRateLimits: { m: NEXT_DAY } }, NOW, 0);
  assert.equal(s.st, 'warn', '额度用尽只算 warn（不是账号坏了）');
  assert.equal(s.reason.code, 'QUOTA_EMPTY', '★ 不得报成 RATE_LIMITED_429');
  assert.equal(s.reason.fix, 'refill', '修法是充值/等重置');
  assert.ok(!/429/.test(s.reason.msg), '文案里不得出现 429');
  assert.ok(/不是限流/.test(s.reason.msg), '要明说不是限流');
  assert.ok(/余额为 0/.test(s.reason.msg), '余额确实是 0 时才这么说');
}

// 1b) ★ 余额还有、只是这个模型用完 ⇒ 不得说「余额为 0」
{
  const s = accountStateOf({ id: 'a', provider: 'xlh', enabled: true, modelRateLimits: { m: NEXT_DAY } }, NOW, 123293);
  assert.equal(s.st, 'warn');
  assert.equal(s.reason.code, 'QUOTA_EMPTY');
  assert.ok(!/余额为 0/.test(s.reason.msg), '★ 余额还有时不得谎称余额为 0');
  assert.ok(/余额不足/.test(s.reason.msg), '余额还有时应说「余额不足」而不是「额度用尽」');
}

// 2) 真·限流（+1 小时这类非零点时刻）⇒ 仍标 RATE_LIMITED_429
{
  const s = accountStateOf({ id: 'a', provider: 'loomy', enabled: true, modelRateLimits: { m: NOW + 3_600_000 } }, NOW, 5000);
  assert.equal(s.st, 'warn');
  assert.equal(s.reason.code, 'RATE_LIMITED_429', '非零点时刻仍按限流');
  assert.ok(!/本小时配额已打满/.test(s.reason.msg), '不得再谎称「本小时」');
}

// 3) panelReason = QUOTA_EMPTY ⇒ warn（余额为 0 不是 err）
{
  const s = accountStateOf({ id: 'a', provider: 'toter', enabled: true,
    panelReason: makeReason('QUOTA_EMPTY', '余额为 0：额度已用尽', NOW) }, NOW);
  assert.equal(s.st, 'warn', '★ 余额为 0 不得标成 err');
  assert.equal(s.reason.code, 'QUOTA_EMPTY');
}

// 4) panelReason = AUTH_INVALID ⇒ 仍是 err（真正的坏账号不能被降级）
{
  const s = accountStateOf({ id: 'a', provider: 'toter', enabled: true,
    panelReason: makeReason('AUTH_INVALID', '凭据不存在或读不出来', NOW) }, NOW);
  assert.equal(s.st, 'err', '凭据失效仍必须是 err');
}

// 5) 手动停用优先级最高
{
  const s = accountStateOf({ id: 'a', provider: 'toter', enabled: false, modelRateLimits: { m: NEXT_DAY } }, NOW);
  assert.equal(s.st, 'off');
}

// 6) ★ 今日额度语义：`dailyQuota` 是**发放额**，用完不能再显示
//    构造上游报文：quota=20600（真实剩余）、permanentQuota=20600、dailyQuota=1400（今日发放）
{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/api/auth/login')) {
      return new Response(JSON.stringify({ success: true }), {
        status: 200, headers: { 'set-cookie': 'auth_token=T; Path=/' },
      });
    }
    if (u.endsWith('/api/auth/me')) {
      return new Response(JSON.stringify({ success: true, data: {
        quota: 20600, permanentQuota: 20600, dailyQuota: 1400, isVip: false,
      } }), { status: 200 });
    }
    throw new Error('unexpected ' + u);
  };
  try {
    const out = await fetchToterBalanceDetailed({ username: 'u', password: 'p' });
    const b = out.balance;
    assert.ok(b, '应读到余额');
    assert.equal(b.total, 20600, '总额取上游 quota（真实剩余）');
    assert.equal(b.daily, 0, '★ 今日额度已耗尽 ⇒ 剩余日额度必须是 0');
    assert.equal(b.grantedDaily, 1400, '发放额单独留一份（不是余额）');
  }
  finally { globalThis.fetch = origFetch; }
}

// 7) 今日额度还有剩余时，剩余 = quota - permanent
{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/api/auth/login')) {
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'set-cookie': 'auth_token=T; Path=/' } });
    }
    return new Response(JSON.stringify({ success: true, data: {
      quota: 3500, permanentQuota: 2100, dailyQuota: 1400, isVip: false,
    } }), { status: 200 });
  };
  try {
    const out = await fetchToterBalanceDetailed({ username: 'u', password: 'p' });
    assert.equal(out.balance.total, 3500);
    assert.equal(out.balance.permanent, 2100);
    assert.equal(out.balance.daily, 1400, '剩余日额度 = 3500 - 2100');
  }
  finally { globalThis.fetch = origFetch; }
}

console.log('✓ account-state-labels：额度尽 ≠ 限流 / 0 余额是 warn / 今日额度按剩余算');
