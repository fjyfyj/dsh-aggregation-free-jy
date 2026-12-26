// 账号级真实到期排序 + 固定锁轮 + 排序更新周期守卫（2026-12-26 用户需求）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AccountRankLockManager, earliestExpiryMsOf, rankByTrueExpiry } from '../../lib/account-rank-lock.js';

const DAY = 86400_000;
const T0 = Date.UTC(2026, 11, 26, 10, 0, 0); // 固定基准时间（避免时区波动）

// 1) earliestExpiryMsOf：返回剩余 > 0 包中最早的到期时刻，忽略 0 余额/已过期/无日期永久包
{
  const bal = {
    packages: [
      { remaining: 100, active: true, deductionEndTime: T0 + 16 * DAY }, // 1/11
      { remaining: 50, active: true, deductionEndTime: T0 + 5 * DAY },   // 12/31
      { remaining: 0, active: true, deductionEndTime: T0 + 1 * DAY },    // 0 余额不算
      { remaining: 30, active: true, deductionEndTime: T0 - DAY },       // 已过期不算
      { remaining: 200, active: true },                                  // 永久包无日期不算
    ],
  };
  assert.equal(earliestExpiryMsOf(bal, T0), T0 + 5 * DAY, '要取实际最早作废的那笔积分的日期');
}

// 2) 精确排序：两个同档（都有 15 天内到期分）的号，12/31 到期的排 1/11 的前面
{
  const accounts = [
    { id: 'acc1' }, // 手动第 1：1/11 到期
    { id: 'acc2' }, // 手动第 2：12/31 到期
  ];
  const balMap = {
    acc1: { ok: true, balance: { packages: [{ remaining: 300, active: true, deductionEndTime: T0 + 16 * DAY }] } },
    acc2: { ok: true, balance: { packages: [{ remaining: 300, active: true, deductionEndTime: T0 + 5 * DAY }] } },
  };
  const ranked = rankByTrueExpiry(accounts, (a) => balMap[a.id], {
    now: () => T0,
    tierOf: () => 0, // 模拟两者同档
  });
  assert.equal(ranked[0].id, 'acc2', '12/31 到期的号必须排在 1/11 的号前面，不能死按手动顺序');

  // strictManualOrder 开启时仍按手动序
  const strict = rankByTrueExpiry(accounts, (a) => balMap[a.id], {
    now: () => T0, tierOf: () => 0, strictManualOrder: true,
  });
  assert.equal(strict[0].id, 'acc1');
}

// 3) 锁轮：锁 3 轮内即使临期排序变了也沿用同一个号；满 3 轮后允许换；不可用立即解锁
{
  const m = new AccountRankLockManager();
  const ids1 = ['acc2', 'acc1'];
  const p1 = m.pick('s1', 's1', ids1, 3, 600_000, T0);
  assert.equal(p1, 'acc2');
  // 第 2 轮另一个号变得更临期（ids 顺序变成 ['acc1','acc2']），且排序缓存过期 -> 锁轮仍保持 acc2
  const p2 = m.pick('s1', 's1', ['acc1', 'acc2'], 3, 0, T0 + DAY);
  assert.equal(p2, 'acc2', '锁轮内不因临期变化换号（保护上下文缓存）');
  const p3 = m.pick('s1', 's1', ['acc1', 'acc2'], 3, 0, T0 + 2 * DAY);
  assert.equal(p3, 'acc2');
  // 第 4 次（锁已用完）→ 按新排序换成 acc1
  const p4 = m.pick('s1', 's1', ['acc1', 'acc2'], 3, 0, T0 + 3 * DAY);
  assert.equal(p4, 'acc1', '锁满 3 轮后按最新临期排序换号');
  // 锁定账号 acc1 不可用（不在候选里，如被限流）→ 立即切可用号
  const p5 = m.pick('s1', 's1', ['acc2'], 3, 0, T0 + 4 * DAY);
  assert.equal(p5, 'acc2', '锁定号限流/不可用时立即换号不受锁轮限制');
}

// 4) 排序更新时间（缓存时间）：未过期时沿用上次顺序；过期后重排
{
  const m = new AccountRankLockManager();
  m.pick('s2', 's2', ['accB', 'accA'], 0, 10 * 60_000, T0); // 不锁轮，只开 10 分钟排序缓存
  assert.equal(m.pick('s2', 's2', ['accA', 'accB'], 0, 10 * 60_000, T0 + 5 * 60_000), 'accB', '10 分钟内沿用缓存顺序');
  assert.equal(m.pick('s2', 's2', ['accA', 'accB'], 0, 10 * 60_000, T0 + 11 * 60_000), 'accA', '超过 10 分钟排序更新时间后重排');
}

// 5) 接线检查
{
  const bs = readFileSync(new URL('../../lib/buddy-balance-selector.js', import.meta.url), 'utf8');
  assert.ok(bs.includes('#rankWithTrueExpiry'), 'BuddyBalanceSelector 要用真实到期排序');
  assert.ok(bs.includes('activeAccountPolicy('), 'BuddyBalanceSelector 要接账号锁轮与排序缓存');
  const ui = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
  assert.ok(ui.includes('setRouteAccountLockRounds') && ui.includes('setRouteAccountRankCache'), '高级设置面板要有这两个控件');
  const cs = readFileSync(new URL('../../lib/combo-store.js', import.meta.url), 'utf8');
  assert.ok(cs.includes('normalizeAccountLockRounds') && cs.includes('normalizeAccountRankCacheMs'), '归一化要有这两个字段');
}

console.log('account-expiry-lock ✓ 真实到期排序/同档不卡手动序/锁轮保缓存/排序更新周期/锁失效立即换号 全部通过');
