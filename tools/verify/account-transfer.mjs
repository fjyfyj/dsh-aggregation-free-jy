import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportTransfer, readTransferFile, previewTransfer, importTransfer, transferInventory } from '../../lib/account-transfer.js';

// 隔离在 /sdcard 下建临时目录，不碰用户文件；用后删除。
const root = await mkdtemp('/sdcard/Download/DSH-Go/.transfer-test-');
const path = join(root, 'accounts.json');
const make = (refs, accounts) => {
  const creds = new Map(refs);
  return { getStateSnapshot: () => ({ accounts, disabledModels: {} }), readAccounts: () => accounts,
    permanentLocksSnapshot: () => ({}), writeAccounts: async (rows) => { accounts.splice(0, accounts.length, ...rows); }, notifyAccountAdded() {} };
};
const credentials = {
  resolve: async (ref) => creds.has(ref) ? { value: creds.get(ref) } : undefined,
  set: async (ref, value) => creds.set(ref, value), unset: async (ref) => creds.delete(ref),
};
let creds = new Map();
const sourceAccount = (id, user) => ({ id, provider: 'raccoon', nickname: user, enabled: true, credentialRef: `RACCOON_ACCOUNT_${id}` });
try {
  const one = sourceAccount('one', '一号');
  const source = make([], [one]);
  creds.set(one.credentialRef, JSON.stringify({ access_token: 'secret-one', user_id: 'u1' }));
  await exportTransfer(source, credentials, { accountIds: ['one'], path, password: 'secret123' });
  assert.equal(JSON.parse(await readFile(path, 'utf8')).encryption, 'aes-256-gcm-scrypt');
  const encrypted = JSON.parse(await readFile(path, 'utf8'));
  assert.ok(!JSON.stringify(encrypted).includes('secret-one'), '加密文件不能出现明文 token');
  await assert.rejects(previewTransfer(make([], []), credentials, encrypted, 'wrongpass'));
  const preview = await previewTransfer(make([], []), credentials, encrypted, 'secret123');
  assert.equal(preview.accounts.length, 1);
  assert.equal(preview.accounts[0].hasCredential, true);
  const target = make([], []);
  const imported = await importTransfer(target, credentials, encrypted, { accountIds: ['one'], password: 'secret123', confirmed: true });
  assert.equal(imported.accountsImported, 1);
  assert.notEqual(target.readAccounts()[0].credentialRef, one.credentialRef, '跨机必须换 ref');
  assert.equal((await transferInventory(target, credentials))[0].hasCredential, true);
  // 默认冲突跳过，第二次导入不能新增。
  const skipped = await importTransfer(target, credentials, encrypted, { accountIds: ['one'], password: 'secret123', confirmed: true });
  assert.equal(skipped.accountsImported, 0);
  assert.equal(skipped.accountsSkipped.length, 1);
  assert.equal(target.readAccounts().length, 1);
  // 显式覆盖，替换凭据但保留本机 id。
  const before = [...target.readAccounts()];
  const replaced = await importTransfer(target, credentials, encrypted, { accountIds: ['one'], password: 'secret123', confirmed: true, conflictPolicy: 'overwrite' });
  assert.equal(replaced.accountsImported, 1);
  assert.equal(target.readAccounts().length, 1);
  assert.equal(target.readAccounts()[0].id, before[0].id);
  assert.equal((await transferInventory(target, credentials))[0].hasCredential, true);
  // 覆盖不能跨渠道：同 id 但不同 provider 时必须新增，不能把原账号改渠道。
  creds.set('RACCOON_ACCOUNT_other', JSON.stringify({ access_token: 'other', user_id: 'u2' }));
  const other = sourceAccount('same-id', '本机号');
  target.readAccounts().push(other);
  const crossProvider = { ...encrypted, data: undefined };
  const plainCross = { format: 'dsh-aggregation-free-jy/backup', version: 1, exportedAt: new Date().toISOString(),
    accounts: [{ ...one, id: 'same-id', provider: 'xlh', credentialRef: 'XLH_ACCOUNT_one' }],
    credentials: { XLH_ACCOUNT_one: JSON.stringify({ access_token: 'x', user_id: 'ux' }) }, disabledModels: {} };
  const cross = await importTransfer(target, credentials, plainCross, { accountIds: ['same-id'], confirmed: true });
  assert.equal(cross.accountsImported, 1);
  assert.equal(target.readAccounts().find((a) => a.id === 'same-id').provider, 'raccoon');
  // 不合法凭据被跳过，不阻断其它账号。
  const bad = { ...plainCross, accounts: [{ ...one, id: 'bad', credentialRef: 'RACCOON_ACCOUNT_bad' }], credentials: { RACCOON_ACCOUNT_bad: '{oops' } };
  const badResult = await importTransfer(target, credentials, bad, { accountIds: ['bad'], confirmed: true });
  assert.equal(badResult.accountsImported, 0);
  assert.match(badResult.accountsSkipped[0].reason, /JSON/);
  // 未确认不能写入。
  await assert.rejects(importTransfer(target, credentials, encrypted, { accountIds: ['one'], password: 'secret123' }));
  // 明文、多选、存在文件默认拒绝覆盖。
  await writeFile(join(root, 'plain.json'), JSON.stringify({ format: 'dsh-aggregation-free-jy/backup', version: 1, exportedAt: new Date().toISOString(), accounts: [], credentials: {}, disabledModels: {} }));
  await assert.rejects(exportTransfer(source, credentials, { accountIds: ['one'], path }));
  await exportTransfer(source, credentials, { accountIds: ['one'], path, overwrite: true });
  console.log('account-transfer ✓');
} finally { await rm(root, { recursive: true, force: true }); }
