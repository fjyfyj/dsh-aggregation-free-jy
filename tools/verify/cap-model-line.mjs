// 胶囊展开面板头部的模型名（2026-12-06 用户报障）。
//
// 用户原话：「就是最顶上那里呀，它不是会显示模型名吗，渠道名左边会显示模型名。」
// 真实缺陷：模型名原先与渠道名**拼在同一个 `.dim-jh-capTitle`** 里，而该类带
// `white-space:nowrap` + `text-overflow:ellipsis` ⇒ 名字一长整个被省略号吃掉。
// 模型名是用户判断「现在跑哪个模型」的唯一依据，截断等于看不见。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const client = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');

// ── 1) 模型名必须单独成一行，不能拼进标题 ──────────────────────────────────
{
  // 旧的拼接写法必须消失
  assert.ok(!/\$\{label\}\$\{[^}]*modelId[^}]*\} \? ` · \$\{modelId\}` : ""\}/.test(client),
    '模型名不该再拼在渠道名后面');
  assert.ok(!/capTitle" \},\s*\n?\s*`\$\{label\}[^`]*modelId/.test(client),
    'capTitle 里不该再出现 modelId');
  // 新写法：标题只放 label，模型名走独立元素
  assert.match(client, /className: "dim-jh-capTitle" \}, label\)/,
    '渠道名单独占标题，不再拼接');
  /* ⚠️ 语义是「**上面渠道、下面它正在用的模型**」（2026-12-24 用户明确纠正：
     「我记得我在设计之初就是显示那个顶上是渠道，然后下面是跟着那个渠道正在用的模型」）。
     ⇒ 聚合时必须显示**真实模型**，缺省也不许退回虚拟模型 id（`combo:xxx`）。 */
  assert.match(client, /className: "dim-jh-capModel" \},\s*\n?\s*resolvedModelName/,
    '模型名要用独立元素 dim-jh-capModel，且优先显示真实模型');
  assert.match(client, /suppressRawModelId/u.test(client) ? /suppressRawModelId === true \? null : modelId/u : /$^/,
    '聚合时不得退回显示 combo:xxx 这类虚拟 id');
  // 真实模型必须由后端 activeProvider 端点带回（否则永远是 undefined，等于没做）
  const rpc = readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8');
  assert.ok(/case 'aggregate\.activeProvider'/u.test(rpc), '要有 activeProvider 端点');
  assert.ok(/activeTarget/u.test(rpc), '要取「渠道 + 真实模型」');
  const adapter = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
  assert.ok(/activeModelByModel\.set\(modelKey, target\.realId\)/u.test(adapter),
    '提交时要记下真实模型（target.realId）');
}

// ── 2) 样式契约：标题不再省略号；模型名可换行且绝不 ellipsis ────────────────
{
  const titleRule = /\.dim-jh-capTitle \{[^}]*\}/.exec(client)?.[0] ?? '';
  assert.ok(titleRule.length > 0, '要找到 .dim-jh-capTitle 规则');
  assert.ok(!titleRule.includes('text-overflow:ellipsis'),
    '标题不能再省略号截断（渠道名被截就看不出是哪个渠道）');
  assert.ok(!titleRule.includes('white-space:nowrap'),
    '标题不能再 nowrap（那会强制单行溢出）');
  assert.match(titleRule, /overflow-wrap:\s*anywhere/, '标题要允许随时断行');

  const modelRule = /\.dim-jh-capModel \{[^}]*\}/.exec(client)?.[0] ?? '';
  assert.ok(modelRule.length > 0, '要找到 .dim-jh-capModel 规则');
  assert.ok(!modelRule.includes('text-overflow:ellipsis'), '模型名绝不省略');
  assert.ok(!modelRule.includes('white-space:nowrap'), '模型名必须可换行');
  assert.match(modelRule, /overflow-wrap:\s*anywhere/, '模型名允许随时断行');

  // 颜色变量必须真实存在，否则文字会变成 transparent（看不见）
  assert.match(client, /--capv-txt2:#/, '--capv-txt2 必须在该面板里定义');
  assert.ok(modelRule.includes('var(--capv-txt2)'), '模型名用已定义的次级文字色');
}

// ── 3) 上一轮改错的位置不该被反复折腾 ──────────────────────────────────────
//
// 用户 2026-12-06 先说「渠道旁边的模型被截断」，我先改了插件主页的渠道卡片；
// 实际他指的是**胶囊展开面板**。渠道卡片那处改动本身是对的（模型行换行平铺），
// 保留；这里只断言它没被回退，以免来回改造成新的回归。
{
  const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
  assert.match(html, /id="chModels"/, '渠道卡片的模型行仍在');
  assert.match(html, /val-wrap/, '渠道卡片模型行仍是换行平铺（上次的修复不回退）');
}

console.log('capcap-model-line ✓');