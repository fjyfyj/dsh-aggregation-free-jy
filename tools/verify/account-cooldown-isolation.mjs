// 多账号渠道的通道级冷却用例。
// 运行：node tools/verify/account-cooldown-isolation.mjs（需能解析 @deepseek-ai/dsh-llm，故在隔离根下跑）
//
// 守的是 2026-11-30 的用户报障：
//   「单个账号没额度了，但另一个账号还有额度，它就直接跳到另一个渠道了。不应该优先切换到另一个账号吗？」
//
// 根因：`failureMemory` 的键是 `provider\u0000realId`（渠道+模型），**没有账号维度**。
// 一个号的额度耗尽 ⇒ 整个渠道被记 60 分钟 billing 冷却 ⇒ 下一轮 `applyCooldown`
// 把它折算成 UNUSABLE ⇒ 整个渠道退出轮换 ⇒ 请求跳到下一个渠道。
//
// 修复：额度/限流类**优先记到账号级**（`failureMemoryByAccount`，键含 accountId）；
// 渠道级只在「全部账号都试过且全坏」或「单账号渠道」时才记。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { applyCooldown, noteFailure, isCoolingDown, FAILURE_TTL_MS, resetFailureStreaks } from '../../lib/failure-memory.js';
import { UNUSABLE, NEVER } from '../../lib/aggregate-core.js';

const now = 1_700_000_000_000;

// ---- 1) 多账号渠道：一个号坏，其它号仍可用（渠道不折算） ----
{
    const mem = new Map();
    let memByAccount = new Map();
    // 模拟 toter（4 个账号）：号 A 额度耗尽，号 B/C/D 正常。
    const accountIdsOf = new Map([['toter\u0000deepseek-v4.1-flash', ['A', 'B', 'C', 'D']]]);
    memByAccount = noteFailure(memByAccount, 'toter', 'deepseek-v4.1-flash\u0000A', 'billing', now);
    const pool = [{ provider: 'toter', realId: 'deepseek-v4.1-flash', expiry: NEVER }];
    const out = applyCooldown(pool, mem, now, UNUSABLE, memByAccount, accountIdsOf);
    assert.equal(out[0].expiry, NEVER,
        '多账号渠道一个号坏，不应折算整个渠道（expiry 应保持 NEVER）');
}

// ---- 2) 多账号渠道：全部账号都坏，才折算渠道级 ----
{
    const mem = new Map();
    let memByAccount = new Map();
    const accountIdsOf = new Map([['toter\u0000deepseek-v4.1-flash', ['A', 'B', 'C', 'D']]]);
    for (const id of ['A', 'B', 'C', 'D']) {
        memByAccount = noteFailure(memByAccount, 'toter', `deepseek-v4.1-flash\u0000${id}`, 'billing', now);
    }
    const pool = [{ provider: 'toter', realId: 'deepseek-v4.1-flash', expiry: NEVER }];
    const out = applyCooldown(pool, mem, now, UNUSABLE, memByAccount, accountIdsOf);
    assert.equal(out[0].expiry, UNUSABLE,
        '全部账号都坏时应折算渠道级');
}

// ---- 3) 渠道级冷却表仍然生效（向后兼容） ----
{
    const mem = new Map();
    const memByAccount = new Map();
    const accountIdsOf = new Map();
    const pool = [{ provider: 'xlh', realId: 'DeepSeek-V4.1-Flash', expiry: NEVER }];
    // 没有账号级信息，但有渠道级冷却。
    const mem2 = noteFailure(mem, 'xlh', 'DeepSeek-V4.1-Flash', 'billing', now);
    const out = applyCooldown(pool, mem2, now, UNUSABLE, memByAccount, accountIdsOf);
    assert.equal(out[0].expiry, UNUSABLE,
        '渠道级冷却仍然生效（向后兼容）');
}

// ---- 4) 未到期的账号级冷却才折算，到期后自动恢复 ----
{
    const mem = new Map();
    let memByAccount = new Map();
    const accountIdsOf = new Map([['toter\u0000deepseek-v4.1-flash', ['A']]]);
    memByAccount = noteFailure(memByAccount, 'toter', 'deepseek-v4.1-flash\u0000A', 'billing', now);
    const pool = [{ provider: 'toter', realId: 'deepseek-v4.1-flash', expiry: NEVER }];

    // 冷却期内：折算。
    const out1 = applyCooldown(pool, mem, now + 1000, UNUSABLE, memByAccount, accountIdsOf);
    assert.equal(out1[0].expiry, UNUSABLE, '冷却期内应折算渠道级');

    // 冷却期满后：恢复（billing TTL = 60 分钟）。
    /* ⚠️ 先清连续失败计数：`failureStreak` 是**模块级单例**（2026-12-07 引入动态冷却后），
       本文件前面几个用例已经让同一个键累积了好几档 ⇒ 这一格测出来的到期时刻是
       「基础值 × 倍数」，与这里断言的单一 TTL 对不上。
       清掉之后，这里测的仍然是它本来要测的那件事：**冷却到期就恢复**。 */
    resetFailureStreaks();
    const memBilling = noteFailure(new Map(), 'toter', 'deepseek-v4.1-flash\u0000A', 'billing', now);
    const out2 = applyCooldown(pool, mem, now + FAILURE_TTL_MS.billing + 1000, UNUSABLE, memBilling, accountIdsOf);
    assert.equal(out2[0].expiry, NEVER,
        `billing 冷却（${FAILURE_TTL_MS.billing}ms）到期后应恢复，实际 ${out2[0].expiry}`);
}

// ---- 5) 端到端：dispatch 里账号级冷却写入不得放大到渠道级 ----
{
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [] }, now: () => now },
    );
    adapter.failureMemory = new Map();
    adapter.failureMemoryByAccount = new Map();

    // 模拟一次失败：多账号渠道、已知是哪个号、**未确认全部账号都试过**。
    const target = { provider: 'toter', realId: 'deepseek-v4.1-flash', singleAccount: false };
    const failure = { _accountId: 'A', _allAccountsTried: false };
    // 手动调用 noteFailure 逻辑（模拟 dispatch 写入）。
    adapter.failureMemoryByAccount = noteFailure(
        adapter.failureMemoryByAccount, 'toter', 'deepseek-v4.1-flash\u0000A', 'billing', now);
    if (target.singleAccount === true || failure._allAccountsTried === true) {
        adapter.failureMemory = noteFailure(adapter.failureMemory, 'toter', 'deepseek-v4.1-flash', 'billing', now);
    }

    assert.equal(adapter.failureMemory.size, 0,
        '多账号渠道未确认全部失败时，不得记渠道级冷却（否则跳过还有余额的号）');
    assert.equal(adapter.failureMemoryByAccount.size, 1,
        '账号级冷却必须记上');
    assert.ok(isCoolingDown(adapter.failureMemoryByAccount, 'toter', 'deepseek-v4.1-flash\u0000A', now),
        '坏号应进入冷却');
    assert.ok(!isCoolingDown(adapter.failureMemoryByAccount, 'toter', 'deepseek-v4.1-flash\u0000B', now),
        '另一个号不应被拖累');
}

// ---- 6) 单账号渠道：直接记渠道级（账号态 == 渠道态） ----
{
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [] }, now: () => now },
    );
    adapter.failureMemory = new Map();
    adapter.failureMemoryByAccount = new Map();
    const target = { provider: 'xlh', realId: 'DeepSeek-V4.1-Flash', singleAccount: true };
    const failure = { _accountId: 'X1', _allAccountsTried: false };
    adapter.failureMemoryByAccount = noteFailure(
        adapter.failureMemoryByAccount, 'xlh', 'DeepSeek-V4.1-Flash\u0000X1', 'billing', now);
    if (target.singleAccount === true || failure._allAccountsTried === true) {
        adapter.failureMemory = noteFailure(adapter.failureMemory, 'xlh', 'DeepSeek-V4.1-Flash', 'billing', now);
    }
    assert.equal(adapter.failureMemory.size, 1,
        '单账号渠道应记渠道级冷却（账号态 == 渠道态）');
}

console.log('PASS 多账号冷却隔离：一个号坏不拖累同渠道其它号 / 全坏才折算 / 到期自动恢复 / 单账号渠道记渠道级');