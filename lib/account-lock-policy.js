/**
 * 账号级锁轮与排序缓存状态（按链路透传上下文 routeKey 生效，2026-12-26 用户需求）。
 *
 * 优先级：报错/限流/不可用立即换号 > 账号锁轮 > 排序缓存 > 精确临期排序。
 */
import { AccountRankLockManager } from './account-rank-lock.js';
import { aggregateRouteKey } from './aggregate-dispatch-context.js';

const policyByRoute = new Map();
const manager = new AccountRankLockManager();

/** 更新本链路（routeId）的账号级配置（由 aggregate 在 dispatch 前写入，只读内存）。 */
export function setAccountPolicyForRoute(routeId, { accountLockRounds = 3, accountRankCacheMs = 600_000 } = {}) {
    if (typeof routeId !== 'string' || routeId === '') return;
    policyByRoute.set(routeId, { accountLockRounds, accountRankCacheMs });
}

/** 供选号器读取当前上下文生效的账号级策略（非链路直连时为 null）。 */
export function activeAccountPolicy(providerId) {
    const routeKey = aggregateRouteKey();
    if (typeof routeKey !== 'string' || routeKey === '') return null;
    const cfg = policyByRoute.get(routeKey) ?? { accountLockRounds: 3, accountRankCacheMs: 600_000 };
    return {
        scopeKey: `${providerId}\u0000${routeKey}`,
        cacheKey: `${providerId}\u0000${routeKey}`,
        lockRounds: cfg.accountLockRounds,
        cacheMs: cfg.accountRankCacheMs,
        manager,
    };
}
