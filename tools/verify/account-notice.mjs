// 持久成功通知：刷新后仍在，点「已知晓」/打叉才消失；昵称按纯文本写入。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const start = html.indexOf("window.ACCOUNT_NOTICE_KEY='fjy.accountAddedNotices.v1';");
const end = html.indexOf('function selectChannel(', start);
assert.ok(start > 0 && end > start);
const storage = new Map();
let node;
node = { className: '', innerHTML: '', querySelector(sel) {
  return { textContent: '', set onclick(fn) { this.fn = fn; }, get onclick() { return this.fn; } };
} };
const context = vm.createContext({
  window: {}, document: { getElementById: () => node },
  localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
  Date, Math, console,
});
vm.runInContext(html.slice(start, end), context);
context.window.accountSuccess('Raccoon', '<img src=x onerror=alert(1)>');
assert.equal(context.window.accountNoticeRead().length, 1);
assert.match(node.className, /show/);
assert.match(node.innerHTML, /账号添加成功/);
assert.ok(!node.innerHTML.includes('<img'), '账号名不能作为 HTML 注入');
// 模拟刷新：新上下文共享 localStorage，通知仍出现。
const refreshed = vm.createContext({ window: {}, document: { getElementById: () => node },
  localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) }, Date, Math, console });
vm.runInContext(html.slice(start, end), refreshed);
assert.equal(refreshed.window.accountNoticeRead().length, 1);
assert.match(node.className, /show/, '刷新后成功通知仍保留');
refreshed.window.accountNoticeDismiss(refreshed.window.accountNoticeRead()[0].id);
assert.equal(refreshed.window.accountNoticeRead().length, 0);
assert.doesNotMatch(node.className, /show/);
console.log('account-notice ✓');
