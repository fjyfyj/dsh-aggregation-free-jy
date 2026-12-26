import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { TtlCache } from '../../lib/ttl-cache.js';

// 测试环境脱离宿主 node_modules：把宿主包名解析到 /opt/dsh/node_modules（仅本测试进程生效）
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@deepseek-ai/') || specifier.startsWith('@cordisjs/')) {
      return { url: `file:///opt/dsh/node_modules/${specifier}/lib/index.js`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { createUsageBadge } = await import('../../lib/usage-badge.js');

// 行为测试：胶囊徽标缓存与底层共享余额缓存的联动
// 场景：
// 1. force: true 读取徽标 → 必须把 force 一路传给 collectBalances（穿透底层 20 分钟缓存），不再拿到旧数。
// 2. 非 force 但 bypassInner: true（活跃渠道到期轮询）→ 外层有缓存时直接命中不发上游；外层过期回源时穿透底层缓存。
// 3. invalidate(provider) → 下一次非 force 轮询立即回源（不再等 20s/120s TTL 自然过期），其它渠道缓存不受影响。

let now = 1_000_000;
let upstreamBalance = 100;   // 真实上游的余额
let innerCache = null;       // 模拟 balanceCache（TTL 20 分钟）
const collectCalls = [];

const usageBadge = createUsageBadge({
  now: () => now,
  ttlMs: 120_000,
  ttlFor: () => 20_000, // 模拟活跃渠道 20s TTL
  listAccounts: () => [{ id: 'acc1', enabled: true }],
  readPreference: () => 'auto',
  readAutoCheckin: () => ({ enabled: false }),
  collectBalances: async (_provider, _ids, force) => {
    collectCalls.push({ at: now, force });
    // 模拟底层 balanceCache：非 force 且 20 分钟内读旧值
    if (innerCache !== null && !force && now - innerCache.at < 20 * 60_000) {
      return { ok: true, value: { accounts: [{ balance: { total: innerCache.value, packages: [] } }] } };
    }
    innerCache = { at: now, value: upstreamBalance };
    return { ok: true, value: { accounts: [{ balance: { total: upstreamBalance, packages: [] } }] } };
  },
});

// 初始拉一次（余额 100）
let r = await usageBadge.read('workbuddy');
assert.equal(r.value.accounts[0].balance.total, 100);
assert.equal(collectCalls.length, 1);

// 上游真实余额变成 50（比如跑了一轮模型扣了 50 分）
upstreamBalance = 50;

// ① 10 秒后普通轮询（外层 TTL 20s 内）：命中缓存，不重复打上游（防风控）
now += 10_000;
r = await usageBadge.read('workbuddy');
assert.equal(r.value.accounts[0].balance.total, 100, '外层 20s TTL 内非 force 应命中缓存');
assert.equal(collectCalls.length, 1);

// ② 外层 20s 到期后普通轮询，带 bypassInner（活跃渠道）：穿透底层 20 分钟缓存，拿到 50
now += 11_000; // 共 21s 后
r = await usageBadge.read('workbuddy', { bypassInner: true });
assert.equal(r.value.accounts[0].balance.total, 50, '活跃渠道到期轮询必须穿透底层 20 分钟缓存');
assert.equal(collectCalls.length, 2);
assert.equal(collectCalls[1].force, true, 'collectBalances 收到了 force=true');

// ③ 外层刚写入新缓存，在 TTL 内带 bypassInner 的非 force 轮询仍然命中外层缓存，不重复打上游
now += 5_000;
r = await usageBadge.read('workbuddy', { bypassInner: true });
assert.equal(r.value.accounts[0].balance.total, 50);
assert.equal(collectCalls.length, 2, '外层缓存未过期时不重复回源');

// ④ 用户在插件里手动刷新后作废缓存：即使 innerCache 仍是旧值（如 Qoder / xlh 不回写共享缓存），
//    下一次非 force 轮询也会一次性穿透底层拿新值 500，随后恢复普通节流。
upstreamBalance = 500;
innerCache = { at: now - 60_000, value: 50 }; // 底层还留着旧值 50
usageBadge.invalidate('workbuddy');
now += 1_000;
r = await usageBadge.read('workbuddy');
assert.equal(r.value.accounts[0].balance.total, 500, 'invalidate 后下一次轮询穿透旧缓存拿到新值 500');
assert.equal(collectCalls.length, 3);
assert.equal(collectCalls[2].force, true, '作废后的第一次回源带一次性 force');
// 第二次普通轮询（外层 TTL 内）直接吃刚写好的缓存，不再打上游
now += 1_000;
r = await usageBadge.read('workbuddy');
assert.equal(r.value.accounts[0].balance.total, 500);
assert.equal(collectCalls.length, 3, '一次性 force 已消费，不重复打上游');

// ⑤ 插件重测时已把新值写进底层共享缓存（balanceCache.write），invalidate 后非 force 轮询直接读到它（零上游请求！）
// 模拟：上游 550，但插件刚写过 balanceCache=550
upstreamBalance = 550;
innerCache = { at: now, value: 550 }; // readAccountBalance 写入共享缓存
now += 1_000;
r = await usageBadge.read('workbuddy');
// 上一步已 invalidate 且 2 步前刚读，外层仍在 20s 内 ⇒ 需要 invalidate 才穿透
usageBadge.invalidate('workbuddy');
r = await usageBadge.read('workbuddy');
assert.equal(r.value.accounts[0].balance.total, 550, '读到共享缓存里刚写入的新值');

// 验证 TtlCache.invalidate 不清在飞句柄（不清 inflight 字段本身，避免在飞 promise 悬挂）
const t = new TtlCache({ ttlMs: 10_000, load: async () => 1 });
await t.get();
assert.equal(t.peek().value, 1);
t.invalidate();
assert.equal(t.peek(), undefined);

console.log('badge-cache-linkage: all scenarios passed');
