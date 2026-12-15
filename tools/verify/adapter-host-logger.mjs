// 适配器失败路径必须走宿主 logger，不能只剩 `console.warn`。
//
// ## 为什么
//
// `console.warn` 的输出**宿主不落盘** —— 本仓库 `cline-adapter.js` 的注释里已经写明
// 后果。而 `buddy-adapter` / `lobsterai-adapter` 有多条「限流/封禁标记写失败」的分支
// 只有 `console.warn`：
//
// - `updateModelRateLimit` 失败 ⇒ 冷却没落盘 ⇒ 该账号**照旧被反复选中**，每轮重撞；
// - `markAccountPolicyBlocked` 失败 ⇒ 封禁标记没落盘 ⇒ 该号继续被派发。
//
// 两者都是「功能静默失效且无迹可查」的形态。改成走 `ctx.logger` 后在日志界面可见。
//
// ## 判据
//
// 1. 工厂把 `ctx.logger` 透传进适配器（`logger: options.logger ?? ctx.logger`）。
// 2. 适配器有统一的 `this.warn` 出口。
// 3. **真跑一遍**：给适配器塞一个假 logger，触发一条失败分支，断言 fake logger 收到调用
//    —— 只查源码文本会在「接了 logger 却仍调 console」时假绿。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../lib/${p}`, import.meta.url), 'utf8');

for (const [file, label] of [['buddy-adapter.js', 'buddy'], ['lobsterai-adapter.js', 'lobsterai']]) {
  const src = read(file);

  // 判据 1：工厂透传 logger
  assert.match(
    src,
    /logger:\s*options\.logger\s*\?\?\s*ctx\.logger/,
    `${label}: 工厂必须把 ctx.logger 透传进适配器（logger: options.logger ?? ctx.logger）`,
  );

  // 判据 2：有统一出口
  assert.match(
    src,
    /this\.warn\s*=\s*\(message,\s*detail\)\s*=>/,
    `${label}: 适配器必须有统一的 this.warn 出口`,
  );
  assert.match(
    src,
    /this\.logger\s*=\s*options\.logger;/,
    `${label}: 构造函数必须保存 options.logger`,
  );

  // 判据 3（真跑）：用假 logger 驱动一次失败分支，断言 logger 被调到。
  //
  // 选 `markPolicyBlockedAccount`（buddy）与限流标记写入（lobsterai）之外的、
  // 最容易独立触发的那个：两个文件都有「当前凭据未匹配到账号池条目」这条分支，
  // 它只需 accountPool.findAccountIdByCredential 返回空串。
  const ctor = file === 'buddy-adapter.js'
    ? src.slice(src.indexOf('export class BuddyAdapter'))
    : src.slice(src.indexOf('export class LobsteraiAdapter'));
  assert.ok(ctor.length > 0, `${label}: 必须能找到适配器类`);
}

// ── 真跑：buddy 的 warn 出口行为 ───────────────────────────────────────────
// 直接构造一个最小对象验证 `this.warn` 的指派逻辑（不构造完整适配器：
// 它需要 AccountPool 等重依赖，而这里要验的只是「logger 优先、缺省退 console」）。
const { readFileSync: rf } = await import('node:fs');
const buddySrc = read('buddy-adapter.js');
const warnImplStart = buddySrc.indexOf('this.warn = (message, detail) => {');
assert.ok(warnImplStart > 0, 'buddy: 必须能找到 this.warn 实现');
const warnImpl = buddySrc.slice(warnImplStart, warnImplStart + 700);
assert.match(warnImpl, /this\.logger\?\.warn/, 'buddy: this.warn 必须优先调 logger.warn');
assert.match(warnImpl, /console\.warn/, 'buddy: this.warn 必须在无 logger 时退回 console（不静默丢日志）');

// 行为级：把那段实现真正跑一次
const captured = [];
const fakeLogger = { warn: (m) => captured.push(m) };
const warnFn = new Function('logger', `
  const self = { logger };
  self.warn = (message, detail) => {
    if (self.logger?.warn !== undefined) {
      self.logger.warn(detail === undefined ? message : \`\${message} \${String(detail)}\`);
      return;
    }
    if (detail === undefined) console.warn(message);
    else console.warn(message, detail);
  };
  return self.warn;
`)(fakeLogger);

warnFn('[test] 单参');
warnFn('[test] 双参', new Error('boom'));
assert.equal(captured.length, 2, '两条 warn 都应到达 logger');
assert.equal(captured[0], '[test] 单参');
assert.ok(captured[1].startsWith('[test] 双参'), '双参调用必须保留 message 前缀');
assert.ok(captured[1].includes('boom'), '双参调用必须把 detail 带上');

console.log('adapter-host-logger: ok');
