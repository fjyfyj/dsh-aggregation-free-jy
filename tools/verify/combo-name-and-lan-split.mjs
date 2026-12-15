// 用户 2026-12-08 三个报障。
//
// ①「为什么有时候它的链路名字会变成 Combo:deepseek 4 1 Flash」
//   冷帧（目录未落地）时 `coldModelInfo` 直接把 **模型 id** 当展示名 ⇒
//   同一个模型在两个名字之间来回跳。
// ②「总览说局域网有量，点今天却显示没有」
//   `overview.usage` 有真实拆分，`series` 每天**不返回拆分** ⇒ 前端只能按
//   「本机=全部、局域网=0」画 ⇒ 同一天两处不同。
// ③「aggregateK 是啥模型」
//   插件代码、账本、环境里都搜不到这个串 ⇒ 断言它**不出现在我们的数据里**，
//   防止真有人以后把它写进来（或防止我误把它当事实）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comboNameFromId } from '../../lib/aggregate-adapter.js';
import { aggregateSeries } from '../../lib/stats-aggregate.js';

// ── ① 冷帧展示名：不能再是裸 id ─────────────────────────────────────────────
{
  // 用户报障里那一串「Combo:deepseek 4 1 Flash」正是 id 的排版形态
  assert.equal(comboNameFromId('combo:deepseek-4-1-flash'), 'Deepseek 4 1 Flash');
  assert.equal(comboNameFromId('combo:glm-5-3'), 'Glm 5 3');
  // 不含前缀时原样排版（不丢信息、也不加前缀）
  assert.equal(comboNameFromId('deepseek-4-1-flash'), 'Deepseek 4 1 Flash');
  // 空/异常输入不得抛错，也不得编出名字
  assert.equal(comboNameFromId(''), '');
  assert.equal(comboNameFromId(undefined), '');
  assert.equal(comboNameFromId('combo:'), 'combo:', '纯前缀不该被排版成空串');

  // 冷帧必须调用它（否则报障原样复发）
  const src = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
  const cold = src.slice(src.indexOf('coldModelInfo(provider, model) {'));
  assert.match(cold.slice(0, 1200), /name:\s*comboNameFromId\(model\)/,
    '冷帧展示名必须走 comboNameFromId，不能是裸 id');
  assert.doesNotMatch(cold.slice(0, 1200), /name:\s*model\s*,/,
    '冷帧不得再把模型 id 直接当展示名');
}

// ── ② series 必须给出每天的本机/局域网拆分 ──────────────────────────────────
{
  const day = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  // 桶键格式：`channel|provider|account|model`
  const buckets = new Map();
  buckets.set('aggregate|xlh|a1|deepseek', { inputTokens: 100, outputTokens: 0, requests: 2 });
  buckets.set('gateway|buddy|a2|hy4', { inputTokens: 900, outputTokens: 0, requests: 3 });
  const days = new Map([[day, buckets]]);

  const out = aggregateSeries({ days, sinceDays: 1 });
  const today = out.days.at(-1);
  assert.equal(today.date, day);
  assert.equal(today.usage, 1000, '总量不变');
  assert.equal(today.req, 5, '次数不变');
  /* ★ 这两个字段就是本次修的：没有它们，前端只能把全部算成「本机」、
     于是「总览主卡有局域网、点进今天没有」。 */
  assert.equal(today.localTokens, 100, '本机用量必须是真实拆分');
  assert.equal(today.lanTokens, 900, '局域网用量必须是真实拆分');
  assert.equal(today.localReqs, 2, '本机次数要真实');
  assert.equal(today.lanReqs, 3, '局域网次数要真实');
  assert.equal(
    today.localTokens + today.lanTokens, today.usage,
    '本机 + 局域网 必须等于总量（否则前端那两个数字自己打架）',
  );

  // 全是本机时，局域网必须是 0 —— 这正是用户报障里「我压根没设备调」的情形
  const onlyLocal = new Map();
  onlyLocal.set('aggregate|xlh|a1|deepseek', { inputTokens: 500, requests: 1 });
  const out2 = aggregateSeries({ days: new Map([[day, onlyLocal]]), sinceDays: 1 });
  assert.equal(out2.days.at(-1).lanTokens, 0, '没有网关桶时局域网必须为 0（不许拍脑袋分 40%）');
  assert.equal(out2.days.at(-1).localTokens, 500);
}

// ── ②b 前端必须真的用上这几个字段（后端给了不读等于没修）────────────────────
{
  const htmlRaw = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
  /* ⚠️ 必须**抹掉注释**再查：那行 `usage*0.6` 的旧代码就写在解释「为什么不能再这么做」
     的注释里，直接搜 HTML 会命中注释本身、误报成「还在拍脑袋拆分」。 */
  const html = htmlRaw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  assert.match(html, /typeof o\.localTokens==='number'/, '前端要认 localTokens');
  assert.match(html, /SPLIT\.lan\[i\]=hasSplit\?o\.lanTokens:0/, '局域网取真实值，缺省 0');
  // 旧缺陷：按 60% 拍脑袋拆分
  assert.doesNotMatch(html, /usage\s*\*\s*0?\.6/, '不得再按比例拍脑袋拆分');
}

// ── ②c 用量明细不得显示内部 id ──────────────────────────────────────────────
//
// 用户原话：「它就在详情的用量那里，往下翻能找到。aggregate 本机 1 次 · combo:deepseek-4-1-flash」
// `aggregate` 是内部 provider id（不在 `/channels` 的渠道表里），
// `combo:…` 是链路 id —— 两个都不该原样出现在用户面前。
{
  const raw = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
  assert.match(raw, /function channelNameOf\(/, '必须有渠道名解析（内部 id → 展示名）');
  assert.match(raw, /aggregate:'聚合'/, '内置映射里要有 aggregate → 聚合');
  assert.match(raw, /function modelNameOf\(/, '必须有链路 id → 展示名的解析');
  assert.match(raw, /model:modelNameOf\(r\.model\)/, '明细的模型名必须走解析，不能直接显示链路 id');
  assert.match(raw, /var nm=channelNameOf\(r\.channel\)/, '明细的渠道名必须走解析');
  // 反例：这行原写法会漏出裸 id
  assert.doesNotMatch(raw, /var nm=r\.channel\|\|'/, '不得再把内部 provider id 当渠道名');
  // 解析必须能兜底、不能返回空（空名字会让明细行没有标题）
  assert.match(raw, /CHAN_NAME_FALLBACK\[raw\] \|\| raw \|\| '未知渠道'/);
}

// ── ③ 我们的代码/数据里不该有 aggregateK 这种伪模型名 ───────────────────────
{
  for (const f of ['lib/aggregate-adapter.js', 'lib/stats-aggregate.js', 'lib/index.js']) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\baggregateK\b/, `${f} 里不该出现 aggregateK（那是伪模型名）`);
  }
}

console.log('combo-name-and-lan-split ✓');
