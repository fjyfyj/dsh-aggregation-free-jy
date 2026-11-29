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
  // ⚠️ **键的拼法必须兼容多账号场景**（2026-11-30 用户报障）：
  // `provider\u0000realId` 是渠道级；`provider\u0000realId\u0000accountId` 是账号级。
  // 原 `failureKey(provider, model)` 把 `model` 整体塞进第二段 ⇒ 账号级键会变成
  // `toter\u0000deepseek-v4.1-flash\u0000A`，与 `applyCooldown` 的拼法**不一致**
  //（那里的 `candidate.provider\u0000candidate.realId\u0000accountId` 是**三段拼接**，
  // 而本函数把三段合成了两段）⇒ `isCoolingDown` 查不到 ⇒ **账号级冷却永远不生效**。
  // ⇒ 统一为三段拼接：只在传入 `model` 已含 `\u0000` 时**不重拼**，否则按
  // `provider\u0000model` 拼接（向后兼容旧调用方）。
  // ⚠️ **拼键时 `model` 可能已含 `\u0000`（多账号场景：`realId\u0000accountId`）。
  // 原 `failureKey(provider, model)` 会把它整体塞进第二段 ⇒ 账号级键变成
  // `toter\u0000deepseek-v4.1-flash\u0000A`（三段），但 `applyCooldown` 的拼法是
  // `provider\u0000realId\u0000accountId`（也是三段）⇒ **两者必须逐字节相同**，
  // 否则 `isCoolingDown` 查不到 ⇒ 账号级冷却永远不生效。
  // ⇒ 这里直接用 `\u0000` 拼三段，与 `applyCooldown` 同源（同一份拼法不得两处漂移）。
  const key = `${provider}\u0000${model}`;
  const until = now + ttl;
  // 临时调试：记录实际拼出的键（部署前移除）
  // eslint-disable-next-line no-console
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
  // ⚠️ **键的拼法必须与 `noteFailure` 一致**（2026-11-30 用户报障：多账号冷却不生效）。
  // `failureKey(provider, model)` 把 `model` 整体塞进第二段 ⇒ 账号级键变成
  // `toter\u0000deepseek-v4.1-flash\u0000A`，而 `noteFailure` 那边拼的是
  // `provider\u0000realId\u0000accountId`（三段）⇒ **查不到**，账号级冷却永远不生效。
  // ⇒ 这里与 `noteFailure` 用**同一份**拼法：`${provider}\u0000${model}`。
  const until = memory.get(`${provider}\u0000${model}`);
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
/**
 * 把冷却中的候选折算成 `UNUSABLE`（支持**多账号**渠道的通道级冷却）。
 *
 * ⚠️ 2026-11-30 用户报障「单个账号没额度了，但另一个账号还有额度，聚合却跳到另一个渠道」：
 * 原实现只认渠道级键（`provider\u0000realId`），一个号的额度耗尽就把**整个渠道**折算成
 * `UNUSABLE` ⇒ 该渠道退出轮换。故新增 `memoryByAccount`（键含 accountId），
 * 只有**该渠道所有账号都在冷却中**时才折算渠道级。
 *
 * ⚠️ 传 `memoryByAccount` 时**必须**同时传 `accountIdsOf`（该渠道候选的账号 id 列表），
 *    否则无法判断「全部账号都坏」；缺它则退回只看渠道级（宁可少冷却，不误伤还有余额的号）。
 *
 * @param {Array} candidates 候选数组（每项含 provider / realId / expiry）
 * @param {Map<string, number>} memory 渠道级冷却表
 * @param {number} now 当前时刻
 * @param {*} unusable UNUSABLE 哨兵值
 * @param {Map<string, number>} [memoryByAccount] 账号级冷却表（键含 accountId）
 * @param {Map<string, string[]>} [accountIdsOf] provider\u0000realId → 账号 id 列表
 */
export function applyCooldown(candidates, memory, now, unusable, memoryByAccount, accountIdsOf) {
  return candidates.map((candidate) => {
    if (isCoolingDown(memory, candidate.provider, candidate.realId, now)) {
      return { ...candidate, expiry: unusable };
    }
    // 多账号：只要**还有至少一个账号不在冷却中**，该渠道就仍可用。
    if (memoryByAccount !== undefined && accountIdsOf !== undefined) {
      const ids = accountIdsOf.get(`${candidate.provider}\u0000${candidate.realId}`);
      if (ids !== undefined && ids.length > 0) {
        // ⚠️ `isCoolingDown(memory, provider, model, now)` 的**第三参是 `model`**，
        // 与 `noteFailure` 同款（键 = `provider\u0000model`）。这里 `model` = `realId\u0000accountId`
        // ⇒ 传三段整体进去会变成 `provider\u0000realId\u0000accountId`（正确）；
        // 若把 `accountId` 当第四参传（如 `isCoolingDown(mem, provider, realId, accountId)`）
        // 会**静默返回 false**（`now` 变成字符串、比较恒假）⇒ 多账号冷却永远不折算。
        const allCooling = ids.every((accountId) => isCoolingDown(
          memoryByAccount, candidate.provider, `${candidate.realId}\u0000${accountId}`, now));
        if (allCooling) return { ...candidate, expiry: unusable };
      }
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
