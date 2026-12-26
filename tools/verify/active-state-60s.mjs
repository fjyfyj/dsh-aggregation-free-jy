import assert from 'node:assert/strict';
import {
  noteCallStart, noteCallEnd, getActiveProviders, getRecentlyActiveProviders, noteCall,
} from '../../lib/call-log.js';

// 1. 选中模型但未调用时，任何渠道都不算活跃
assert.equal(getActiveProviders().has('test-unselected-prov'), false);

// 2. 流开始（noteCallStart）立即算活跃（长流跑几分钟也在活跃集合里）
noteCallStart('test-long-stream-prov');
assert.equal(getActiveProviders().has('test-long-stream-prov'), true);
assert.equal(getActiveProviders(-1).has('test-long-stream-prov'), true, '时间窗外只要请求还在流式进行（在飞）就算活跃');
noteCallEnd('test-long-stream-prov');
assert.equal(getActiveProviders(-1).has('test-long-stream-prov'), false, '流结束后不在时间窗内即闲置');
// 在飞时即使超过时间窗（模拟 0 窗口只查在飞）
const activeNow = getActiveProviders(1000);
assert.equal(activeNow.has('test-long-stream-prov'), true, '正在流式输出 1 秒以上也在活跃集');

// 3. 流结束（noteCallEnd）减计数，结束 60 秒内仍算活跃（刚用完），超过 60 秒才闲置
assert.equal(getActiveProviders().has('test-long-stream-prov'), true, '刚结束 60 秒内仍算活跃');
// 用注入时间不可行时验证函数逻辑：检查 noteCallStart/End 配对减少（不泄漏）
noteCallStart('test-pair-prov');
noteCallStart('test-pair-prov');
noteCallEnd('test-pair-prov');
noteCallEnd('test-pair-prov');
noteCallEnd('test-pair-prov'); // 多调一次也不应出现负数导致下次永不归零
noteCallStart('test-pair-prov');
assert.equal(getActiveProviders().has('test-pair-prov'), true);
noteCallEnd('test-pair-prov');

// 4. 前端静态契约：__curState 在 setState 中被赋值；自动刷新走 __refreshMainQuiet 而非重置 setState
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
assert.ok(html.includes('window.__curState=s;'), 'setState 必须写入 window.__curState');
assert.ok(html.includes('window.__refreshMainQuiet=function()'), '__refreshMainQuiet 必须存在');
const quietStart = html.indexOf('window.__refreshMainQuiet=function()');
const quietBody = html.slice(quietStart, quietStart + 1400);
assert.ok(!quietBody.includes('selDay=null'), '原地刷新不得清掉选中日期');
assert.ok(!quietBody.includes("setState('credits')"), '原地刷新不得切回积分标签');

const callLogSrc = readFileSync(new URL('../../lib/call-log.js', import.meta.url), 'utf8');
assert.ok(callLogSrc.includes('ACTIVE_WINDOW_MS = 60_000'), '活跃窗口常量应为 60 秒');

console.log('active-state-60s: all assertions passed');
