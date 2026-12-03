// 「额度用尽」的冻结必须在**余额恢复后**自己消失（用户 2026-12-04 报障）。
// 症状：5 个肖恩号上游余额 1639/1448/1046/1600/1000（今天都签到了），
// 面板却全显示「余额不足」，且冻结写到当晚 00:00 —— 账号被平白封一整天。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextUtc8DayStartMs, isUtc8DayStart } from '../../lib/model-queue.js';

const NOW = Date.UTC(2026, 11, 4, 1, 20) - 8 * 3600 * 1000; // 2026-12-04 01:20 UTC+8

// 1) 判据：额度类冻结写在 UTC+8 零点；限流类不是
{
  assert.equal(isUtc8DayStart(nextUtc8DayStartMs(NOW)), true, '次日零点是额度类');
  assert.equal(isUtc8DayStart(NOW + 3_600_000), false, '+1 小时是限流类');
  // UTC+8 的 12-05 00:00 == UTC 的 12-04 16:00
  assert.equal(isUtc8DayStart(Date.UTC(2026, 11, 4, 16, 0, 0, 0)), true, 'UTC 16:00 才对应 UTC+8 零点');
  assert.equal(isUtc8DayStart(0), false, '非法值不算');
  assert.equal(isUtc8DayStart(undefined), false, '缺值不算');
  assert.equal(isUtc8DayStart('abc'), false, '脏值不算');
  // 与真正写入冻结的那个函数**同源**（否则「写的时候是零点、判的时候不是」会静默失效）
  const reset = nextUtc8DayStartMs(NOW);
  assert.ok(reset > NOW, '解禁时刻必须严格大于现在');
  assert.ok(reset - NOW <= 86_400_000, '且不超过一天');
}

// 2) 机制守卫：余额读成功且 > 0 时，必须清掉**额度类**冻结
{
  const src = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
  assert.ok(/record\.pts > 0 && typeof pool\.clearModelRateLimits === 'function'/.test(src),
    '余额 > 0 时应尝试清冻结');
  assert.ok(/filter\(\(modelId\) => isUtc8DayStart\(limits\[modelId\]\)\)/.test(src),
    '★ 只能清「解禁时刻是 UTC+8 零点」的那些，不能连真限流一起清');
  assert.ok(/pool\.clearModelRateLimits\(entry\.id, quotaKindModels\)/.test(src),
    '清的是该账号的**额度类模型**，不是整张表');
  // 不许退回「无条件清空」：那会把 429 限流也一起放掉 ⇒ 反复撞墙
  assert.ok(!/pool\.clearModelRateLimits\(entry\.id\)\s*;/.test(src),
    '不得无条件清空该账号的全部冻结');
}

// 3) 文案与清理必须用**同一个**判据（两套判据必有一处是错的）
{
  const ui = readFileSync(new URL('../../lib/ui-shape.js', import.meta.url), 'utf8');
  assert.ok(/import \{ isUtc8DayStart \} from '\.\/model-queue\.js'/.test(ui),
    'ui-shape 必须从 model-queue 引入同一份判据');
  assert.ok(!/function isUtc8DayStart\s*\(/.test(ui), 'ui-shape 不得再自带副本');
}

console.log('✓ quota-freeze-selfheal：额度类判据唯一 / 余额恢复后只清额度类 / 不误放限流');
