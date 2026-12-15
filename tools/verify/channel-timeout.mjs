// 渠道级 / 账号级首字超时（用户 2026-12-06 要求）。
//
// 要证的不是「字段能存」，而是**它真的接管了派发窗口**：
// 首选候选永不回字、也不理会 AbortSignal 时，dispatch 必须在**渠道级**设定的
// 时间点切到下一条候选，而不是沿用改前那条写死的 `账号级 × 12 + 5 秒`（245 秒）算法。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { normalizeChannelTimeoutMs, normalizeCombos } from '../../lib/combo-store.js';
import { readFileSync } from 'node:fs';

const NOW = 1_700_000_000_000;
const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };

function adapterWith(scripted, combo) {
  const calls = [];
  const adapter = new AggregateAdapter({ logger: { warn() {}, info() {}, error() {} } },
    { comboStore: { load: () => [] }, now: () => NOW });
  adapter.catalog = [{ id: 'combo:x', strategy: 'fallback', ...combo }];
  adapter.ctx = {
    logger: { warn() {}, info() {}, error() {} },
    llm: { stream(request) {
      const key = `${request.provider}/${request.model}`;
      calls.push(key);
      const fn = scripted[key];
      return (async function* () { yield* fn(request); })();
    } },
  };
  return { adapter, calls };
}

// ── 1) 归一化：默认 60 秒；必须严格高于账号级；0 = 关闭 ─────────────────────
assert.equal(normalizeChannelTimeoutMs(undefined, 20_000), 60_000, '默认 60 秒');
assert.equal(normalizeChannelTimeoutMs(null, 20_000), 60_000);
assert.equal(normalizeChannelTimeoutMs('', 20_000), 60_000);
assert.equal(normalizeChannelTimeoutMs(45_000, 20_000), 45_000, '合法值原样保留');
assert.equal(normalizeChannelTimeoutMs(0, 20_000), 0, '0 = 关闭渠道级');
assert.equal(normalizeChannelTimeoutMs(-5, 20_000), 60_000, '负数回默认');
// 硬约束：不得低于等于账号级
assert.ok(normalizeChannelTimeoutMs(10_000, 20_000) > 20_000, '低于账号级必须被抬上去');
assert.ok(normalizeChannelTimeoutMs(20_000, 20_000) > 20_000, '等于账号级也必须被抬上去');
assert.ok(normalizeChannelTimeoutMs(30_000, 90_000) > 90_000, '账号级 90 秒时渠道级要更高');
// 链路归一化：老配置补默认，且满足约束
{
  const [a] = normalizeCombos([{ id: 'combo:x', name: 'x', models: [{ provider: 'a', model: 'm' }] }]);
  assert.equal(a.channelTimeoutMs, 60_000, '老配置自动补 60 秒');
  const [b] = normalizeCombos([{ id: 'combo:y', name: 'y', models: [{ provider: 'a', model: 'm' }],
    firstTokenTimeoutMs: 120_000, channelTimeoutMs: 30_000 }]);
  assert.ok(b.channelTimeoutMs > b.firstTokenTimeoutMs, '违反约束的存储值必须被抬上去');
}

// ── 2) 真行为：渠道级到期必须切候选，且用「渠道级」而不是 245 秒 ─────────────
{
  const { adapter, calls } = adapterWith({
    // 首选永不回字、也不理 AbortSignal（模拟不认预算的适配器）
    'a/m1': async function* () { await new Promise(() => {}); },
    'b/m2': async function* () {
      yield { type: 'text-delta', index: 0, text: 'ok' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  }, { firstTokenTimeoutMs: 20_000, channelTimeoutMs: 120 });

  const startedAt = Date.now();
  const chunks = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  const elapsed = Date.now() - startedAt;

  assert.deepEqual(calls, ['a/m1', 'b/m2'], '渠道级到期必须切到下一条候选');
  assert.ok(chunks.some((c) => c.type === 'text-delta' && c.text === 'ok'), '第二条候选要真的产出内容');
  // 关键断言：不能等到 245 秒（写死算法）。宽松上限 3 秒，足够排除「算法没生效」。
  assert.ok(elapsed < 3_000, `必须在渠道级附近切换，实测 ${elapsed}ms（若走旧算法会是 245s）`);
}

// ── 3) 渠道级配 0 ⇒ 回退旧兜底算法（账号级 × 12 + 5 秒），行为与改前一致 ──────
{
  const src = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
  assert.match(src, /useChannelBudget \? channelBudgetMs : legacyOuterMs/,
    '0 时必须回退 legacyOuterMs，不能变成「无超时」');
  assert.match(src, /perAccountBudgetMs \* MAX_ACCOUNTS_ASSUMED \+ FIRST_TOKEN_OUTER_SLACK_MS/,
    '兜底算法要保留');
  // 账号级 0（关闭整层）⇒ 渠道级不该擅自开始计时
  assert.match(src, /useChannelBudget = timeoutEnabled/, '账号级关闭时渠道级必须一并失效');
  /* ⚠️⚠️ 这一条守的是本轮真实踩到的坑：`useChannelBudget` / `channelBudgetMs` /
     `outerTimeoutMs` 必须声明在 `try` **之外**，因为 `catch` 的日志要读它们。
     写在 `try` 内 ⇒ 一旦真的超时就走 catch ⇒ ReferenceError ⇒「换下一条候选」
     变成「整轮崩」。上面第 2 节的行为用例会真的触发超时，故它能抓到；
     这里再加一条静态断言，防止将来有人把声明改回去而行为用例恰好没覆盖到。 */
  assert.match(src, /let useChannelBudget = false;/, 'useChannelBudget 必须提前声明（catch 要读）');
  assert.match(src, /let outerTimeoutMs = 0;/, 'outerTimeoutMs 必须提前声明（catch 要读）');
  assert.match(src, /let channelBudgetMs = Number\(comboConfig\?\.channelTimeoutMs/, 'channelBudgetMs 必须提前声明');
}

// ── 4) 报错文案要说清是哪一层、能改哪里 ─────────────────────────────────────
{
  const src = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
  assert.match(src, /渠道级上限/, '渠道级超时的文案要指明层级');
  assert.match(src, /账号级/, '账号级超时的文案要指明层级');
  assert.match(src, /高级模式/, '要告诉用户去哪里调');
}

// ── 5) 后端路由：能存能读，且改账号级时保持约束 ─────────────────────────────
{
  const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
  assert.match(idx, /channelTimeoutMs: normalizeChannelTimeoutMs\(c\.channelTimeoutMs/, '列表要读该字段');
  assert.match(idx, /channelTimeoutMs: normalizeChannelTimeoutMs\(\s*body\?\.channelTimeoutMs/, '新建要收该字段');
  assert.match(idx, /patch\?\.channelTimeoutMs !== undefined/, 'PATCH 要接该字段');
  assert.match(idx, /normalizeChannelTimeoutMs\(merged\.channelTimeoutMs, merged\.firstTokenTimeoutMs\)/,
    '改账号级后要重算渠道级，否则会存出违反约束的配置');
}

// ── 6) 界面：两行都在高级模式里，且有约束校验 ────────────────────────────────
{
  const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
  assert.match(html, /账号级首字/, '高级模式要有账号级输入');
  assert.match(html, /渠道级首字/, '高级模式要有渠道级输入');
  assert.match(html, /setRouteChannelTimeout/, '渠道级要能存');
  assert.match(html, /必须高于账号级/, '界面要写明硬约束');
  assert.match(html, /渠道级必须高于账号级/, '填错时要明确拒绝，不能静默存成违反约束的值');
  assert.match(html, /'channelTimeoutMs'/, 'PATCH_ONLY 白名单要放行该字段');
  assert.match(html, /channelTimeoutMs:60000/, '恢复默认要写回 60 秒');
}

console.log('channel-timeout ✓');