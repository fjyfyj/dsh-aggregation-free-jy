// 客户端 bundle 的「声明级」死代码分析：找出从 apply/inject/name 出发**够不到**的顶层声明。
//
// 为什么需要它：服务端那套 dead-code-server.mjs 对这份 bundle 完全失效 ——
// esbuild 把导出折叠成 `__export(client_exports, {...})` 对象字面量，文件里没有
// 一个 `export` 关键字，于是「没导出 ⇒ 当活」把所有死声明都放过了（实测报 0 行，
// 实际有 1200+ 行不可达）。
//
// 为什么不能「按连续区间整块删」：账本那一段下面紧挨着 credits / quota 格式化
// 辅助函数，它们是活的（胶囊面板在用）。整块删会把 `providerLabel` 一起删掉，
// 而它是在**惰性 inject 回调**里被引用的 —— apply 照样跑完、槽位照样注册，
// 直到用户打开界面才炸。所以必须按**声明**逐个判定，不能按行号区间。
//
// 用法：node tools/verify/dead-js-decls.mjs [bundle] [--list] [--apply]
import fs from 'node:fs';
import path from 'node:path';

const acorn = await import(process.env.JY_ACORN ?? '/opt/dsh/node_modules/acorn/dist/acorn.mjs');

const argv = process.argv.slice(2);
const apply = argv.includes('--apply');
const list = argv.includes('--list') || apply;
const fileArg = argv.find((a) => !a.startsWith('--'));
const strip = (name) => name;
const file = fileArg ?? new URL('../../lib/client/jet-hub.js', import.meta.url).pathname;
const source = fs.readFileSync(file, 'utf8');

// 1. 取出 STYLES 之后的 JS 区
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

const jsStart = bodyEnd + 1;
const js = source.slice(jsStart);

// ⚠️ JS 区末尾还有 factory 的收尾（`return module.exports; } });`），
//    那不是顶层语句，直接整段喂 acorn 会报「'return' outside of function」。
//    解析时截到收尾之前；偏移量仍相对 js，所以行号换算不受影响。
const wrapperAt = js.indexOf('\n    return module.exports;');
if (wrapperAt < 0) { console.log('❌ 找不到 factory 收尾'); process.exit(1); }
const parseText = js.slice(0, wrapperAt);

let ast;
try {
  ast = acorn.parse(parseText, { ecmaVersion: 'latest', sourceType: 'script' });
} catch (error) {
  console.log('❌ 解析失败:', error.message);
  process.exit(1);
}

// 2. 收集顶层声明
const decls = new Map(); // name -> { node, start, end }
for (const node of ast.body) {
  if (node.type === 'FunctionDeclaration' && node.id) {
    decls.set(node.id.name, { node, start: node.start, end: node.end });
  } else if (node.type === 'VariableDeclaration') {
    for (const d of node.declarations) {
      if (d.id?.type === 'Identifier') {
        decls.set(d.id.name, { node: d, start: node.start, end: node.end, whole: node });
      }
    }
  }
}

// 3. 引用提取：遍历一个子树里出现的所有标识符名
function namesIn(node, out) {
  if (node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const n of node) namesIn(n, out); return out; }
  if (typeof node.type === 'string') {
    if (node.type === 'Identifier') out.add(node.name);
  }
  for (const key of Object.keys(node)) {
    if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range') continue;
    namesIn(node[key], out);
  }
  return out;
}

// 每条声明「自己引用了谁」
const refs = new Map();
for (const [name, info] of decls) {
  const set = namesIn(info.node, new Set());
  set.delete(name); // 自引用不算
  refs.set(name, set);
}

// 4. 根：顶层（声明之外）引用的名字
const roots = new Set();
function walkTop(node, insideDecl) {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) walkTop(n, insideDecl); return; }
  if (typeof node.type === 'string') {
    if (node.type === 'Identifier' && !insideDecl) roots.add(node.name);
  }
  for (const key of Object.keys(node)) {
    if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range') continue;
    walkTop(node[key], insideDecl);
  }
}
const declNodes = new Set([...decls.values()].map((d) => d.node));
for (const node of ast.body) {
  if (declNodes.has(node)) continue;
  walkTop(node, false);
}
// 声明体内的引用要按「谁引用谁」递归，不能直接进 roots
// （apply 是函数声明，它对其它声明的引用会在 BFS 里展开）

// ⚠️ 导出声明在 STYLES **之前**（`__export(client_exports, { apply: () => apply, ... })`），
//    落在解析区间之外。不显式补进来，`apply` 会被判成死声明 —— 这正是「按区间解析」
//    时最容易漏的一步。
const EXPORTED_ROOTS = ['apply', 'inject', 'name'];
for (const n of EXPORTED_ROOTS) if (decls.has(n)) roots.add(n);

// 5. BFS
const reachable = new Set();
const queue = [...roots].filter((n) => decls.has(n));
for (const n of queue) reachable.add(n);
while (queue.length > 0) {
  const name = queue.pop();
  for (const next of refs.get(name) ?? []) {
    if (decls.has(next) && !reachable.has(next)) { reachable.add(next); queue.push(next); }
  }
}

const dead = [...decls.keys()].filter((n) => !reachable.has(n));
const lineOf = (pos) => js.slice(0, pos).split('\n').length + source.slice(0, jsStart).split('\n').length - 1;
function declLines(info) {
  const node = info.whole ?? info.node;
  return js.slice(node.start, node.end).split('\n').length;
}
const deadLines = dead.reduce((sum, n) => sum + declLines(decls.get(n)), 0);

console.log('文件:', path.basename(file));
console.log('顶层声明:', decls.size, '| 可达:', reachable.size, '| 死声明:', dead.length, '| 死声明占', deadLines, '行');

if (list) {
  const rows = dead.map((n) => ({ name: n, lines: declLines(decls.get(n)), line: lineOf((decls.get(n).whole ?? decls.get(n).node).start) }))
    .sort((a, b) => b.lines - a.lines);
  console.log('--- 死声明 ---');
  for (const r of rows) console.log('  L' + String(r.line).padStart(5) + '  ' + String(r.lines).padStart(3) + '行  ' + r.name);
}

if (apply) {
  if (dead.length === 0) { console.log('无需改动'); process.exit(0); }
  // 按导出声明**整行**删除（声明都在行首，独占若干整行）
  const killLines = new Set();
  for (const name of dead) {
    const info = decls.get(name);
    const node = info.whole ?? info.node;
    const first = js.slice(0, node.start).split('\n').length - 1;
    const last = js.slice(0, node.end).split('\n').length - 1;
    for (let n = first; n <= last; n++) killLines.add(n);
  }
  const jsLines = js.split('\n');
  const kept = jsLines.filter((_, n) => !killLines.has(n));
  const next = source.slice(0, jsStart) + kept.join('\n');
  fs.writeFileSync(file, next);
  console.log('已写回:', path.basename(file), '| 删除', killLines.size, '行 |',
    source.length, '->', next.length, '字符');
}

console.log('RESULT: dead=' + dead.length + ' lines=' + deadLines);