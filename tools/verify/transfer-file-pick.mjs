// 账号包「从文件管理器选」的读取层：内容入口与路径入口的优先级、上限、报错文案。
// 背景：手机上 WebView 只给文件内容，给不出 /sdcard 宿主路径，所以内容必须能单独进来。
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  TRANSFER_CONTENT_MAX_BYTES, parseTransferContent, readTransferInput, readTransferFile,
} from '../../lib/account-transfer.js';

const payload = { kind: 'account-transfer', version: 1, accounts: [{ id: 'a', provider: 'qoder' }] };

// 1) 合法内容直接解析
assert.deepEqual(parseTransferContent(JSON.stringify(payload)), payload);

// 2) 空内容 / 非字符串 → 明确的「请先选择」
for (const empty of ['', '   ', undefined, null, 42]) {
  assert.throws(() => parseTransferContent(empty), /请先选择账号包文件/, `空内容 ${String(empty)} 必须报请先选择`);
}

// 3) 非法 JSON 保留原文案（与路径入口一致）
assert.throws(() => parseTransferContent('{oops'), /账号包不是有效 JSON/);

// 4) 上限：384 KiB 之内放行，超出必须拒绝而不是静默截断
const justUnder = JSON.stringify({ ...payload, pad: 'x'.repeat(TRANSFER_CONTENT_MAX_BYTES - 200) });
assert.ok(Buffer.byteLength(justUnder, 'utf8') <= TRANSFER_CONTENT_MAX_BYTES);
assert.equal(parseTransferContent(justUnder).kind, 'account-transfer');
const tooBig = JSON.stringify({ ...payload, pad: 'x'.repeat(TRANSFER_CONTENT_MAX_BYTES + 1) });
assert.throws(() => parseTransferContent(tooBig), /超过 384 KiB/);
// 网关对 /dsh/* 的请求体上限是 1 MB：即使正文全是转义字符，翻倍后也必须还装得下。
assert.ok(TRANSFER_CONTENT_MAX_BYTES * 2 <= 1e6, '转义翻倍后仍需低于 UI 网关 1 MB');

// 5) 有内容时不再碰文件系统（路径写错也不受影响）
assert.deepEqual(await readTransferInput({ content: JSON.stringify(payload), path: '/nope/missing.json' }), payload);

// 6) 没内容时才退回路径：路径非法要报路径错误，而不是「请先选择」
await assert.rejects(() => readTransferInput({ path: '' }), /请填写导出路径/);
await assert.rejects(() => readTransferInput({}), /请填写导出路径/);
await assert.rejects(() => readTransferInput({ content: '   ' }), /请填写导出路径/);
await assert.rejects(() => readTransferInput({ content: '', path: '/tmp/nope.json' }), /只允许导出到/);

// 7) 路径入口行为不变：隔离在 /sdcard 下建临时目录（与 account-transfer.mjs 同口径，不碰用户文件）
const dir = await mkdtemp('/sdcard/Download/DSH-Go/.pick-test-');
try {
  const file = join(dir, 'accounts.json');
  await writeFile(file, JSON.stringify(payload));
  assert.deepEqual(await readTransferFile(file), payload);
  assert.deepEqual(await readTransferInput({ path: file }), payload);
  // 白名单外仍是拒绝：内容入口不改变路径入口的安全边界
  await assert.rejects(() => readTransferFile('/tmp/jy-not-allowed.json'), /只允许导出到/);
}
finally { await rm(dir, { recursive: true, force: true }); }

console.log('transfer-file-pick ✓');