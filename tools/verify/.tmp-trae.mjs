// 真实跑 TraeAuth.fetchModels：凭据为空 token 时必须早退返回 []，不得抛 TypeError。
import assert from 'node:assert/strict';
import { TraeAuth } from '../../lib/trae-auth.js';

const noop = () => {};
const ctx = {
  credentials: { resolve: async () => ({ value: JSON.stringify({ access_token: '' }) }) },
  logger: { info: noop, warn: noop, error: noop, debug: noop },
};
const auth = new TraeAuth(ctx, { product: { id: 'trae', defaultCredentialRef: 'TRAE_ACCOUNT_X' } });

let called = 0;
auth.fetchImpl = async () => { called++; return new Response('{}', { status: 200 }); };

const models = await auth.fetchModels(undefined);
assert.deepEqual(models, [], '空 token ⇒ 必须返回空数组');
assert.equal(called, 0, '空 token ⇒ 不得发起任何上游请求');
console.log('trae 空凭据早退 ✓ 不抛 TypeError、不打上游');
