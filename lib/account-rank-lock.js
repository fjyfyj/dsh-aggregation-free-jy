/**
 * 账号级精确临期排序 + 排序更新周期 + 锁轮（2026-12-26 用户需求）。
 *
 * 解决的问题（用户原话）：
 * 「同一个号有 1 月到期的，另一个号有 12/31 到期的，结果一直烧 1 月的，12/31 的一直不用，卡住了」
 * 以及「两个号临期接近时，用完 1 号的就立马切到 2 号，来回跳太繁琐、丢了上下文缓存」。
 *
 * 做法（与渠道级「排序缓存 rankCacheMs + 锁轮 lockRounds」完全对称）：
 * - 排序缓存（accountRankCacheMs）：每个 scope（`provider::sessionId` 或 provider）记住上次算出的账号顺序，
 *   在 `accountRankCacheMs` 内沿用该顺序（过滤掉已被换号排除/不可用的号），到期或成员变化时重算。
 * - 锁轮（accountLockRounds）：选中某账号成功后锁定固定轮数，轮数内不因「别的号临期更近」主动换号；
 *   **报错/限流/不可用（不在 candidates 里）立即解除锁定换号**。
 */

/** 从原始 CreditBalance 提取「剩余 > 0 且未过期积分包」的最早到期毫秒（无日期包视为无穷大）。 */
export function earliestExpiryMsOf(balance, now = Date.now()) {
  const pkgs = Array.isArray(balance?.packages) ? balance.packages : [];
  let min = Number.POSITIVE_INFINITY;
  for (const p of pkgs) {
    if (!p || p.active === false) continue;
    const remain = Number(p.remaining);
    if (!Number.isFinite(remain) || remain <= 0) continue;
    const end = Number(p.deductionEndTime);
    // 没有到期时刻或无效时间戳 → 永久/长期包，不作为「临期」排前面
    if (!Number.isFinite(end) || end <= 0) continue;
    if (end <= now) continue; // 已过期的不算
    if (end < min) min = end;
  }
  return min;
}

/** 按「档位 → 最早到期时刻 → 手动顺序」排序（strictManualOrder 时档位只判可用、按手动序）。 */
export function rankByTrueExpiry(accounts, balanceOfFn, options = {}) {
  const now = options.now ?? Date.now();
  return accounts
    .map((account, index) => {
      const entry = balanceOfFn(account);
      const tier = options.tierOf(entry, options);
      const earliest = entry?.ok ? earliestExpiryMsOf(entry.balance, now) : Number.POSITIVE_INFINITY;
      return { account, index, tier, earliest };
    })
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (!options.strictManualOrder && a.earliest !== b.earliest) return a.earliest - b.earliest;
      return a.index - b.index;
    })
    .map((x) => x.account);
}

/** 每个 provider 一个实例（放选号器实例上即可，跨会话按 sessionId 隔离锁轮）。 */
export class AccountRankLockManager {
  constructor() {
    this.locks = new Map();       // scopeKey -> { accountId, remaining }
    this.rankCache = new Map();   // cacheKey -> { at, order: string[] }
  }

  /** 选出本轮账号：先处理锁轮，再处理排序缓存。 */
  pick(scopeKey, cacheKey, rankedIds, lockRounds, cacheMs, now = Date.now(), isUsable = () => true) {
    // 1) 锁轮检查（锁的号仍在可用候选中才继续用；不在说明已被限流/排除 ⇒ 立即解锁）
    if (lockRounds > 0) {
      const lock = this.locks.get(scopeKey);
      if (lock && lock.remaining > 0 && rankedIds.includes(lock.accountId)) {
        lock.remaining -= 1;
        return lock.accountId;
      }
      if (lock && !rankedIds.includes(lock.accountId)) this.locks.delete(scopeKey);
    }

    // 2) 排序缓存检查（成员指纹一致且未过期 ⇒ 沿用顺序）
    const fp = rankedIds.slice().sort().join('|');
    const hit = this.rankCache.get(cacheKey);
    if (cacheMs > 0 && hit && hit.fp === fp && now - hit.at < cacheMs) {
      const ordered = hit.order.filter((id) => rankedIds.includes(id));
      for (const id of rankedIds) if (!ordered.includes(id)) ordered.push(id);
      if (ordered.length > 0) {
        const chosen = ordered[0];
        if (lockRounds > 0) this.locks.set(scopeKey, { accountId: chosen, remaining: Math.max(0, lockRounds - 1) });
        return chosen;
      }
    }

    // 3) 用新顺序并写缓存 + 建立锁轮
    const chosen = rankedIds[0];
    if (cacheMs > 0) this.rankCache.set(cacheKey, { at: now, fp, order: rankedIds.slice() });
    if (lockRounds > 0 && chosen !== undefined) {
      this.locks.set(scopeKey, { accountId: chosen, remaining: Math.max(0, lockRounds - 1) });
    }
    return chosen;
  }

  clearScope(scopeKey) {
    this.locks.delete(scopeKey);
  }
}
