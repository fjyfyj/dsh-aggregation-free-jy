// CSS 死类扫描：把 STYLES 模板字符串里定义的每个 .dim-jh-* 类名，
// 与「JS 区（STYLES 之后）+ HTML 字符串」里的引用做比对。
//
// 判定规则（保守，宁可漏报不误报）：
//   一个类名只要在 CSS 之外出现过一次，就算活。
//   CSS 内部互相引用（.a .b、.a > .b）不算引用 —— 那些只是样式修饰，
//   父级类名自己没人用时，整条规则本来就不会生效。
//
// 用法：node tools/verify/dead-css-classes.mjs [bundle路径] [--list]
import fs from 'node:fs';
import path from 'node:path';

const file = process.argv[2] && !process.argv[2].startsWith('--')
  ? process.argv[2]
  : new URL('../../lib/client/jet-hub.js', import.meta.url).pathname;
const list = process.argv.includes('--list');

const source = fs.readFileSync(file, 'utf8');

// 1. 定位 STYLES 模板字符串（`var STYLES = \` ... \`;`）
const styleStart = source.indexOf('var STYLES = `');
if (styleStart < 0) {
  console.log('❌ 找不到 var STYLES = `');
  process.exit(1);
}
const bodyStart = styleStart + 'var STYLES = `'.length;
let bodyEnd = -1;
for (let i = bodyStart; i < source.length; i++) {
  if (source[i] === '\\') { i++; continue; }
  if (source[i] === '`') { bodyEnd = i; break; }
}
if (bodyEnd < 0) {
  console.log('❌ STYLES 模板字符串没有闭合');
  process.exit(1);
}

const cssText = source.slice(bodyStart, bodyEnd);
const jsText = source.slice(bodyEnd);

// 2. 抽出 CSS 里定义过的类名
const defined = new Map(); // name -> 首次出现行号
const cssLineBase = source.slice(0, bodyStart).split('\n').length - 1;
cssText.split('\n').forEach((line, index) => {
  const lineNo = cssLineBase + index + 1;
  for (const match of line.matchAll(/\.(dim-jh-[A-Za-z0-9_-]+)/g)) {
    if (!defined.has(match[1])) defined.set(match[1], lineNo);
  }
});

// 3. 在 JS 区里找引用
//    ⚠️ 必须按「完整类名边界」比：`dim-jh-cap` 不能因为 `dim-jh-capDot` 出现过就算活；
//    反过来 `dim-jh-capDot` 出现在 `"dim-jh-cap"` 里也不算 —— 用负向断言卡住。
function referencedInJs(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 类名字符集是 [A-Za-z0-9_-]，所以前后各卡一个「不是类名字符」即可
  const pattern = new RegExp('(?<![A-Za-z0-9_-])' + escaped + '(?![A-Za-z0-9_-])');
  return pattern.test(jsText);
}

const dead = [];
for (const [name, lineNo] of defined) {
  if (!referencedInJs(name)) dead.push({ name, lineNo });
}

// 4. 统计规则条数（死类名下有多少行 CSS）
function cssLinesFor(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp('(?<![A-Za-z0-9_-])\\.' + escaped + '(?![A-Za-z0-9_-])');
  const lines = cssText.split('\n');
  let count = 0;
  for (const line of lines) {
    // 只看「选择器行」：含 { 或本身就是选择器续行
    if (pattern.test(line)) count++;
  }
  return count;
}

const totalClasses = defined.size;
console.log('文件:', path.basename(file));
console.log('STYLES 区: 行 ' + (cssLineBase + 1) + '–' + (cssLineBase + cssText.split('\n').length) + ' | JS 区起自第 ' + (cssLineBase + cssText.split('\n').length + 1) + ' 行');
console.log('定义的 .dim-jh-* 类名:', totalClasses, '| 零引用:', dead.length);

if (list && dead.length > 0) {
  console.log('--- 零引用类名 ---');
  for (const d of dead) {
    const n = cssLinesFor(d.name);
    console.log('  ' + String(n).padStart(3) + ' 行  ' + d.name + '  (首次定义 L' + d.lineNo + ')');
  }
}

// 机器可读结论，给 regress.sh 用
console.log('RESULT: dead=' + dead.length + ' total=' + totalClasses);