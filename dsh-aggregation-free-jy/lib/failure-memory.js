/**
 * 跨轮次的「失败记忆」：把「上一轮已证不可用、且尚未到期」的候选移出本轮。
 *
 * ## 它解决什么
 *
 * aggregate 已经会在一轮之内「候选失败就换下一个」，但那只是**同一轮内**的
 * 切换。额度耗尽、凭据失效、被限流这类失败「这个候选自己不会好」——
 * 下一轮它大概率还是失败，而链会再一次从头试它、再一次付出那几秒的等待。
 * 本模块在**跨轮次**层面记住这类失败，让下一轮直接从候选里剔除它，直到
 * 冷却到期。
 *
 * ## 与既有机制的关系（本仓库的红线：同一语义不得两套实现）
 *
 * - **冷却时长语义**参照 `zero-output-guard.js`（目标级冷却、纯函数式、
 *   `now` 注入、不读时钟、不持久化）。
 * - **候选剔除**复用 aggregate 既有的 `UNUSABLE` 哨兵：本模块只负责「判断某
 *   个候选此刻是否在冷却」，把它临时折算成 `UNUSABLE` 的动作留给调用方——
 *   不新造「不可用」概念。
 * - **不持久化**：重启即重新试探是正确方向（用户可能已升级插件、上游可能已
 *   恢复额度）。
 *
 * ## 分级 TTL（对 OFM 语义的对齐）
 *
 * 只记「不会自己好」的四类，其余一律不记：
 * - `billing`（额度/计费）：60 分钟 —— 额度按天重置，一小时是安全下限
 * - `rate_limit`（限流）：15 分钟 —— 限流几分钟内自己会好
 * - `auth`（鉴权）：30 分钟 —— 用户不改不会好，但改完要能立刻生效
 * - `permission`（权限）：30 分钟 —— 同上
 *
 * 网络抖动（`timeout` / `transport` / `server`）、中止、空响应等**不记**：
 * 那类失败下一轮就该重新试，否则会把一个偶发抖动误判成「渠道废了」。
 *
 * @module lib/failure-memory.js
 */

/**
 * 每类失败让候选离开轮换的时长（毫秒）。
 * 取值回答一个问题：这类失败「什么时候可能已经消失」。
 */
export const FAILURE_TTL_MS = Object.freeze({
  billing: 60 * 60_000,
  rate_limit: 15 * 60_000,
  auth: 30 * 60_000,
  permission: 30 * 60_000,
});

/**
 * LlmError.code → 失败类型 的映射（只列会「记住」的四类，其余返回 null）。
 *
 * providers-hub 各适配器抛出的 `LlmError.code` 词表（实测）：
 * QUOTA_EXCEEDED / RATE_LIMIT / AUTH / MISSING_CREDENTIAL / PERMISSION /
 * PERMISSION_DENIED / QUEUE / SERVER / TIMEOUT / TRANSPORT / ABORTED /
 * EMPTY_RESPONSE / BAD_REQUEST / INVALID_REQUEST / UNSUPPORTED_CONTENT。
 *
 * 只有四类值得跨轮记忆；`QUEUE` / `SERVER` / `TIMEOUT` / `TRANSPORT` 等
 * 是「可能已经消失」的临时状态，不记。
 */
export function failureKindOf(code) {
  switch (code) {
    case 'QUOTA_EXCEEDED':
    case 'QUOTA':
    case 'ACCOUNT_QUOTA':
      return 'billing';
    case 'RATE_LIMIT':
      return 'rate_limit';
    case 'AUTH':
    case 'MISSING_CREDENTIAL':
    case 'INVALID_CREDENTIAL':
      return 'auth';
    case 'PERMISSION':
    case 'PERMISSION_DENIED':
    case 'FORBIDDEN':
      return 'permission';
    default:
      return null;
  }
}

/** 拼冷却表键（**唯一**的拼法，调用方不得自行字符串拼接）。 */
export function failureKey(provider, model) {
  return `${provider}\u0000${model}`;
}

/**
 * 记一次失败并返回**新的**冷却表（纯函数式，不改入参）。
 *
 * @param {Map<string, number>} memory 现有冷却表（键 = failureKey，值 = 到期时刻）
 * @param {string} provider 渠道 id
 * @param {string} model 真实模型 id（realId）
 * @param {string} kind 失败类型，须是 `billing` / `rate_limit` / `auth` / `permission`
 * @param {number} now 当前时刻（由调用方注入，本模块不读时钟）
 * @returns {Map<string, number>} 新的冷却表
 */
export function noteFailure(memory, provider, model, kind, now) {
  const ttl = FAILURE_TTL_MS[kind];
  if (ttl === undefined) return memory;
  const next = new Map(memory);
  const key = failureKey(provider, model);
  const until = now + ttl;
  const previous = next.get(key);
  // 更长的存活记录原样保留：两次失败不应互相缩短冷却，
  // 否则一个反复抖动（flapping）的候选会被越失败越频繁地重试。
  if (previous !== undefined && previous > until) return next;
  next.set(key, until);
  return next;
}

/**
 * 该候选此刻是否在冷却中。
 *
 * 边界取 `>` 而不是 `>=`（与 `zero-output-guard.js` 的 `isTargetCoolingDown`
 * 及 `modelRateLimits[model] > Date.now()` 一致）：恰好到期即视为已解除。
 */
export function isCoolingDown(memory, provider, model, now) {
  const until = memory.get(failureKey(provider, model));
  return until !== undefined && until > now;
}

/**
 * 把冷却中的候选临时折算成 `UNUSABLE`，供调用方喂给 `rankCandidates`。
 *
 * 只做「折算出新的候选数组」，不改入参候选。调用方随后走既有的
 * `rankCandidates` 剔除逻辑，复用 `UNUSABLE` 哨兵语义。
 *
 * @param {Array} candidates 候选数组（每项含 provider / realId / expiry）
 * @param {Map<string, number>} memory 冷却表
 * @param {number} now 当前时刻
 * @param {number} unusable UNUSABLE 哨兵值（从 aggregate-core 传入，避免本模块反向依赖）
 * @returns {Array} 新的候选数组，冷却中候选的 expiry 被置为 unusable
 */
export function applyCooldown(candidates, memory, now, unusable) {
  return candidates.map((candidate) => {
    if (isCoolingDown(memory, candidate.provider, candidate.realId, now)) {
      return { ...candidate, expiry: unusable };
    }
    return candidate;
  });
}

/** 清空整个冷却表（用户可见的「忘掉」动作 + 测试缝）。 */
export function forgetAll(memory) {
  const n = memory.size;
  memory.clear();
  return n;
}

/** 忘掉单个候选。 */
export function forgetOne(memory, provider, model) {
  return memory.delete(failureKey(provider, model)) ? 1 : 0;
}
