// H1/H2/H3/M6/M10/低危D 回归用例。
// 运行：node --experimental-vm-modules tools/verify/fixer-kimi-regress.mjs
// VM 只替换外部 peer，仍执行仓库里的真实目标模块；无需读取共享依赖目录。
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import vm from 'node:vm';

const context = vm.createContext({
  console, process, Buffer, URL, URLSearchParams, TextEncoder, TextDecoder,
  AbortController, Headers, Request, Response, fetch, setTimeout, clearTimeout,
  setInterval, clearInterval, queueMicrotask, structuredClone, crypto: globalThis.crypto,
});
// VM realm 的 Headers 没有 Node 的 getSetCookie，cookieValue 应走 get('set-cookie') 同一路径。
context.Headers = class Headers extends globalThis.Headers {
  getSetCookie() {
    const value = this.get('set-cookie');
    return value === null ? [] : [value];
  }
};
const moduleCache = new Map();
async function loadModule(url) {
  const key = String(url);
  if (moduleCache.has(key)) return moduleCache.get(key);
  const source = await readFile(url, 'utf8');
  const mod = new vm.SourceTextModule(source, { context, identifier: key });
  moduleCache.set(key, mod);
  await mod.link(async (specifier, referencing) => {
    if (specifier.startsWith('node:')) {
      const builtin = await import(specifier);
      const names = [...new Set(['default', ...Object.keys(builtin)])];
      const stub = new vm.SyntheticModule(names, function () {
        for (const name of names) this.setExport(name, name === 'default' ? builtin : builtin[name]);
      }, { context, identifier: specifier });
      await stub.link(() => {});
      await stub.evaluate();
      return stub;
    }
    if (!specifier.startsWith('.')) {
      const stub = new vm.SyntheticModule(['default'], function () {
        const chain = new Proxy(function () {}, {
          get: () => chain,
          apply: () => chain,
        });
        this.setExport('default', chain);
      }, { context, identifier: `peer:${specifier}` });
      await stub.link(() => {});
      await stub.evaluate();
      return stub;
    }
    return loadModule(new URL(specifier, referencing.identifier));
  });
  await mod.evaluate();
  return mod;
}
const { claimToterDailyCheckin } = (await loadModule(new URL('../../lib/toter-credits.js', import.meta.url))).namespace;
const { accountStateOf, shapeAccount } = (await loadModule(new URL('../../lib/ui-shape.js', import.meta.url))).namespace;
const { createAutoCheckinStore } = (await loadModule(new URL('../../lib/auto-checkin.js', import.meta.url))).namespace;

const results = [];
async function test(name, fn) {
  await fn();
  results.push(name);
}

// H1：模拟真实 HTTP 序列，直接跑 claimToterDailyCheckin 的响应归类。
await test('H1 肖恩签到：明确重复才 already，失败子串不误判', async () => {
  const originalFetch = globalThis.fetch;
  context.fetch = async (url) => {
    const replies = context.__signinReplies;
    if (String(url).endsWith('/api/auth/login')) {
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'set-cookie': 'auth_token=test-cookie; Path=/' },
      });
    }
    const reply = replies.shift();
    assert.ok(reply, '缺少预设签到响应');
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  try {
    const credential = { username: 'u', password: 'p' };
    const claim = (body, status = 400) => {
      context.__signinReplies = [{ body, status }];
      return claimToterDailyCheckin(credential);
    };
    for (const message of ['今天已经签到过了', '今日已领取。', 'already checked in today']) {
      const actual = await claim({ success: false, message });
      assert.equal(actual.outcome, 'already', `${message}: ${JSON.stringify(actual)}`);
    }
    assert.equal((await claim({ success: false, errorCode: 'already_claimed', message: '重复请求' }, 409)).outcome, 'already');
    for (const message of [
      '今日已签到记录写入失败',
      '账号已被限制，今日已签到次数异常',
      '请求非法，已签名校验不通过',
      '当前账号已签出，请重新登录',
      'already expired',
      '领取名额已签满，请稍后再试',
      '已签署的用户协议有更新',
      '今天已经签到过了，但写入失败',
    ]) {
      assert.equal((await claim({ success: false, message })).outcome, 'failed', message);
    }
  } finally {
    context.fetch = originalFetch;
    delete context.__signinReplies;
  }
});

// H2：字段必须和账号池 markAccountPolicyBlocked 写出的形状一致。
await test('H2 封禁账号显示 err，原因和时刻来自真实字段', async () => {
  const atMs = Date.UTC(2026, 11, 2, 8, 30);
  const state = accountStateOf({ enabled: true, policyBlockedAtMs: atMs, policyBlockedMessage: '上游策略封禁 11140' });
  assert.equal(state.st, 'err');
  assert.equal(state.reason.code, 'BANNED');
  assert.equal(state.reason.msg, '上游策略封禁 11140');
  assert.equal(state.reason.at, '2026-12-02 16:30');
  assert.equal(accountStateOf({ enabled: true, policyBlockedAtMs: atMs }).reason.msg, '上游判定账号封禁');
  assert.equal(accountStateOf({ enabled: true, policyBlocked: true, banned: true }).st, 'ok', '不存在字段不得重新作为判据');
  assert.equal(accountStateOf({ enabled: true, policyBlockedAtMs: 'bad' }).st, 'ok', '脏时间戳不算有效封禁');
  assert.equal(shapeAccount({ id: 'a1', enabled: true, policyBlockedAtMs: atMs }).st, 'err');
});

const indexPath = new URL('../../lib/index.js', import.meta.url);
const indexSource = await readFile(indexPath, 'utf8');
function extractMethod(name) {
  const marker = `        async ${name}(`;
  const start = indexSource.indexOf(marker);
  assert.notEqual(start, -1, `找不到 ${name}`);
  const bodyStart = indexSource.indexOf('{', start);
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (let i = bodyStart; i < indexSource.length; i += 1) {
    const c = indexSource[i];
    if (quote !== '') {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
    if (c === '{') depth += 1;
    if (c === '}') {
      depth -= 1;
      if (depth === 0) return indexSource.slice(start, i + 1).replace(`async ${name}`, 'async function');
    }
  }
  throw new Error(`${name} 方法括号不配对`);
}
const methodFunction = (name, names, values) => {
  const body = extractMethod(name).replace(/^async function\(/, `async function(${names.join(', ')}) { return (async function `);
  const fn = vm.runInNewContext(`(${names.join(',')}) => (${body})`, context)(...values);
  if (typeof fn !== 'function') throw new Error(`方法绑定失败 ${name}`);
  return async (...args) => JSON.parse(JSON.stringify(await fn(...args)));
};

// H3：跑真实 accountReset 方法，观察池调用，而非只匹配源码。
await test('H3 HTTP 重置清除限流、封禁和面板原因', async () => {
  const calls = [];
  const pool = {
    async listAllAccounts() { return [{ id: 'a1', provider: 'toter', nickname: '测试号' }]; },
    async updateAccount(...args) { calls.push(['updateAccount', ...JSON.parse(JSON.stringify(args))]); },
    async clearModelRateLimits(...args) { calls.push(['clearModelRateLimits', ...args]); },
    async clearAccountPolicyBlocked(...args) { calls.push(['clearAccountPolicyBlocked', ...args]); },
  };
  const opLog = { push(value) { calls.push(['opLog', value]); } };
  const reset = methodFunction('accountReset', ['pool', 'opLog'], [pool, opLog]);
  assert.deepEqual(await reset('a1'), { ok: true });
  assert.deepEqual(calls[0], ['updateAccount', 'a1', { panelReason: null }]);
  assert.deepEqual(calls[1], ['clearModelRateLimits', 'a1']);
  assert.deepEqual(calls[2], ['clearAccountPolicyBlocked', 'a1']);
  calls.length = 0;
  pool.listAllAccounts = async () => [];
  assert.deepEqual(await reset('missing'), { ok: false, code: 'NOT_FOUND', msg: '账号不存在' });
  assert.equal(calls.length, 0);
});

// M6：独立临时目录，验证磁盘 JSON 与重新 load 后都保留不可重试槽位。
const tempRoot = await mkdtemp(join(tmpdir(), 'fixer-kimi-auto-checkin-'));
try {
  await test('M6 unretryableSlots 跨保存和重启加载保留', async () => {
    const store = createAutoCheckinStore({
      get: (key) => key === 'profileContext' ? { home: tempRoot } : undefined,
      logger: { warn() {} },
    });
    const doc = store.load();
    doc.unretryableSlots = { zcode: '2026-12-02#09:00', buddy: '2026-12-02#21:00' };
    await store.save(doc);
    assert.equal(store.kind, 'file');
    const persisted = JSON.parse(await readFile(join(tempRoot, 'dsh-aggregation-free-jy', 'auto-checkin.json'), 'utf8'));
    assert.deepEqual({ ...persisted.unretryableSlots }, doc.unretryableSlots);
    assert.deepEqual({ ...store.load().unretryableSlots }, doc.unretryableSlots);
  });
} finally {
  await rm(tempRoot, { recursive: true, force: true });
}

// M10：只替换外部装配依赖，执行 index.js 中原始 overview 方法体。
await test('M10 冻结渠道六项计数清零，渠道账号和等于总数', async () => {
  const accountsByProvider = {
    active: [{ id: 'a1', enabled: true }, { id: 'a2', enabled: false }],
    frozen: [{ id: 'f1', enabled: true, policyBlockedAtMs: Date.now() }],
  };
  const zero = { accounts: 0, ok: 0, warn: 0, err: 0, off: 0, bench: 0 };
  const values = {
    readChannelUnits: () => new Map(),
    readBalanceSnapshot: () => new Map(),
    PROVIDER_REGISTRY: [
      { id: 'active', channel: true, label: '活跃渠道' },
      { id: 'frozen', channel: true, label: '冻结渠道' },
    ],
    pool: {
      listAccountsByProvider: (id) => accountsByProvider[id] ?? [],
      providerClosedFor: () => false,
    },
    refreshAccountBalance() {},
    balanceOfAccount: () => null,
    /* ⚠️ 2026-12-03：`overview` 的 `acctSumOf` 已收敛成共用实现 `sumAccountPts`
       （原先那段求和循环在 index.js 里抄了 3 份）。⇒ 这里要跟着注入同一个替身，
       否则抽出来的方法体会报 `sumAccountPts is not defined`。 */
    sumAccountPts: () => null,
    resolveUnit: () => 'pts',
    channelOptsStore: { isFrozen: (id) => id === 'frozen' },
    aggregateOverview: ({ channelsInput }) => ({
      accounts: { total: channelsInput.reduce((n, c) => n + c.accountCount, 0) },
      channels: channelsInput.map((c) => ({ ...c, on: c.enabled, balance: c.balance, tk: 0, todayClaim: 0 })),
    }),
    readTokenLedgerDayMap: () => new Map(),
    countAccountStates: (entries) => entries.reduce((out, entry) => {
      out.accounts += 1;
      if (entry.enabled === false) out.off += 1;
      else if (entry.policyBlockedAtMs) out.err += 1;
      else out.ok += 1;
      return out;
    }, { ...zero }),
    readDetails: () => ({ days: [] }),
    formatDay: () => '2026-12-02',
  };
  const overview = methodFunction('overview', Object.keys(values), Object.values(values));
  const result = await overview();
  const active = result.channels.find((c) => c.id === 'active');
  const frozen = result.channels.find((c) => c.id === 'frozen');
  assert.deepEqual({ accounts: active.accounts, ok: active.ok, off: active.off }, { accounts: 2, ok: 1, off: 1 });
  for (const key of Object.keys(zero)) assert.equal(frozen[key], 0, `frozen.${key}`);
  assert.equal(result.accounts.total, 2);
  assert.equal(result.channels.reduce((n, c) => n + c.accounts, 0), result.accounts.total);
});

// 低危D：同批开关与时刻依次转发，最终返回重新读取的最新状态。
//
// ⚠️ 2026-12-14：`intlWebSession`（国际版补一发网页会话）这一支已删除 ——
//    实测它不产生活跃，只会在账号里留一堆卡在 CREATING 的 `Hi` 会话。
//    本用例改成用 `enabled` 做「同批多个字段」的载体。
await test('低危D 自动签到组合 patch 不吞时刻且失败即返回', async () => {
  const calls = [];
  let doc = { enabled: true, times: ['09:00', '21:00'], jitterMinutes: 0 };
  const callJetHubMethod = async (_method, payload) => {
    calls.push(JSON.parse(JSON.stringify(payload)));
    if (Object.keys(payload).length === 0) return { ok: true, value: { autoCheckin: { ...doc } } };
    doc = { ...doc, ...payload };
    return { ok: true, value: { autoCheckin: { ...doc } } };
  };
  const setAutoCheckin = methodFunction('setAutoCheckin', ['callJetHubMethod'], [callJetHubMethod]);
  const patch = { enabled: false, times: ['08:00', '20:00'], jitterMinutes: 15 };
  const result = await setAutoCheckin(patch);
  assert.deepEqual(calls, [{ enabled: false }, { times: patch.times, jitterMinutes: 15 }]);
  assert.deepEqual(result, { ...doc });
  assert.equal(result.jitterMinutes, 15);
  calls.length = 0;
  await setAutoCheckin({ enabled: true });
  assert.deepEqual(calls, [{ enabled: true }, {}], '没有时刻字段时读取最终状态');

  const failedCalls = [];
  const failing = methodFunction('setAutoCheckin', ['callJetHubMethod'], [async (_m, payload) => {
    failedCalls.push(payload);
    return { ok: false, error: { code: 'denied', message: '失败' } };
  }]);
  assert.deepEqual(await failing(patch), { error: { code: 'denied', message: '失败' } });
  assert.equal(failedCalls.length, 1, '首个分支失败后不得继续写后续字段');
});

for (const name of results) console.log(`PASS ${name}`);
console.log(`PASS fixer-kimi：${results.length} 组全部通过`);
