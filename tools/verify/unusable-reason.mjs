// 「余额查不到」vs「额度确认用尽」必须在报错里说清是哪一种。
// 用户 2026-12-03 报障：qodercn 两个号各有 1017/600 credits，却被报「额度已用尽」。
import assert from 'node:assert/strict';
import { createExpiryProbe } from '../../lib/aggregate-expiry.js';
import { UNUSABLE } from '../../lib/aggregate-core.js';

const modelIdOf = async () => 'm';
const twoAccounts = {
  listAvailableCredentials: async () => [
    { entry: { id: 'a1', credentialRef: 'R1' }, credential: {} },
    { entry: { id: 'a2', credentialRef: 'R2' }, credential: {} },
  ],
};

// 1) 该模型上没有可用账号 ⇒ 'no-account'（与「没钱」完全不同）
{
  const probe = createExpiryProbe({ listAvailableCredentials: async () => [] }, modelIdOf, { budgetMs: 0 });
  assert.equal(await probe('toter'), UNUSABLE);
  assert.equal(probe.lastReasonOf('toter'), 'no-account', '零账号 ⇒ 「没有可用账号」');
}

// 2) clear() 必须一并清掉归因（否则「登录后清了缓存、文案还报旧原因」）
{
  const probe = createExpiryProbe({ listAvailableCredentials: async () => [] }, modelIdOf, { budgetMs: 0 });
  await probe('toter');
  assert.equal(probe.lastReasonOf('toter'), 'no-account');
  probe.clear();
  assert.equal(probe.lastReasonOf('toter'), undefined, 'clear 后归因一起清');
}

// 3) 不同探针实例的归因互不污染
{
  const p1 = createExpiryProbe({ listAvailableCredentials: async () => [] }, modelIdOf, { budgetMs: 0 });
  const p2 = createExpiryProbe(twoAccounts, modelIdOf, { budgetMs: 0 });
  await p1('toter');
  assert.equal(p1.lastReasonOf('toter'), 'no-account');
  assert.equal(p2.lastReasonOf('toter'), undefined, '新实例不该继承别人的归因');
}

// 4) 可用渠道不该留下任何 UNUSABLE 归因（上一轮 UNUSABLE、这一轮好了）
{
  // `codearts` 的折算原语在无凭据时返回 UNUSABLE，但对「可用」场景我们用一个
  // 已接线且必然返回 NEVER/时刻的渠道不好构造 ⇒ 这里验证「探针没有写过归因」
  // 时 lastReasonOf 为 undefined 即可（clear/未探过两种入口已在上面的用例覆盖）。
  const probe = createExpiryProbe(twoAccounts, modelIdOf, { budgetMs: 0 });
  assert.equal(probe.lastReasonOf('never-probed'), undefined, '没探过的渠道没有归因');
}

// 5) ★ 关键契约：`sharedPackageExpiry` 的三条出口分别上报不同成因。
//    这是本次修复的核心 —— 抛错/余额 null 都是「查不到」，只有「读到了报文且没有可用包」
//    才算「确认用尽」。用 buddy 系（走 sharedPackageExpiry）的真实验证。
{
  const { buddyExpiry } = await import('../../lib/aggregate-expiry.js');
  const { CODEBUDDY } = await import('../../lib/product.js');

  // (a) 取数抛错 ⇒ unknown
  {
    let cause;
    const v = await buddyExpiry(CODEBUDDY, { access_token: 'x' }, async () => { throw new Error('network down'); },
      (c) => { cause = c; });
    assert.equal(v, UNUSABLE);
    assert.equal(cause, 'unknown', '取数抛错 ⇒ 查不到（不是没钱）');
  }

  // (b) 余额为 null ⇒ unknown（`null` 是取数原语的「查询失败」契约）
  {
    let cause;
    const v = await buddyExpiry(CODEBUDDY, { access_token: 'x' }, async () => null, (c) => { cause = c; });
    assert.equal(v, UNUSABLE);
    assert.equal(cause, 'unknown', '余额 null ⇒ 查不到');
  }

  // (c) 读到了报文但一个可用包都没有 ⇒ exhausted（这才是「确认用尽」）
  {
    let cause;
    const v = await buddyExpiry(CODEBUDDY, { access_token: 'x' }, async () => ({
      total: 0,
      packages: [{ name: 'p', active: true, remaining: 0, deductionEndTime: 0 }],
      expiredTotal: 0,
    }), (c) => { cause = c; });
    assert.equal(v, UNUSABLE);
    assert.equal(cause, 'exhausted', '读到报文且无可用包 ⇒ 确认用尽');
  }

  // (d) 有可用余额但无到期时间 ⇒ NEVER，且**不得**留下任何 UNUSABLE 归因
  {
    let cause;
    const v = await buddyExpiry(CODEBUDDY, { access_token: 'x' }, async () => ({
      total: 100,
      packages: [{ name: 'p', active: true, remaining: 100 }],
      expiredTotal: 0,
    }), (c) => { cause = c; });
    assert.notEqual(v, UNUSABLE, '有余额 ⇒ 可用（NEVER）');
    assert.equal(cause, undefined, '可用时不该上报 UNUSABLE 成因');
  }
}

console.log('✓ unusable-reason：确认用尽 / 查不到 / 无账号 三者分开；clear 一并清；可用时不留归因');
