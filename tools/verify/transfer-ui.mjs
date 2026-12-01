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
console.log('transfer-ui ✓');
