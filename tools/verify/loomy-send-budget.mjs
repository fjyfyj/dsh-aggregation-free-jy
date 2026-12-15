import assert from 'node:assert/strict';
import { LoomyAdapter } from '../../lib/loomy-adapter.js';
import { bindAggregateDispatch } from '../../lib/aggregate-dispatch-context.js';

// 两个账号，都「接受连接但不返回响应头」
const accounts = [
  { entry: { id: 'acc-A' }, credential: { access_token: 'tok-A' } },
  { entry: { id: 'acc-B' }, credential: { access_token: 'tok-B' } },
];
const attempts = [];
let current = 0;
const pool = {
  getAvailableAccount: async (provider, model, tried) => {
    for (const a of accounts) if (!tried || !tried.has(a.entry.id)) return a;
    return null;
  },
  updateModelRateLimit: async () => {},
  findAccountIdByCredential: async () => 'acc-A',
};
const adapter = new LoomyAdapter({
  accountPool: pool,
  resolveCredential: async () => accounts[0].credential,
  fetchImpl: (url, init) => {
    attempts.push(Date.now());
    return new Promise((_, reject) => {
      const sig = init?.signal;
      if (sig) sig.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    });
  },
});

const BUDGET = 300; // 300ms 代表 19 秒
const t0 = Date.now();
const res = await new Promise((resolve) => {
  const it = bindAggregateDispatch(() => adapter.stream({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }] }), BUDGET)[Symbol.asyncIterator]();
  it.next().then(() => resolve('yield'), (e) => resolve(e.code || e.message));
  setTimeout(() => resolve('外层兜底'), 5000);
});
const total = Date.now() - t0;
console.log('总耗时', total, 'ms | 尝试次数', attempts.length, '| 结果', res);
/* ① 每个账号都必须被真正尝试（不能第一个号就整条渠道出局） */
assert.ok(attempts.length >= 2, `两个账号都应被尝试，实际 ${attempts.length} 次`);
/* ② 总耗时 ≈ 账号数 × 预算，而不是一直等到外层兜底 */
assert.ok(total < BUDGET * 3.5, `总耗时 ${total}ms 应 ≈ ${BUDGET}×2（不是等满外层）`);
/* ③ 结束码要能指认「慢」，不能是 HTTP_0 这种不存在的码 */
assert.ok(res === 'TIMEOUT' || res === 'RATE_LIMIT', `结束码应是 TIMEOUT/RATE_LIMIT，实际 ${res}`);
console.log('✓ loomy 每账号首字预算：两号各用 300ms，不再白等满外层');

// ── raccoon 同因同修（2026-12-08）：send 层也要按账号设硬超时 ────────────────
{
    const { RaccoonAdapter } = await import('../../lib/raccoon-adapter.js');
    const raccoonAccounts = [
        { entry: { id: 'acc-A' }, credential: { access_token: 'tok-A' } },
        { entry: { id: 'acc-B' }, credential: { access_token: 'tok-B' } },
    ];
    let sends = 0;
    const raccoonPool = {
        getAvailableAccount: async (_p, _m, tried) => {
            for (const a of raccoonAccounts) if (!tried || !tried.has(a.entry.id)) return a;
            return null;
        },
        updateModelRateLimit: async () => {},
        findAccountIdByCredential: async () => 'acc-A',
    };
    const raccoon = new RaccoonAdapter({
        accountPool: raccoonPool,
        resolveCredential: async () => racoonFirst(),
        // 「接受连接、永不返回响应头」
        fetchImpl: () => { sends += 1; return new Promise(() => {}); },
    });
    function racoonFirst() { return raccoonAccounts[0].credential; }

    const t0 = Date.now();
    const code = await new Promise((resolve) => {
        const it = bindAggregateDispatch(() => raccoon.stream({
            model: 'sn-deepseek-v4-1-flash-1017',
            messages: [{ role: 'user', content: 'hi' }],
        }), BUDGET)[Symbol.asyncIterator]();
        it.next().then(() => resolve('yield'), (e) => resolve(e.code || e.message));
        setTimeout(() => resolve('外层兜底'), 5000);
    });
    const spent = Date.now() - t0;
    assert.ok(sends >= 2, `raccoon：两个号都该被尝试，实际 ${sends} 次`);
    assert.ok(spent < BUDGET * 3.5, `raccoon：总耗时 ${spent}ms 应 ≈ ${BUDGET}×2`);
    assert.ok(code === 'TIMEOUT' || code === 'RATE_LIMIT', `raccoon：结束码应可指认「慢」，实际 ${code}`);
    console.log(`✓ raccoon 每账号首字预算：两号各用 ${BUDGET}ms（共 ${spent}ms），结束码 ${code}`);
}
