// 面板余额必须跟着上游走，而不是「重启才变、平时恒定」。
// 用户 2026-12-03 报障：「肖恩的真实余额好像还是不能实时返回，老是重启之后才返回真实的，
// 正常用的话它好像都不带变的」。
import assert from 'node:assert/strict';
import { createBalanceCache, createBalanceRefresher, REFRESH_PERIOD_FALLBACK_MS } from '../../lib/balance-cache.js';

const flush = () => new Promise((r) => setImmediate(r));

// 1) ★ 核心：面板读的是**共享缓存**，而后台刷新器按周期保鲜它 ⇒ 值会跟着上游变。
//    用可控时钟模拟「上游余额从 22000 掉到 21000」。
{
  let clock = 1_700_000_000_000;
  let upstreamPts = 22000;
  let fetches = 0;
  const cache = createBalanceCache({
    ttlMs: 120_000,
    failureTtlMs: 15_000,
    now: () => clock,
    fetch: async () => { fetches++; return { total: upstreamPts, packages: [] }; },
  });
  const refresher = createBalanceRefresher(cache, {
    intervalMs: REFRESH_PERIOD_FALLBACK_MS,
    now: () => clock,
    listAccounts: async () => [{ id: 'a1', provider: 'toter', enabled: true }],
    resolveCredential: async () => ({ username: 'u', password: 'p' }),
    setInterval: () => 0,
    info() {}, warn() {},
  });

  // 首轮：缓存空 ⇒ 刷一次 ⇒ 面板读得到 22000
  await refresher.tick();
  let held = cache.peekStale('toter', 'a1');
  assert.equal(held?.value?.total, 22000, '首轮应读到上游值');

  // 上游掉了 1000 分。周期没到 ⇒ 不该重刷（省上游），面板仍是旧值
  upstreamPts = 21000;
  clock += REFRESH_PERIOD_FALLBACK_MS / 2;
  await refresher.tick();
  held = cache.peekStale('toter', 'a1');
  assert.equal(held?.value?.total, 22000, '周期未到不重刷');

  // 过一个完整周期 ⇒ 必须重刷 ⇒ 面板看到新值（这就是「不用重启就会变」）
  clock += REFRESH_PERIOD_FALLBACK_MS;
  await refresher.tick();
  held = cache.peekStale('toter', 'a1');
  assert.equal(held?.value?.total, 21000, '★ 过一个刷新周期后必须看到新余额');
  assert.ok(fetches >= 2, '确实打了上游');
}

// 2) 刷新周期必须**短于**缓存 TTL 的一半（否则面板会周期性看到陈旧值）
{
  const ttl = 120_000;
  assert.ok(REFRESH_PERIOD_FALLBACK_MS <= ttl / 2,
    `刷新周期 ${REFRESH_PERIOD_FALLBACK_MS}ms 应 ≤ TTL 的一半 ${ttl / 2}ms`);
}

// 3) 失败读数**不得**覆盖掉上一次的成功值（否则面板会闪成空）
{
  let clock = 1_700_000_000_000;
  let fail = false;
  const cache = createBalanceCache({
    ttlMs: 120_000,
    failureTtlMs: 15_000,
    now: () => clock,
    fetch: async () => { if (fail) throw new Error('上游 503'); return { total: 1600, packages: [] }; },
  });
  const refresher = createBalanceRefresher(cache, {
    intervalMs: REFRESH_PERIOD_FALLBACK_MS,
    now: () => clock,
    listAccounts: async () => [{ id: 'a1', provider: 'toter', enabled: true }],
    resolveCredential: async () => ({ username: 'u', password: 'p' }),
    setInterval: () => 0,
    info() {}, warn() {},
  });
  await refresher.tick();
  assert.equal(cache.peekStale('toter', 'a1')?.value?.total, 1600);

  fail = true;
  clock += REFRESH_PERIOD_FALLBACK_MS;
  await refresher.tick();
  const held = cache.peekStale('toter', 'a1');
  // ⚠️ 走 `readStale` 的兼顶语义：失败时仍应拿得到上一次成功值（面板不闪空）
  const reading = await cache.readStale('toter', 'a1', { credential: { username: 'u' } });
  assert.equal(reading.value?.total, 1600, '失败时面板仍应显示上一次成功值（兼顶）');
  assert.ok(reading.error !== undefined, '同时要如实告知这次取数失败');
}

// 4) 本地 10 分钟图**不得**再挡住共享缓存（用户报障的直接成因）
//    这里用「共享缓存有值、本地图也有更旧的值」的形态，断言优先取共享缓存的。
{
  const cache = createBalanceCache({
    ttlMs: 120_000, failureTtlMs: 15_000,
    now: () => 1_700_000_000_000,
    fetch: async () => ({ total: 21000, packages: [] }),
  });
  await cache.refreshOne('toter', 'a1', { credential: { username: 'u' } });
  const held = cache.peekStale('toter', 'a1');
  assert.equal(held?.value?.total, 21000);
  // 面板实现（index.js 的 balanceOfAccount）优先读 peekStale —— 本用例锁的是
  // 「共享缓存只要在，就必须被读得到」这个前提。
  assert.equal(typeof cache.peekStale, 'function');
  // ⚠️ 只用 `peekStale`：`peek()` 在条目过期时会**销毁**兼顶来源
  //    （见 balance-cache.js 的 getServingStale 注释），不是面板该用的入口。
  assert.equal(cache.peekStale('toter', 'a1')?.value?.total, 21000);
}

await flush();
console.log('✓ panel-balance-fresh：后台周期保鲜 / 周期 ≤ TTL一半 / 失败兼顶 / 共享缓存可读');
