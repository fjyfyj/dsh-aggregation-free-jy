/**
 * 输入框胶囊的**全池读数**（纯函数，无 I/O、无 provider 分支）。
 *
 * ## 为什么单独一个模块
 *
 * 胶囊点开的「全池总积分 / 其他渠道余额」要跨 31 个渠道汇总，而这份汇总有两条
 * 入口：客户端 RPC（`usage.pool`）和网页端 HTTP（`/dsh/pool/balances`）。
 * 两个入口各写一份求和，必然先腐坏一份（本仓库踩过多次），故求和与口径全在这里，
 * 调用方只负责**喂数据**。
 *
 * ## 口径（与《输入框胶囊-接口与说明 v4》§2.1 / §2.2 一致）
 *
 * - `pts` 积分 / `money` 余额 / `tok` Token 三种口径**分开合计**，绝不混加；
 * - 停用（冻结）渠道**不进合计**，但**仍出现在列表里**（前端置灰显示 `—`）；
 * - `total` 只算积分渠道；Token 与余额各给一份（`totalTokens` / `totalMoney`），
 *   前端按「池子里实际存在哪种口径」决定那一行显示什么。
 *
 * @module lib/capsule-pool.js
 */

/** 渠道口径归一：只认 `pts` / `money` / `tok`，其余（含空）落 `pts`。 */
export function normalizeCapsuleUnit(unit) {
  return unit === 'tok' || unit === 'money' ? unit : 'pts';
}

/** 有限非负数，否则 0。 */
function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * 汇总全池读数。
 *
 * @param input - `{ channels, claimsByChannel, tokensByChannel, generatedAt }`
 *   - `channels`：`[{ id, name, unit, balance, quota, off, accounts }]`，
 *     `off` = 渠道冻结（停用）；`accounts` 可选，只用于「这个渠道有没有账号」的提示；
 *   - `claimsByChannel`：`Map<channelId, 今日已领分>`；
 *   - `tokensByChannel`：`Map<channelId, 今日 Token>`；
 * @returns `{ generatedAt, total, totalTokens, totalMoney, liveChannels, totalChannels, channels }`
 */
export function buildCapsulePool(input) {
  const source = input ?? {};
  const list = Array.isArray(source.channels) ? source.channels : [];
  const claims = source.claimsByChannel instanceof Map ? source.claimsByChannel : new Map();
  const tokens = source.tokensByChannel instanceof Map ? source.tokensByChannel : new Map();
  const rows = [];
  let total = 0;
  let totalTokens = 0;
  let totalMoney = 0;
  let live = 0;
  for (const item of list) {
    if (item === null || typeof item !== 'object') continue;
    const id = String(item.id ?? '');
    if (id === '') continue;
    const unit = normalizeCapsuleUnit(item.unit);
    const off = item.off === true;
    const balance = num(item.balance);
    // ⚠️ `accounts` 两种形态都要认：装配层给的是**数字**（`entries.length`），
    //    早先按数组写的话会把每条都算成 0 ⇒ 「其他渠道栏」一个都不显示。
    const accounts = Array.isArray(item.accounts)
      ? item.accounts.length
      : (Number.isFinite(Number(item.accounts)) ? Number(item.accounts) : 0);
    const quota = Number.isFinite(Number(item.quota)) && Number(item.quota) > 0 ? Number(item.quota) : null;
    if (!off) {
      live += 1;
      // 三种口径分开合计：Token 绝不混进积分，余额也单独一列。
      if (unit === 'pts') total += balance;
      else if (unit === 'tok') totalTokens += balance;
      else totalMoney += balance;
    }
    rows.push({
      id,
      name: typeof item.name === 'string' && item.name !== '' ? item.name : id,
      unit,
      balance,
      quota,
      todayClaim: num(claims.get(id)),
      todayTokens: num(tokens.get(id)),
      off,
      accounts,
      /**
       * 「这个渠道有没有已登录（凭据可用）的账号」。
       *
       * ⚠️ 缺省按 **true**：老宿主不返回该字段时，前端不能因为「读不到」就把
       * 所有渠道从「其他渠道栏」里藏掉（那是把未知当否定）。
       */
      loggedIn: item.loggedIn !== false,
    });
  }
  return {
    generatedAt: Number.isFinite(Number(source.generatedAt)) ? Number(source.generatedAt) : Date.now(),
    total,
    totalTokens,
    totalMoney,
    // 「N 个渠道」按**未停用**的家数报（文档 §3 第 1 条）
    liveChannels: live,
    totalChannels: rows.length,
    channels: rows,
  };
}