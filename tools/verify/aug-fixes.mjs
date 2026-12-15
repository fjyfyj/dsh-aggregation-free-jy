// 四个报障的回归（2026-12-06）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aggregateSeries } from '../../lib/stats-aggregate.js';
import { pointsDayKey } from '../../lib/points-ledger.js';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

// ① series 必须返回真实请求次数（不是 token 反推）
{
  /* ⚠️ 必须用 `pointsDayKey`（UTC+8 口径）—— `toISOString()` 是 UTC，
     东八区凌晨会差一天，取到的是空行（我第一版就这么错的，测得 0）。 */
  const day = pointsDayKey(Date.now());
  const days = new Map([[day, new Map([
    ['a|m1', { inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, reasoningTokens: 0, requests: 7 }],
    ['b|m2', { inputTokens: 200, outputTokens: 80, cacheReadTokens: 0, reasoningTokens: 0, requests: 3 }],
  ])]]);
  const r = aggregateSeries({ days, sinceDays: 1 });
  const row = r.days[r.days.length - 1];
  assert.equal(row.req, 10, '请求数必须来自账本 requests 的真实求和');
  assert.equal(row.usage, 430, 'token 用量不变');
  assert.ok(Object.hasOwn(row, 'req'), 'series 必须带 req 字段');
}

// ② 前端不许再用 token/9000 反推次数，也不许伪造局域网用量
{
  assert.ok(!/Math\.round\(v\/9000\)/.test(html), '不许再用 token/9000 估算请求数');
  assert.ok(!/share=0\.48\+rq\(\)\*0\.3/.test(html), '不许再用随机比例拆本机/局域网');
  assert.ok(!/SPLIT\.local\[i\]=Math\.round\(o\.usage\*0\.6\)/.test(html), '不许再用 60% 拍脑袋拆');
  assert.match(html, /hasSplit/, '接口给了拆分才拆');
  assert.match(html, /SPLIT\.lan\[i\]=hasSplit\?o\.lanTokens:0/, '没给拆分时局域网必须是 0');
}

// ③ 余额低标签：只显示、不改流程
{
  assert.match(html, /LOW_BALANCE_THRESHOLD_TOK = 30000/, '阈值 30K');
  assert.match(html, /余额低/, '要有「余额低」标签');
  // 必须只对 Token 口径且余额 > 0 生效（0 是额度用尽，另由状态表达）
  assert.match(html, /unitNow === 'tok' && ptsNow > 0 && ptsNow < LOW_BALANCE_THRESHOLD_TOK/,
    '判据必须排除 0 余额');
  // 不得进入任何流程判断
  assert.ok(!/ptsNow[^;]*candidate|ptsNow[^;]*slot|ptsNow[^;]*cooling/i.test(html),
    '余额低不得参与选号/冷却');
}

// ④ 诊断时间线文案：不许再有 1/4 这种写法
{
  assert.ok(!/' 第 ' \+ a\.seq \+ '\/' \+ a\.total/.test(html), '不许再显示 1/4 那种编号');
  assert.match(html, /候选 ' \+ a\.seq \+ '（共 ' \+ a\.total \+ ' 个）/, '要写中文全称');
}

// ⑤ 肖恩：余额不显示数字，只显示今日已领（用户 2026-12-06 定案）
{
  assert.match(html, /var hideBalance = \(c\.id === 'toter'\)/, '肖恩要特判隐藏余额');
  assert.match(html, /'今日已领'/, '小字改成今日已领');
  // 关键：只改显示，不能碰 pts 本身的判定
  assert.match(html, /if\(hideBalance\)\{[\s\S]{0,200}else \{\s*el\.querySelector\('\.acc-pts'\)\.textContent=window\.fmtAmt\(a\.pts,cu\);\s*\}/,
    '非肖恩渠道行为必须逐字不变');
  // 冻结机制本来就有，断言它还在（别被误删）
  const adapter = readFileSync(new URL('../../lib/toter-adapter.js', import.meta.url), 'utf8');
  assert.match(adapter, /export function recordsToterRateLimit/, '额度耗尽记录冻结的判据要在');
  assert.match(adapter, /nextUtc8DayStartMs\(nowMs\)/, 'quota 类冻结要按次日 0 点');
}

// ⑥ 总览用量：没配置日限额时不许显示「限额 0」（用户 2026-12-06 要求）
{
  /* `usageLimit` 全仓没有任何接口赋值，恒为 0 ⇒ 原先永远写「限额 0」。
     现在三处（今日/首屏/某日）都必须带 hasLimit 守卫。 */
  const guarded = (html.match(/hasLimit\d?\s*=\s*Number\(POOL\.usageLimit\)\s*>\s*0/g) || []).length;
  assert.ok(guarded >= 3, `三处用量文案都要有守卫，实际 ${guarded} 处`);
  assert.ok(!/\+\s*' \/ 限额 '\s*\+\s*fmtTok\(POOL\.usageLimit\)\s*;/.test(html),
    '不许再无条件拼接「/ 限额」');
  assert.match(html, /badge:\(Number\(POOL\.usageLimit\)>0\?\(\'日限额 '/, '指标卡徽标也要守卫');
  // 除法保护：限额为 0 时不能算出 Infinity/NaN
  assert.ok(!/Math\.round\(POOL\.todayUsage\/POOL\.usageLimit\*100\);/.test(html),
    '不许再直接除 usageLimit（0 会得到 Infinity）');
}

// ⑦ 渠道列表的目录读取必须有展示上限（用户 2026-12-06：进插件模型数先 0、过十秒才好）
{
  const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
  assert.match(idx, /CHANNELS_LIST_MODELS_TIMEOUT_MS = 3_000/, '要有 3 秒展示上限');
  assert.match(idx, /withDisplayDeadline\(\s*ctx\.llm\.listModels\(d\.id\)/, 'listModels 要包上限');
  assert.match(idx, /只放弃等待、不取消底层工作|只\*\*放弃等待/, '要写明不取消底层');
  // 超时后必须用同步缓存兜底，不能直接空
  assert.match(idx, /const cached = typeof adapter\?\.listAllModels === 'function'/, '超时要回落同步缓存');
  // 不许把上限套到能力探测/选号那条路
  assert.ok(!/withDisplayDeadline\(\s*this\.capabilityOf/.test(idx), '不得收紧能力探测');
}

console.log('aug-fixes ✓');
