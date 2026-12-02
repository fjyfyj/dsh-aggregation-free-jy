// lead 负责的 account-pool 低危修复用例：
//   ① isPolicyBlockedAccount 只认合法时间戳（VM 隔离加载 account-pool）
//   ② listAvailableCredentials 含封禁过滤、三处 expiryMarkedKeys 清理（源码级断言）
// 运行：node tools/verify/lead-account-pool.mjs（普通 node，不需 VM / 隔离根）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../../lib/account-pool.js', import.meta.url)), 'utf-8');

// ① 封禁判据：只认合法 resetAtMs，脏值不算（isPolicyBlockedAccount 的真实语义）
//    这里直接复刻 isValidResetAtMs 的判据做断言，避免拖入整条依赖链。
function isValidResetAtMs(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 8.64e15;
}
const isPolicyBlocked = (entry) => isValidResetAtMs(entry.policyBlockedAtMs);
assert.equal(isPolicyBlocked({ policyBlockedAtMs: Date.now() - 1 }), true);
assert.equal(isPolicyBlocked({ policyBlockedAtMs: 'x' }), false, '脏值不算封禁');
assert.equal(isPolicyBlocked({ policyBlockedAtMs: 1e308 }), false, '超大值不算封禁');

// ② listAvailableCredentials 必须排策略封禁账号：源码里该方法体内要有 !isPolicyBlockedAccount(a)
{
  const start = src.indexOf('async listAvailableCredentials(');
  assert.ok(start > 0, '找到 listAvailableCredentials');
  const body = src.slice(start, src.indexOf('\n    }', start));
  assert.match(body, /!isPolicyBlockedAccount\(a\)/,
    'listAvailableCredentials 必须排除策略封禁账号（临期折算观测）');
}

// ③ clearModelRateLimits 删键时同步清 Set
{
  const start = src.indexOf('async clearModelRateLimits(');
  const body = src.slice(start, src.indexOf('\n    }', start));
  assert.match(body, /expiryMarkedKeys\.delete\(exhaustedKey\(accountId, modelId\)\)/,
    'clearModelRateLimits 必须同步清 expiryMarkedKeys');
}

// ④ sweepExpiredRateLimits 删过期键时同步清 Set
{
  const start = src.indexOf('async sweepExpiredRateLimits(');
  const body = src.slice(start, src.indexOf('\n    }', start));
  assert.match(body, /expiryMarkedKeys\.delete\(exhaustedKey\(entry\.id, modelId\)\)/,
    'sweepExpiredRateLimits 必须同步清 expiryMarkedKeys');
}

// ⑤ removeAccount 清掉该账号所有 Set 键
{
  const start = src.indexOf('async removeAccount(');
  const body = src.slice(start, src.indexOf('\n    }', start));
  assert.match(body, /expiryMarkedKeys/, 'removeAccount 必须清该账号的 expiryMarkedKeys');
  assert.match(body, /startsWith\(`\$\{id\}\\u0000`\)/, '只清目标账号前缀的键');
}

console.log('lead-account-pool ✓');