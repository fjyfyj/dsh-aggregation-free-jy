import assert from 'node:assert/strict';
import { toterExpiry } from '../../lib/aggregate-expiry.js';
import { NEVER, UNUSABLE } from '../../lib/aggregate-core.js';

// 1) 有共享读数 ⇒ 必须用它，且**不得**打上游
{
  let hits = 0;
  const cached = async () => { hits++; return { total: 1600, permanent: 0, daily: 1600 }; };
  const v = await toterExpiry({ username: 'x', password: 'y' }, cached);
  assert.equal(hits, 1, '必须查一次共享读数');
  assert.notEqual(v, UNUSABLE, '有每日额度时不得判不可用');
}

// 2) 共享读数说「没额度」⇒ 判 UNUSABLE，且不回落重查
{
  let hits = 0;
  const cached = async () => { hits++; return { total: 0, permanent: 0, daily: 0 }; };
  const v = await toterExpiry({ username: 'x', password: 'y' }, cached);
  assert.equal(hits, 1);
  assert.equal(v, UNUSABLE, '全为 0 时判 UNUSABLE');
}

// 3) 只有永久积分 ⇒ NEVER（排最后但不剔除）
{
  const cached = async () => ({ total: 21048, permanent: 21048, daily: 0 });
  const v = await toterExpiry({ username: 'x', password: 'y' }, cached);
  assert.equal(v, NEVER, '只有永久积分时是 NEVER');
}

// 4) 没注入共享读数 ⇒ 走自己的回落（不崩）
{
  const v = await toterExpiry({ username: 'nobody-xyz', password: 'wrong' }, undefined);
  assert.equal(typeof v, 'number', '无缓存时必须走回落并返回哨兵值');
}

console.log('totter-cache ✓ 共享读数优先 / 不回落重查 / NEVER 语义 / 无缓存可回落');
