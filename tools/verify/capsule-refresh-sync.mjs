import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 胶囊「刷新」必须同时刷新**折叠态数字**（用户 2026-12-19 报障）。
//
// ## 需求原文
//
// > 「明明插件里面它的那个积分余额已经刷新了，但是这个胶囊的积分余额却还没刷新，
// >   我点展开后的面板的刷新按钮，它也不变。」
//
// ## 为什么会这样（根因，不要改回去）
//
// 胶囊里其实有**两份**数据源：
//   · 折叠态的数字 + 面板「当前渠道」大字 ⇒ `usage.badge`（`capsuleBalanceOf(view.groups)`），
//     背后是 `usageBadge` 的进程级 `TtlCache`，TTL 120 秒；
//   · 面板「全池 / 其他渠道」列表 ⇒ `usage.pool`。
//
// `usage.pool` 的 `force` 分支原本只把 `channels[].balance` 更新（也就是上面第二份），
// 而徽标那份自己缓存着 ⇒ 用户点「刷新」看到提示「已真拉 N 个渠道」，
// 但胶囊上最大的那个数字**一字节都没变**。
//
// ## 契约
//
// ① `usage.pool` 的 `force` 分支必须在真拉 pool 之后**再刷徽标缓存**（同一份
//   `usageBadge.read` 实现，不许另写一份余额查询）；
// ② 刷完要用新值**重算全池合计**，否则「当前渠道变了、全池还是旧数」；
// ③ 前端 `refreshAll` 必须调用 `read.current()`（徽标重读），否则面板刷新后
//   折叠态仍停在旧快照 —— 那是「面板变了、胶囊没变」的另一半；
// ④ 预算不得放宽：胶囊是点开就要看的东西，25 秒等不到就保留缓存值。

const rpc = readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8');
const client = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');

// ── ① force 分支刷徽标缓存 ──
{
  const at = rpc.indexOf('case \'usage.pool\':');
  assert.ok(at > 0, '应能定位 usage.pool 分支');
  const slice = rpc.slice(at, at + 40_000);
  assert.match(slice, /if \(force && refreshed\.length > 0\)/, '必须只在 force 且真拉成功时才补刷徽标');
  // 补刷阶段复用徽标 read：第一轮 worker 已 force:true 写过徽标 TtlCache，补刷直接读缓存（不带 force）不再打两遍上游
  assert.match(slice, /usageBadge\.read\(row\.id(?:, \{ force: true \})?\)/,
    '补刷必须走徽标自己的 read（同一份实现，不许另写余额查询）');
  assert.match(slice, /row\.balance = sum;/, '补刷结果要写回该渠道行');
}

// ── ② 重算合计 ──
{
  const at = rpc.indexOf('if (force && refreshed.length > 0)');
  const slice = rpc.slice(at, at + 4000);
  assert.match(slice, /buildCapsulePool\(\{ channels, claimsByChannel, tokensByChannel, generatedAt \}\)/,
    '补刷后必须用 buildCapsulePool 重算（否则全池合计还是旧值）');
  assert.match(slice, /Object\.assign\(value, /, '重算结果要合并回返回对象');
  // 顺序：先补刷、后重算。反过来等于没刷。
  assert.ok(slice.indexOf('usageBadge.read(') < slice.indexOf('Object.assign('),
    '必须先刷徽标再重算合计');
}

// ── ④ 预算不得放宽 ──
{
  const at = rpc.indexOf('if (force && refreshed.length > 0)');
  const slice = rpc.slice(at, at + 4000);
  assert.match(slice, /Date\.now\(\) \+ 25_000/, '补刷预算仍是 25 秒（胶囊点开就要看，不能更久）');
  assert.doesNotMatch(slice, /60_000|120_000/, '不得为了补刷把预算放大到分钟级');
}

// ── ③ 前端 refreshAll 要重读徽标 ──
{
  const at = client.indexOf('const refreshAll = async () =>');
  assert.ok(at > 0, '应能定位 refreshAll');
  const slice = client.slice(at, at + 2000);
  // 2026-12-26 起允许附带 `currentOnly: true`（只真拉当前渠道、不卡全池 25 秒预算），force:true 语义不变
  assert.match(slice, /readPool\(\{ force: true(?:,[^}]*)?\}/, '刷新要走 force 读数（可限当前渠道）');
  assert.match(slice, /read\.current\(\)/, '刷新后必须重读徽标（折叠态数字的来源）');
}

console.log('capsule-refresh-sync ✓ force 同时刷徽标 + 重算合计 + 前端重读 + 预算不放宽');
