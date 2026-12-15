// 高级模式的界面契约（静态断言，不需要浏览器）。
//
// 守 2026-12-05 用户提问与要求：
//   「那个字样叫『调不好可以点上面的高级模式收起』是什么意思？收起来改的就不奏效了吗？」
//     ⇒ 收起**只是收起来**，值照常生效；文案必须这么说，不能让人以为收起=作废。
//   「把那个首字超时也放到高级模式里面」
//   「高级模式应该有一个使用默认 / 恢复默认按钮」
//   「真测连通和真测能力为什么只测前面 8 个」 ⇒ 前后端上限都提到 24，且截断要明说。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const index = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const probe = readFileSync(new URL('../../lib/capability-probe.js', import.meta.url), 'utf8');

const fnBody = (name) => {
  const start = html.indexOf(`window.${name}=function`);
  assert.ok(start > 0, `找不到 ${name}`);
  const end = html.indexOf('\n  };', start);
  assert.ok(end > start, `${name} 结尾没找到`);
  return html.slice(start, end);
};

// 1) 高级面板：明细要说清「收起不等于作废」
const adv = fnBody('__rtAdvHtml');
assert.match(adv, /收起只是把它们收起来，值照样管用/, '必须写明收起后仍然生效');
assert.ok(!/调不好可以点上面的/.test(adv), '旧那句误导文案必须消失');
// 2) 首字超时必须在高级面板里
assert.match(adv, /首字超时/, '首字超时要在高级模式里');
assert.match(adv, /setRouteFirstTokenTimeout/, '首字超时输入要真的能存');
// 3) 恢复默认按钮 + 五项默认值
assert.match(adv, /resetRouteAdv/, '高级面板要有恢复默认按钮');
const reset = fnBody('resetRouteAdv');
for (const [k, v] of [['firstTokenTimeoutMs', '20000'], ['rankCacheMs', '600000'],
  ['lockRounds', '3'], ['demoteOnError', 'true'], ['queueWaitTimeoutMs', '120000']]) {
  assert.match(reset, new RegExp(`${k}\\s*:\\s*${v}`), `恢复默认必须写回 ${k}=${v}`);
}
// 一次 PATCH，不要逐个 setter（否则中途失败留一半新一半旧）
assert.match(reset, /__advSave/, '恢复默认要走同一条保存通路');

// 4) 首字超时不该再在常显区出现第二份（避免两处输入框各存各的）
const firstTokenRows = html.match(/setRouteFirstTokenTimeout\(/g) || [];
assert.equal(firstTokenRows.length, 1, '首字超时输入框全页只该有一处');

// 5) 真测上限 24，且不再有 8 的硬切
assert.match(html, /PROBE_MAX=24/, '前端上限必须是 24');
// 只针对真测路径：`maskCred` 里的 slice(0,8) 是凭据打码，与真测无关。
assert.ok(!/r\.steps\.slice\(0,\s*8\)/.test(html), '前端不许再把真测切成 8 个');
assert.ok(!/items\.slice\(0,\s*8\)/.test(index), '真测联通后端不许再切 8 个');
assert.ok(!/items\.slice\(0,\s*8\)/.test(probe), '真测能力后端不许再切 8 个');
assert.match(html, /本次只测了前/, '被截断时必须明说，不能假装测完了');
// 后端回传截断信息，界面才有据可说
assert.match(index, /truncated: wanted > items\.length/, '真测联通要回传 truncated');
assert.match(index, /truncated: results\.length < reqCount/, '真测能力要回传 truncated');

console.log('route-adv-ui ✓');