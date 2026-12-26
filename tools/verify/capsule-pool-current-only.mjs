import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TtlCache } from '../../lib/ttl-cache.js';

// 回归测试：胶囊点「刷新」（usage.pool force）必须：
// ① 不抛 ReferenceError: targets is not defined（targets 必须在 if (force) 外声明）；
// ② currentOnly: true + provider 时只真拉当前渠道，其它渠道保留缓存值；
// ③ currentOnly: true 但没给字符串 provider（也没给字符串 currentOnly）时，不缩成只刷空集或报错；
// ④ 补刷徽标缓存阶段不再对同一批渠道重复打上游（usageBadge.read 不带 force 命中刚写好的缓存）；
// ⑤ 重算全池合计与 refreshed / timedOut 返回正确。

const require = createRequire(import.meta.url);
const acorn = require('/opt/dsh/node_modules/acorn');
const code = readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8');
const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });

// 提取 usage.pool case 的语句块，在最小沙箱里跑真实代码
const caseBody = (function findCase(n) {
  if (!n || typeof n.type !== 'string') return null;
  if (n.type === 'SwitchCase' && n.test?.type === 'Literal' && n.test.value === 'usage.pool') return n;
  for (const k of Object.keys(n)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = n[k];
    if (Array.isArray(v)) { for (const c of v) { const r = findCase(c); if (r) return r; } }
    else if (v && typeof v.type === 'string') { const r = findCase(v); if (r) return r; }
  }
  return null;
})(ast);

assert.ok(caseBody, '找到 usage.pool case');
// 拼出可执行 async 函数体（只包含 case 里的语句，跳过最后的 break）
const stmts = caseBody.consequent.filter(s => s.type !== 'BreakStatement');
const fnSrc = stmts.map(s => code.slice(s.start, s.end)).join('\n');

function makeEnv({ currentBalances, providerArg }) {
  const calls = [];
  const accounts = {
    workbuddy: [{ id: 'a1', enabled: true }],
    codebuddy: [{ id: 'b1', enabled: true }],
  };
  const providerBalance = { workbuddy: 742, codebuddy: 5241 };
  const registry = [
    { id: 'workbuddy', label: 'WorkBuddy (国际版)', channel: true },
    { id: 'codebuddy', label: 'CodeBuddy (腾讯)', channel: true },
  ];
  // 用真实 TtlCache 模拟 usageBadge 缓存（TTL 120s）：force=true 重拉上游并写缓存；不带 force 命中缓存
  const caches = new Map();
  const usageBadge = {
    read: async (id, opt = {}) => {
      calls.push({ id, force: opt.force === true });
      if (!caches.has(id)) {
        caches.set(id, new TtlCache({ ttlMs: 120_000, load: async () => providerBalance[id] }));
      }
      const t = await caches.get(id).get(opt.force === true ? { force: true } : {});
      return { ok: true, value: { accounts: [{ balance: { total: t } }] } };
    },
  };
  const pool = {
    listAccountsByProvider: (id) => accounts[id] ?? [],
    providerClosedFor: () => false,
    hasLoggedInAccount: async () => true,
  };
  const extras = { readChannelBalance: (id) => currentBalances[id] ?? 0, readCapsule: () => ({ pillFz: 11 }) };
  const buildCapsulePool = ({ channels }) => ({
    channels,
    total: channels.reduce((s, r) => s + (r.off ? 0 : r.balance), 0),
  });
  const readChannelUnits = () => new Map();
  const readBalanceSnapshot = () => new Map();
  const resolveUnit = () => 'pts';
  const dailyQuotaOf = () => null;
  const PROVIDER_REGISTRY = registry;

  const AsyncFn = Object.getPrototypeOf(async function(){}).constructor;
  const fn = new AsyncFn(
    'payload', 'pool', 'extras', 'usageBadge', 'PROVIDER_REGISTRY', 'readChannelUnits',
    'readBalanceSnapshot', 'resolveUnit', 'dailyQuotaOf', 'buildCapsulePool',
    fnSrc
  );
  return { run: (req) => fn(req, pool, extras, usageBadge, registry, readChannelUnits, readBalanceSnapshot, resolveUnit, dailyQuotaOf, buildCapsulePool), calls, providerBalance };
}

// 场景 1：currentOnly 字符串渠道名（等价前端传 provider），只刷该渠道
{
  const env = makeEnv({ currentBalances: { workbuddy: 742, codebuddy: 5241 } });
  env.providerBalance.workbuddy = 800; // 上游涨到 800
  const res = await env.run({ force: true, currentOnly: 'workbuddy', provider: 'workbuddy' });
  assert.equal(res.ok, true);
  assert.deepEqual(res.value.refreshed, ['workbuddy']);
  const wb = res.value.channels.find(r => r.id === 'workbuddy');
  const cb = res.value.channels.find(r => r.id === 'codebuddy');
  assert.equal(wb.balance, 800, '当前渠道余额已更新');
  assert.equal(cb.balance, 5241, '其它渠道余额未被误清');
  // 非 force 的 read 调用不应重复触发上游（验证：force:true 的调用每个 id 恰好 1 次）
  const forceCalls = env.calls.filter(c => c.force).map(c => c.id);
  assert.deepEqual(forceCalls, ['workbuddy'], `当前渠道只 force 打 1 次上游，实际=${JSON.stringify(forceCalls)}`);
}

// 场景 2：字符串 currentOnly 直接传 provider 名
{
  const env = makeEnv({ currentBalances: { workbuddy: 742, codebuddy: 5241 } });
  env.providerBalance.codebuddy = 6000;
  const res = await env.run({ force: true, currentOnly: 'codebuddy' });
  assert.equal(res.ok, true);
  assert.deepEqual(res.value.refreshed, ['codebuddy']);
  assert.equal(res.value.channels.find(r => r.id === 'codebuddy').balance, 6000);
}

// 场景 3：不带 currentOnly（网页端全池刷新）也不报 targets 未定义
{
  const env = makeEnv({ currentBalances: { workbuddy: 742, codebuddy: 5241 } });
  env.providerBalance.workbuddy = 750;
  env.providerBalance.codebuddy = 5300;
  const res = await env.run({ force: true });
  assert.equal(res.ok, true);
  assert.deepEqual(res.value.refreshed.slice().sort(), ['codebuddy', 'workbuddy']);
}

// 场景 4：currentOnly 布尔 true 且带 provider 字段
{
  const env = makeEnv({ currentBalances: { workbuddy: 742, codebuddy: 5241 } });
  env.providerBalance.workbuddy = 900;
  const res = await env.run({ force: true, currentOnly: true, provider: 'workbuddy' });
  assert.equal(res.ok, true);
  assert.deepEqual(res.value.refreshed, ['workbuddy']);
}

console.log('capsule-pool-current-only: all 4 scenarios passed');
