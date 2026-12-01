// 两个默认入口：右上角加号选总览第一个渠道；详情页从积分开始。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
assert.match(html, /var DT='credits', DR=1/, '详情状态默认必须是积分');
assert.match(html, /onclick="openDetail\('credits'\)"/, '底部详情按钮必须打开积分');
assert.ok(!/onclick="openDetail\('usage'\)"/.test(html), '不能再硬编码打开用量');

const start = html.indexOf('window.openAddSheet = function(');
const end = html.indexOf('window.addPickCh = function(', start);
const context = vm.createContext({
  window: { ADD: { ch: '' }, chAuth: () => [{type:'browser'}] }, CHANNELS: [{ id: 'codearts' }, { id: 'qoderintl' }],
  closeSheets() {}, addRender() {}, openSheet(id) { context.opened = id; },
  encodeURIComponent, console,
});
vm.runInContext(html.slice(start, end), context);
context.window.openAddSheet();
assert.equal(context.window.ADD.ch, 'codearts', '无参数时必须选总览第一个渠道');
context.window.openAddSheet('qoderintl');
assert.equal(context.window.ADD.ch, 'qoderintl', '指定渠道时必须保留该渠道');
assert.equal(context.opened, 'addSheet');
console.log('ui-defaults ✓');
