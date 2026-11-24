// 服务端 ESM 模块死代码报告：找出「没有被导出、也没有被任何可达声明引用」的顶层声明。
// 保守策略：导出的一律算活；初始化里带函数调用的算活（可能有副作用）；import 一律保留。
// 用法：node tools/verify/dead-code-server.mjs [目录或文件...] [--list]
import fs from 'node:fs';
import path from 'node:path';

const acorn = await import(process.env.JY_ACORN ?? '/opt/dsh/node_modules/acorn/dist/acorn.mjs');
const args = process.argv.slice(2);
const list = args.includes('--list');
const targets = args.filter((a) => !a.startsWith('--'));
const files = [];
for (const t of targets.length > 0 ? targets : ['/root/workspace/dsh-providers-jy/lib']) {
  const st = fs.statSync(t);
  if (st.isFile()) files.push(t);
  else for (const e of fs.readdirSync(t, { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith('.js')) files.push(path.join(t, e.name));
  }
}

function analyzeModule(file) {
  const source = fs.readFileSync(file, 'utf8');
  const lines = source.split('\n');
  const lineOf = (pos) => source.slice(0, pos).split('\n').length;
  let ast;
  try {
    ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true });
  } catch (error) {
    return { file, error: error.message };
  }
  const decls = new Map();
  const exported = new Set();
  const sideEffectRoots = new Set();
  const executableRefs = new Set();

  const noteNames = (node, kind, stmt, isExport) => {
    for (const name of namesOf(node)) {
      decls.set(name, { kind, start: stmt.start, end: stmt.end, line: lineOf(stmt.start), lines: lineOf(stmt.end) - lineOf(stmt.start) + 1, hasCall: hasCallInit(stmt, name) });
      if (isExport) exported.add(name);
      if (hasCallInit(stmt, name)) sideEffectRoots.add(name);
    }
  };
  for (const stmt of ast.body) {
    if (stmt.type === 'ExportNamedDeclaration') {
      if (stmt.declaration !== null && stmt.declaration !== undefined) {
        if (stmt.declaration.type === 'VariableDeclaration') noteNames(stmt.declaration, stmt.declaration.kind, stmt.declaration, true);
        else if (stmt.declaration.id) noteNames({ type: 'Identifier', name: stmt.declaration.id.name }, 'function', stmt.declaration, true);
      } else {
        for (const spec of stmt.specifiers) if (spec.local?.name) exported.add(spec.local.name);
      }
      continue;
    }
    if (stmt.type === 'ExportDefaultDeclaration') {
      const d = stmt.declaration;
      if (d.type === 'Identifier') exported.add(d.name);
      else if (d.id?.name) noteNames({ type: 'Identifier', name: d.id.name }, 'function', d, true);
      else executableRefs.add(stmt.start);
      continue;
    }
    if (stmt.type === 'ImportDeclaration') {
      for (const spec of stmt.specifiers) if (spec.local?.name) decls.set(spec.local.name, { kind: 'import', start: stmt.start, end: stmt.end, line: lineOf(stmt.start), lines: lineOf(stmt.end) - lineOf(stmt.start) + 1, hasCall: true });
      continue;
    }
    if (stmt.type === 'VariableDeclaration') noteNames(stmt, stmt.kind, stmt, false);
    else if (stmt.type === 'FunctionDeclaration' && stmt.id) noteNames({ type: 'Identifier', name: stmt.id.name }, 'function', stmt, false);
    else if (stmt.type === 'ClassDeclaration' && stmt.id) noteNames({ type: 'Identifier', name: stmt.id.name }, 'class', stmt, false);
  }

  const declRanges = [...decls.entries()].map(([name, d]) => ({ name, start: d.start, end: d.end })).sort((a, b) => a.start - b.start);
  const ownerOf = (pos) => {
    let lo = 0, hi = declRanges.length - 1, ans = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (declRanges[mid].start <= pos) { ans = declRanges[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    return ans !== null && pos < ans.end ? ans.name : null;
  };

  const declNamePositions = new Set();
  const mark = (node) => {
    if (node === null || typeof node !== 'object') return;
    if (node.type === 'Identifier' && node.__declName) declNamePositions.add(node.start);
    for (const k of Object.keys(node)) {
      if (k === 'parent' || k === '__declName') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(mark);
      else if (v && typeof v === 'object' && v.type) mark(v);
    }
  };
  // 用 simplify：直接重扫描一遍语法树，把「声明位置的标识符」记下来
  (function collect(n) {
    if (n === null || typeof n !== 'object') return;
    if (n.type === 'VariableDeclarator') { const ids = allIdentifiers(n.id); ids.forEach((id) => declNamePositions.add(id.start)); }
    if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) declNamePositions.add(n.id.start);
    if (n.type === 'ImportSpecifier' || n.type === 'ImportDefaultSpecifier' || n.type === 'ImportNamespaceSpecifier') declNamePositions.add(n.local.start);
    for (const k of Object.keys(n)) {
      if (k === 'parent') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(collect);
      else if (v && typeof v === 'object' && v.type) collect(v);
    }
  })(ast);

  const edges = new Map();
  const roots = new Set([...exported, ...sideEffectRoots]);
  const tk = acorn.tokenizer(source, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true });
  for (;;) {
    const t = tk.getToken();
    if (t.type.label === 'eof') break;
    if (t.type.label !== 'name') continue;
    if (declNamePositions.has(t.start)) continue;
    const name = t.value;
    if (!decls.has(name)) continue;
    if (exported.has(name)) { roots.add(name); continue; }
    const owner = ownerOf(t.start);
    if (owner === null) { roots.add(name); continue; }
    if (owner === name) continue;
    if (!edges.has(owner)) edges.set(owner, new Set());
    edges.get(owner).add(name);
  }
  const reachable = new Set(roots);
  const queue = [...roots];
  while (queue.length > 0) {
    const cur = queue.pop();
    for (const next of edges.get(cur) ?? []) if (!reachable.has(next)) { reachable.add(next); queue.push(next); }
  }
  const dead = [...decls.keys()].filter((n) => !reachable.has(n) && decls.get(n).kind !== 'import' && decls.get(n).hasCall !== true);
  return { file, lines, decls, dead, total: decls.size, reachable };
}
function namesOf(node) {
  if (node.type === 'Identifier') return [node.name];
  if (node.type === 'VariableDeclaration') return node.declarations.flatMap((d) => allIdentifiers(d.id).map((x) => x.name));
  return node.id ? [node.id.name] : [];
}
function allIdentifiers(p) {
  const out = [];
  (function walk(n) {
    if (n === null || typeof n !== 'object') return;
    if (n.type === 'Identifier') out.push(n);
    else if (n.type === 'RestElement') walk(n.argument);
    else if (n.type === 'AssignmentPattern') walk(n.left);
    else if (n.type === 'ObjectPattern') n.properties.forEach((x) => walk(x.value ?? x.argument));
    else if (n.type === 'ArrayPattern') n.elements.forEach(walk);
  })(p);
  return out;
}
function hasCallInit(stmt, name) {
  if (stmt.type === 'VariableDeclaration') {
    for (const d of stmt.declarations) {
      const declName = d.id.type === 'Identifier' ? d.id.name : null;
      if (declName !== null && declName !== name) continue;
      const init = d.init;
      if (init === null || init === undefined) return false;
      if (['CallExpression', 'NewExpression', 'AwaitExpression', 'TaggedTemplateExpression'].includes(init.type)) return true;
    }
    return false;
  }
  return false;
}

let totalDead = 0;
const rows = [];
for (const file of files) {
  const r = analyzeModule(file);
  if (r.error !== undefined) { rows.push({ file, error: r.error }); continue; }
  const deadLines = r.dead.reduce((sum, n) => sum + r.decls.get(n).lines, 0);
  totalDead += deadLines;
  if (r.dead.length > 0) rows.push({ file, count: r.dead.length, deadLines, dead: r.dead, decls: r.decls });
}
rows.sort((a, b) => (b.deadLines ?? -1) - (a.deadLines ?? -1));
console.log('扫描文件:', files.length, '| 有死声明的文件:', rows.filter((r) => r.count !== undefined).length, '| 死代码合计', totalDead, '行');
for (const r of rows.slice(0, 20)) {
  if (r.error !== undefined) { console.log('  解析失败', path.basename(r.file), r.error.slice(0, 60)); continue; }
  console.log(String(r.deadLines).padStart(6), '行', String(r.count).padStart(3), '个  ', path.basename(r.file));
}
if (list) {
  console.log('--- 明细（仅前 300 条）---');
  let shown = 0;
  for (const r of rows) {
    if (r.error !== undefined) continue;
    for (const n of r.dead) {
      if (shown++ > 300) break;
      console.log(path.basename(r.file).padEnd(28), String(r.decls.get(n).line).padStart(5), String(r.decls.get(n).lines).padStart(4) + '行', n);
    }
  }
}
