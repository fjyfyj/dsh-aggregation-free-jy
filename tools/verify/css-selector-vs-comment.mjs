import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 死 CSS 分析器的选择器提取：**前导注释里的类名不算选择器**。
//
// ## 为什么单独钉这一条（2026-12-04 真机事故）
//
// 分析器把「上一条规则结束 → 当前 `{`」之间的整段文字当选择器，而那段开头
// 通常是**注释**。于是：
//
//     /* …刻意与 .dim-jh-badgeBtn 外观一致但不共用类名… */
//     .dim-jh-badgePending { font-size: 11px; … }
//
// 注释里的 `.dim-jh-badgeBtn`（当时已死）被当成这条规则的类名之一 ⇒ 整条
// `.dim-jh-badgePending`（**活规则**）被判死删掉。后果是占位胶囊失去
// `font-size:11px / padding:2px 9px` 这套尺寸，退回继承字号，变高变大，
// 把输入框顶上去 —— 用户 2026-12-04 报障的原话是「这个字太大了，把那个
// 输入框顶上来了」。
//
// 这条用例用两个最小样本把方向钉住：**注释里出现死类名不得牵连规则**。

const analyzer = new URL('./dead-css-rules.mjs', import.meta.url).pathname;

/** 造一个最小 bundle：STYLES 模板串 + 一小段 JS 区（决定哪些类名算活）。 */
function run(cssBody, jsBody) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-css-'));
  const file = join(dir, 'fake-bundle.js');
  writeFileSync(file, 'var STYLES = `\n' + cssBody + '\n`;\n' + jsBody + '\n');
  try {
    const out = execFileSync(process.execPath, [analyzer, file], { encoding: 'utf8' });
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ── 1) 注释里提到死类名 ⇒ 不得牵连后面那条活规则 ──
{
  const css = [
    '/* 说明文字里提到 .dim-jh-deadOne 这个名字，但它不是选择器的一部分。 */',
    '.dim-jh-liveOne { color: red; }',
  ].join('\n');
  const js = 'const x = "dim-jh-liveOne";';   // deadOne 在 JS 区零引用
  const out = run(css, js);
  assert.match(out, /RESULT: dead=0 lines=0/,
    '注释里出现死类名不得把后面的活规则判死：\n' + out);
}

// ── 2) 真死的选择器仍必须被判死（别为了修上面一条把判据放松了） ──
{
  const css = [
    '.dim-jh-liveOne { color: red; }',
    '.dim-jh-reallyDead { color: blue; }',
  ].join('\n');
  const js = 'const x = "dim-jh-liveOne";';
  const out = run(css, js);
  assert.match(out, /RESULT: dead=1/, '真正的死规则必须仍被判出来：\n' + out);
}

// ── 3) 反向：注释里提到**活**类名，也不该把死规则救活 ──
{
  const css = [
    '.dim-jh-liveOne { color: red; }',
    '/* 这里提到 .dim-jh-liveOne，但这条规则自己是死的。 */',
    '.dim-jh-reallyDead { color: blue; }',
  ].join('\n');
  const js = 'const x = "dim-jh-liveOne";';
  const out = run(css, js);
  assert.match(out, /RESULT: dead=1/, '注释里提到活类名不得把死规则救活：\n' + out);
}

// ── 4) 真文件回归：占位胶囊的基类规则必须在（它就是被误删过的那条） ──
{
  const real = new URL('../../lib/client/jet-hub.js', import.meta.url).pathname;
  const out = execFileSync(process.execPath, [analyzer, real], { encoding: 'utf8' });
  assert.match(out, /RESULT: dead=0 lines=0/, '当前 bundle 不应还有死 CSS：\n' + out);
}

console.log('css-selector-vs-comment ✓ 注释里的类名不算选择器 / 死规则仍判死 / 活规则不被牵连');