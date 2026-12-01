// 真实网关的账号迁移路由：验证 Device Key、请求体、桥接方法与敏感字段边界。
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { createOpenAiGateway } from '../../lib/openai-gateway/server.js';

const home = mkdtempSync(join(tmpdir(), 'jy-transfer-http-'));
const probe = createServer();
await new Promise((r) => probe.listen(0, '127.0.0.1', r));
const port = probe.address().port;
await new Promise((r) => probe.close(r));
const calls = [];
const bridge = {
  async loginStatus(id) { return { ok: true, done: id === 'done', success: id !== 'bad', ...(id === 'bad' ? { error: '授权被拒绝' } : {}) }; },
  async transferInventory() { return { accounts: [{ id: 'a', provider: 'raccoon', nickname: 'n', hasCredential: true }] }; },
  async transferExport(body) { calls.push(['export', body]); return { ok: true, path: '/sdcard/Download/DSH-Go/accounts.json', accounts: 1 }; },
  async transferPreview(body) { calls.push(['preview', body]); return { ok: true, accounts: [{ id: 'a', conflict: true }] }; },
  async transferImport(body) { calls.push(['import', body]); return { ok: true, accountsImported: 1, accountsSkipped: [] }; },
};
const gateway = createOpenAiGateway({ env: { ...process.env, DSH_HOME: home, DSH_OPENAI_GATEWAY_PORT: String(port), DSH_OPENAI_GATEWAY_ENABLED: '1' },
  uiBridge: bridge, logger: { info() {}, warn() {}, error() {} }, options: { isInferenceEnabled: () => false } });
try {
  await gateway.start();
  const key = readFileSync(join(home, 'openai-gateway', 'api-key'), 'utf8').trim();
  const base = `http://127.0.0.1:${port}/dsh/account-transfer`;
  const post = async (name, body) => {
    const r = await fetch(`${base}/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-device-key': key }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const unauth = await fetch(`${base}/inventory`);
  assert.equal(unauth.status, 401);
  const pending = await fetch(`${base.replace('/account-transfer', '/accounts')}/pending/login-status`, { headers: { 'x-device-key': key } });
  assert.equal((await pending.json()).done, false);
  const done = await fetch(`${base.replace('/account-transfer', '/accounts')}/done/login-status`, { headers: { 'x-device-key': key } });
  assert.equal((await done.json()).success, true);
  const bad = await fetch(`${base.replace('/account-transfer', '/accounts')}/bad/login-status`, { headers: { 'x-device-key': key } });
  assert.equal((await bad.json()).success, false);
  const inv = await fetch(`${base}/inventory`, { headers: { 'x-device-key': key } });
  assert.equal(inv.status, 200);
  assert.equal((await inv.json()).accounts[0].provider, 'raccoon');
  const ex = await post('export', { path: '/sdcard/Download/DSH-Go/accounts.json', accountIds: ['a'] });
  assert.equal(ex.status, 200); assert.equal(ex.body.ok, true);
  assert.equal((await post('preview', { path: '/sdcard/Download/DSH-Go/accounts.json' })).status, 200);
  assert.equal((await post('import', { path: '/sdcard/Download/DSH-Go/accounts.json', accountIds: ['a'], confirmed: true })).body.accountsImported, 1);
  assert.deepEqual(calls.map((c) => c[0]), ['export', 'preview', 'import']);
  assert.equal(calls[2][1].confirmed, true);
  console.log('PASS 账号迁移 HTTP：鉴权 / 导出 / 预览 / 导入');
} finally { await gateway.close({ drainActiveMs: 0 }); rmSync(home, { recursive: true, force: true }); }
