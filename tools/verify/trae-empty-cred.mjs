// 真实跑 TraeAuth.fetchModels：凭据为空 token 时必须**早退**返回 []，不得抛 TypeError。
//
// 复现的是 2026-12-04 的真机事故：`parseCredential` 收紧后空 token 返回 undefined，
// 而 `fetchModelsUncached` 里有一行裸访问 `credential.access_token.length` ⇒ TypeError
// ⇒ 被 catch 吞成「拉取失败」⇒ Trae 的模型目录永远为空。
import assert from 'node:assert/strict';
import { TraeAuth } from '../../lib/trae-auth.js';

const noop = () => {};
// ⚠️ Service 基类要 ctx.reflect.provide —— 造一个最小可用的 ctx。
const ctx = {
  credentials: { resolve: async () => ({ value: JSON.stringify({ access_token: '' }) }) },
  logger: { info: noop, warn: noop, error: noop, debug: noop },
  reflect: { provide: noop },
};

const auth = Object.create(TraeAuth.prototype);
auth.ctx = ctx;
auth.options = {};
auth.product = { id: 'trae', defaultCredentialRef: 'TRAE_ACCOUNT_X' };
auth.credentialRefName = 'TRAE_ACCOUNT_X';

let called = 0;
Object.defineProperty(auth, 'fetchImpl', { get: () => async () => { called++; return new Response('{}', { status: 200 }); } });

const models = await auth.fetchModels(undefined);
assert.deepEqual(models, [], '空 token ⇒ 必须返回空数组（不得抛 TypeError）');
assert.equal(called, 0, '空 token ⇒ 不得发起任何上游请求');
console.log('trae-empty-cred ✓ 空凭据早退返回 [] / 不打上游');
