// 首屏骨架刷新不能把已经加载的模型目录清成 0。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const start = html.indexOf('window.mergeSkeletonChannels = function(');
const end = html.indexOf('window.applyChannels = function(', start);
assert.ok(start > 0 && end > start);
const context = vm.createContext({ window: {}, console });
vm.runInContext(html.slice(start, end), context);
const previous = [{ id: 'raccoon', models: ['m1', 'm2'], modelNames: { m1: '模型一' }, modelOn: { m1: false }, off: ['m1'] }];
const empty = [{ id: 'raccoon', models: [], modelNames: {}, modelOn: {}, off: [] }];
let merged = context.window.mergeSkeletonChannels(empty, previous);
assert.deepEqual(Array.from(merged[0].models), ['m1', 'm2']);
assert.equal(merged[0].modelNames.m1, '模型一');
assert.equal(merged[0].modelOn.m1, false);
assert.deepEqual(Array.from(merged[0].off), ['m1']);
// 真正的完整目录（或骨架带的非空目录）必须能覆盖旧目录。
merged = context.window.mergeSkeletonChannels([{ id: 'raccoon', models: ['m3'] }], previous);
assert.deepEqual(Array.from(merged[0].models), ['m3']);
// 新渠道没有旧值，保持原样。
merged = context.window.mergeSkeletonChannels([{ id: 'new', models: [] }], previous);
assert.equal(merged[0].id, 'new');
console.log('skeleton-model-merge ✓');
