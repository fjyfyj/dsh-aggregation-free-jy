// 防「改了仓库但漏同步到已安装副本」——2026-12-05 真实事故：插件整个消失。
//
// ## 事故
//
// 给 `lib/toter-product.js` 新增了 `TOTER_MIN_CALL_BALANCE`，`lib/index.js` 里
// `import { TOTER_MIN_CALL_BALANCE }`。但同步到 profile 时**漏了这个文件**
// （只同步了 index / aggregate-adapter / qoder-adapter）⇒ 重启后
//
//     SyntaxError: The requested module './toter-product.js'
//     does not provide an export named 'TOTER_MIN_CALL_BALANCE'
//
// ⇒ **插件入口加载失败、整个插件从界面上消失**。
//
// 这类事故的特征是「仓库里一切正常（回归全绿），只有装上去的那份是坏的」，
// 而回归测的是仓库副本 —— **永远不会发现**。所以必须在**装完之后**再验一次。
//
// ## 这条用例守什么
//
// 只读检查（不改任何东西）：
//   ① 仓库 `lib/` 下的每个文件，在已安装副本里存在且**逐字节相同**；
//   ② 已安装副本的入口能被真正 import（能跑起来，不只是能解析）。
//
// ⚠️ 已安装副本不存在时**跳过**（不是失败）：开发机上可能根本没装。
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const REPO = new URL('../../lib/', import.meta.url).pathname;
const INSTALLED = process.env.JY_INSTALLED_LIB
  ?? '/root/.dsh/profiles/web/node_modules/dsh-aggregation-free-jy/lib/';

if (!existsSync(INSTALLED)) {
  console.log('profile-sync ⊘ 已安装副本不存在，跳过（开发机正常情形）');
  process.exit(0);
}

// ── ① 逐文件比对（含 client/ 子目录）──
const missing = [];
const differing = [];
function walk(dir, prefix = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) { walk(join(dir, entry.name), prefix + entry.name + '/'); continue; }
    if (!entry.name.endsWith('.js')) continue;
    const rel = prefix + entry.name;
    const installedPath = join(INSTALLED, rel);
    if (!existsSync(installedPath)) { missing.push(rel); continue; }
    if (readFileSync(join(dir, entry.name), 'utf8') !== readFileSync(installedPath, 'utf8')) differing.push(rel);
  }
}
walk(REPO);

assert.deepEqual(missing, [],
  `这些文件在仓库里有、已安装副本里没有（漏同步）：\n  ${missing.join('\n  ')}`);
assert.deepEqual(differing, [],
  `这些文件仓库与已安装副本不一致（漏同步或改后未重装）：\n  ${differing.join('\n  ')}`);

// ── ② 入口必须真的能 import（抓「导入了不存在的导出」这类）──
{
  const entry = join(INSTALLED, 'index.js');
  const mod = await import(entry);
  assert.ok(typeof mod.apply === 'function', '入口必须导出 apply（Cordis 契约）');
  assert.ok(mod.name !== undefined, '入口必须导出 name');
}

// ── ③ 跨文件导出必须存在（最容易漏的那类：改了 A 又改 B 调用它）──
{
  const product = await import(join(INSTALLED, 'toter-product.js'));
  assert.equal(typeof product.TOTER_MIN_CALL_BALANCE, 'number',
    'index.js 依赖 toter-product 的 TOTER_MIN_CALL_BALANCE —— 缺它就是 2026-12-05 那次事故');
}

console.log('profile-sync ✓ 已安装副本与仓库逐文件一致 / 入口可 import / 跨文件导出齐备');
