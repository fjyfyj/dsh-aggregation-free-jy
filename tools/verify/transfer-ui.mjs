// 账号管理前端回归：在**不含其它脚本块局部 esc()** 的环境执行真实代码。
// 守 2026-12-01 真机报障：接口返回 25 个账号，却因 ReferenceError 误报「接口没响应」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const start = html.indexOf('window.TR = { exportAccounts: [], preview: null };');
const end = html.indexOf('/* ---------------- 设置跳转', start);
assert.ok(start > 0 && end > start, '要找到账号管理脚本块');
const code = html.slice(start, end);
const nodes = new Map();
const node = (id) => {
  if (!nodes.has(id)) nodes.set(id, { id, style: {}, innerHTML: '', textContent: '', value: '', disabled: false });
  return nodes.get(id);
};
const checks = [{ checked: false, dataset: { trExport: '0' } }];
const context = vm.createContext({
  window: {}, document: {
    getElementById: node,
    querySelectorAll: (sel) => sel.includes('trExportList') ? checks : [],
    querySelector: () => ({ value: 'skip' }),
  },
  dshCall: async () => ({ accounts: [{ id: 'a', provider: 'raccoon', nickname: '<img src=x onerror=alert(1)>', hasCredential: true }] }),
  toast() {}, confirm: () => true, console,
});
vm.runInContext(code, context);
await context.window.trLoad();
assert.equal(context.window.TR.exportAccounts.length, 1);
const htmlOut = node('trExportList').innerHTML;
assert.match(htmlOut, /data-tr-export="0"/, '账号必须真的渲染成勾选项');
assert.ok(!htmlOut.includes('<img src=x'), '昵称必须 HTML 转义');
assert.match(htmlOut, /&lt;img/, '昵称中的尖括号必须转义');
assert.ok(!node('trExportList').textContent.includes('读取失败'), '渲染成功不能误报接口失败');
// 有恶意账号名也不能执行脚本；导入列表复用同一个转义函数。
context.window.TR.preview = { accounts: [{ id: 'b', provider: 'qoder', nickname: '<svg onload=alert(1)>', hasCredential: true, conflict: true }] };
context.window.trRenderImport();
assert.ok(!node('trImportList').innerHTML.includes('<svg onload'));
assert.match(node('trImportList').innerHTML, /本机已有/);
// 渠道分组与总览当前排序一致，空渠道不出现；积分模式账号也跟总览一致。
context.window.CHANNELS = [{ id: 'empty', hidden: false }, { id: 'qoder', name: 'Qoder' }, { id: 'raccoon', name: 'Raccoon' }];
context.window.ACC = { empty: [], qoder: [{ id: 'a', pts: 10, st: 'ok' }], raccoon: [{ id: 'c', pts: 30, st: 'ok' }, { id: 'b', pts: 20, st: 'ok' }] };
context.window.SORT = 'pts';
const groups = context.window.trGroups([
  { id: 'a', provider: 'qoder' }, { id: 'b', provider: 'raccoon' }, { id: 'c', provider: 'raccoon' },
]);
assert.deepEqual(Array.from(groups, (g) => g.provider), ['raccoon', 'qoder']);
assert.deepEqual(Array.from(groups[0].accounts, (r) => r.account.id), ['c', 'b']);
context.window.SORT = 'default';
context.window.ACC.raccoon = [{ id: 'c', pts: 30, st: 'ok' }, { id: 'b', pts: 20, st: 'ok' }];
const defaultGroups = context.window.trGroups([{ id: 'b', provider: 'raccoon' }, { id: 'a', provider: 'qoder' }, { id: 'c', provider: 'raccoon' }]);
assert.deepEqual(Array.from(defaultGroups, (g) => g.provider), ['qoder', 'raccoon']);
assert.equal(defaultGroups.some((g) => g.provider === 'empty'), false);
assert.deepEqual(Array.from(defaultGroups[1].accounts, (r) => r.account.id), ['c', 'b'], '默认模式账号顺序必须跟总览一致');
console.log('transfer-ui ✓');
