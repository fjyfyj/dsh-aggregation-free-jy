// 授权完成提示：必须等后端「凭据已落库」终态，不能把占位账号当成功。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const start = html.indexOf('window.startLoginWatch = function(');
const end = html.indexOf('window.addOpenLogin = function(){', start);
assert.ok(start > 0 && end > start);

function harness(replies) {
  let tick;
  const toasts = [], calls = [];
  const context = vm.createContext({
    window: { ACC: { raccoon: [] }, API_LIVE: () => true,
      dshCall(path) { calls.push(path); return Promise.resolve(replies.shift()); },
      refreshAll() {}, renderAccounts() {}, renderTabs() {}, renderChannelCard() {},
    },
    setInterval(fn) { tick = fn; return 1; }, clearInterval() { tick = null; },
    toast(text) { toasts.push(text); }, encodeURIComponent, Date, console,
    renderTabs() {}, renderAccounts() {}, renderChannelCard() {}, applyChannels() {}, syncAccountCount() {},
  });
  vm.runInContext(html.slice(start, end), context);
  return { context, toasts, calls, tick: () => tick() };
}

// 占位/等待中不提示；只有 done:true 才提示成功。
{
  const h = harness([{ ok: true, done: false }, { ok: true, done: true, success: true }]);
  h.context.window.startLoginWatch('raccoon', 0, 'acc-1');
  h.tick();
  await new Promise(setImmediate);
  assert.ok(!h.toasts.some((t) => t.includes('添加成功')));
  h.tick();
  await new Promise(setImmediate);
  assert.ok(h.toasts.some((t) => t.includes('账号添加成功')), '真正落库必须明确提示');
  assert.match(h.calls[0], /acc-1\/login-status$/);
}
// 终态失败必须报失败，不能无感。
{
  const h = harness([{ ok: true, done: true, success: false, error: '授权被拒绝' }]);
  h.context.window.startLoginWatch('raccoon', 0, 'acc-1');
  h.tick();
  await new Promise(setImmediate);
  assert.ok(h.toasts.some((t) => t.includes('账号添加失败') && t.includes('授权被拒绝')));
}
// 无 accountId 的旧渠道仍按账号数增加兜底。
{
  const h = harness([{ channels: [{ id: 'raccoon', name: 'Raccoon', accounts: [{ id: 'new' }] }] }]);
  h.context.window.startLoginWatch('raccoon', 0, '');
  h.tick();
  await new Promise(setImmediate);
  assert.ok(h.toasts.some((t) => t.includes('账号添加成功')));
}
console.log('login-notice ✓');
