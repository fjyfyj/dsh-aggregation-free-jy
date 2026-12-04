// CSS 死规则分析：把 STYLES 解析成规则树，逐条判断「这条规则有没有可能在 DOM 上命中」。
//
// 判据（保守）：
//   · 一条规则的选择器里只要有**一个类名在 JS 区零引用**，它就永远匹配不到元素 ⇒ 死规则。
//     （`.A .B` 里 A 没人用 ⇒ 整条不可能命中，哪怕 B 还活着。）
//   · 容器规则（@media / @supports）自身不含类名：只有当**子规则全部死亡**时，
//     容器才算死，否则保留容器、只摘掉里面死的子规则。
//   · 选择器里没有 .dim-jh-* 的（:root / 标签 / 属性选择器）一律不判死。
//
// 删除用「规则树拼接」重建，不逐字符 splice、也不按行删：
//   · 逐字符 splice 会把相邻行粘在一起；
//   · 按行删会连带删掉注释里的括号，实测把 CSS 删成 349 个 `{` / 346 个 `}`。
//   拼接后强制做括号守恒自检，不守恒就拒绝写回。
//
// 用法：node tools/verify/dead-css-rules.mjs [bundle] [--list] [--apply]
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const apply = argv.includes('--apply');
const list = argv.includes('--list') || apply;
const fileArg = argv.find((a) => !a.startsWith('--'));
const file = fileArg ?? new URL('../../lib/client/jet-hub.js', import.meta.url).pathname;
const source = fs.readFileSync(file, 'utf8');

const marker = 'var STYLES = `';
const startIdx = source.indexOf(marker);
if (startIdx < 0) { console.log('❌ 找不到 var STYLES = `'); process.exit(1); }
const bodyStart = startIdx + marker.length;
let bodyEnd = -1;
for (let i = bodyStart; i < source.length; i++) {
  if (source[i] === '\\') { i++; continue; }
  if (source[i] === '`') { bodyEnd = i; break; }
}
if (bodyEnd < 0) { console.log('❌ STYLES 未闭合'); process.exit(1); }

const css = source.slice(bodyStart, bodyEnd);
const js = source.slice(bodyEnd);
const headLines = source.slice(0, bodyStart).split('\n').length - 1;

function liveInJs(name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(?<![A-Za-z0-9_-])' + esc + '(?![A-Za-z0-9_-])').test(js);
}
function classesIn(selector) {
  return [...new Set([...selector.matchAll(/\.(dim-jh-[A-Za-z0-9_-]+)/g)].map((m) => m[1]))];
}

// ── 解析成规则树：node = { start, bodyStart, end, selector, children, text } ──
function parseRules(text) {
  const roots = [];
  const stack = [];
  let i = 0;
  let pieceStart = 0;        // 当前规则（含前导注释/空白）的起点
  let inComment = false;
  let inString = null;
  while (i < text.length) {
    const c = text[i];
    const c2 = text[i + 1] ?? '';
    if (inComment) {
      if (c === '*' && c2 === '/') { inComment = false; i += 2; continue; }
      i++; continue;
    }
    if (inString !== null) {
      if (c === '\\') { i += 2; continue; }
      if (c === inString) inString = null;
      i++; continue;
    }
    if (c === '/' && c2 === '*') { inComment = true; i += 2; continue; }
    if (c === '"' || c === "'") { inString = c; i++; continue; }
    if (c === '{') {
      const braceAt = i;
      /* ⚠️⚠️ 选择器里**必须去掉前导注释**（2026-12-04 真机事故）。
       *
       * `pieceStart` 指向「上一条规则结束」，所以这一段的开头往往是**注释**：
       *   /* 聚合「待首次请求」占位胶囊……刻意与 .dim-jh-badgeBtn 外观一致但不共用类名 *​/
       *   .dim-jh-badgePending { ... }
       * 把注释一起当选择器 ⇒ `.dim-jh-badgeBtn`（已死）被判成这条规则的选择器之一
       * ⇒ **`.dim-jh-badgePending` 这条活规则被整条删掉**。
       * 后果：占位胶囊失去 `font-size:11px / height:22px` 这套尺寸，退回继承字号，
       * 变高变大，把输入框顶上去（用户 2026-12-04 报障）。
       * ⇒ 只取**最后一个块注释之后**的文字作为选择器。 */
      const selector = text.slice(pieceStart, braceAt).trim().replace(/^(?:\/\*[\s\S]*?\*\/\s*)+/, '').trim();
      const node = { start: pieceStart, braceAt, end: -1, selector, children: [], text: '' };
      if (stack.length === 0) roots.push(node);
      else stack[stack.length - 1].children.push(node);
      stack.push(node);
      i++;
      continue;
    }
    if (c === '}') {
      const node = stack.pop();
      if (node === undefined) { i++; continue; }
      node.end = i + 1;
      node.text = text.slice(node.start, node.end);
      // 子规则结束后，下一个 piece 从这里开始
      pieceStart = i + 1;
      i++;
      continue;
    }
    i++;
  }
  return { roots, tail: text.slice(pieceStart) };
}

const { roots, tail } = parseRules(css);

// ── 判定 ──
const deadNodes = [];
let liveRules = 0;
let skipped = 0;
function judge(node) {
  const isContainer = node.children.length > 0;
  if (isContainer) {
    // 容器自身选择器可能带类名（如 `@media` 里没有），一并检查
    const ownClasses = classesIn(node.selector);
    const ownDead = ownClasses.some((n) => !liveInJs(n));
    node.children.forEach(judge);
    const anyLiveChild = node.children.some((child) => !child.__dead);
    if (ownDead || !anyLiveChild) {
      node.__dead = true;
      deadNodes.push(node);
    } else {
      node.__dead = false;
      liveRules++;
    }
    return;
  }
  const classes = classesIn(node.selector);
  if (classes.length === 0) { skipped++; node.__dead = false; return; }
  const deadClass = classes.find((n) => !liveInJs(n));
  if (deadClass === undefined) { liveRules++; node.__dead = false; return; }
  node.__dead = true;
  node.__deadClass = deadClass;
  deadNodes.push(node);
}
roots.forEach(judge);

// 只报告「最外层」死节点（容器死了，子节点的行数已含在容器里）
const topDead = deadNodes.filter((n) => !deadNodes.some((other) => other !== n && other !== undefined
  && other.start <= n.start && other.end >= n.end && other.children.length > 0));

const totalDeadLines = topDead.reduce((sum, n) => sum + n.text.split('\n').length, 0);
function lineOf(pos) { return headLines + css.slice(0, pos).split('\n').length; }

console.log('文件:', path.basename(file));
console.log('规则节点:', roots.length, '（含容器内子规则）| 存活规则:', liveRules, '| 无类名保留:', skipped, '| 死规则:', topDead.length);
console.log('死规则合计行数:', totalDeadLines);

if (list) {
  console.log('--- 死规则（前 40 条）---');
  for (const n of topDead.slice(0, 40)) {
    console.log('  L' + lineOf(n.start) + '  ' + String(n.text.split('\n').length).padStart(3) + '行  ['
      + (n.__deadClass ?? '容器内全部死亡') + ']  ' + n.selector.replace(/\s+/g, ' ').slice(0, 78));
  }
  if (topDead.length > 40) console.log('  … 还有 ' + (topDead.length - 40) + ' 条');
}

if (apply) {
  if (topDead.length === 0) { console.log('无需改动'); process.exit(0); }
  const deadSet = new Set(topDead.map((n) => n.start));
  const kept = roots.filter((n) => !deadSet.has(n.start)).map((n) => n.text);
  const rebuilt = kept.join('') + tail;

  const braceOf = (text) => {
    let i = 0, inC = false, inS = null, open = 0, close = 0;
    while (i < text.length) {
      const c = text[i], c2 = text[i + 1] ?? '';
      if (inC) { if (c === '*' && c2 === '/') { inC = false; i += 2; continue; } i++; continue; }
      if (inS !== null) { if (c === '\\') { i += 2; continue; } if (c === inS) inS = null; i++; continue; }
      if (c === '/' && c2 === '*') { inC = true; i += 2; continue; }
      if (c === '"' || c === "'") { inS = c; i++; continue; }
      if (c === '{') open++;
      if (c === '}') close++;
      i++;
    }
    return [open, close];
  };
  const [o0, c0] = braceOf(css);
  const [o1, c1] = braceOf(rebuilt);
  if (o1 !== c1) {
    console.log('❌ 括号不守恒，拒绝写回：原 ' + o0 + '/' + c0 + ' → 新 ' + o1 + '/' + c1);
    process.exit(3);
  }

  const next = source.slice(0, bodyStart) + rebuilt + source.slice(bodyEnd);
  fs.writeFileSync(file, next);
  console.log('已写回:', path.basename(file), '| 删除', topDead.length, '条 /', totalDeadLines, '行 |',
    source.length, '->', next.length, '字符（非字节）');
}

console.log('RESULT: dead=' + topDead.length + ' lines=' + totalDeadLines);