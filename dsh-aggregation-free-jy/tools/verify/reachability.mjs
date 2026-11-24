// 客户端 bundle 可达性分析核心：给 dead-code.mjs / prune-dead.mjs 共用。
// 保守策略：属性名、字符串键一律当成引用（宁可漏判死代码，不误判）。
import fs from 'node:fs';

export async function analyze(file, options = {}) {
  const acorn = await import(options.acornPath ?? process.env.JY_ACORN ?? '/opt/dsh/node_modules/acorn/dist/acorn.mjs');
  const source = fs.readFileSync(file, 'utf8');
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === '\n') starts.push(i + 1);
  const lineOf = (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };

  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
  const factory = findFactory(ast);
  if (factory === undefined) throw new Error('找不到 factory');
  const body = factory.body.body;

  const decls = new Map();
  for (const stmt of body) {
    const register = (name, kind) => {
      decls.set(name, { kind, start: stmt.start, end: stmt.end, line: lineOf(stmt.start), lines: lineOf(stmt.end) - lineOf(stmt.start) + 1 });
    };
    if (stmt.type === 'VariableDeclaration') {
      for (const d of stmt.declarations) {
        if (d.id.type === 'Identifier') register(d.id.name, stmt.kind);
        else patternNames(d.id).forEach((n) => register(n, stmt.kind));
      }
    } else if ((stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') && stmt.id) {
      register(stmt.id.name, stmt.type === 'FunctionDeclaration' ? 'function' : 'class');
    } else if (stmt.type === 'ExpressionStatement' && stmt.expression.type === 'AssignmentExpression' && stmt.expression.left.type === 'Identifier') {
      register(stmt.expression.left.name, 'assign');
    }
  }

  const declNamePositions = new Set();
  const markPattern = (p) => {
    if (p === null || typeof p !== 'object') return;
    if (p.type === 'Identifier') declNamePositions.add(p.start);
    else if (p.type === 'RestElement') markPattern(p.argument);
    else if (p.type === 'AssignmentPattern') markPattern(p.left);
    else if (p.type === 'ObjectPattern') p.properties.forEach((x) => markPattern(x.value ?? x.argument));
    else if (p.type === 'ArrayPattern') p.elements.forEach((e) => markPattern(e));
  };
  for (const stmt of body) {
    if (stmt.type === 'VariableDeclaration') stmt.declarations.forEach((d) => markPattern(d.id));
    else if ((stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') && stmt.id) declNamePositions.add(stmt.id.start);
    else if (stmt.type === 'ExpressionStatement' && stmt.expression.type === 'AssignmentExpression' && stmt.expression.left.type === 'Identifier') declNamePositions.add(stmt.expression.left.start);
  }

  const ranges = [...decls.entries()].map(([name, d]) => ({ name, start: d.start, end: d.end })).sort((a, b) => a.start - b.start);
  const ownerOf = (pos) => {
    let lo = 0;
    let hi = ranges.length - 1;
    let ans = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ranges[mid].start <= pos) { ans = ranges[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    return ans !== null && pos < ans.end ? ans.name : null;
  };

  const edges = new Map();
  const roots = new Set();
  const tokenizer = acorn.tokenizer(source, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true });
  for (;;) {
    const token = tokenizer.getToken();
    if (token.type.label === 'eof') break;
    if (token.type.label !== 'name') continue;
    if (declNamePositions.has(token.start)) continue;
    const name = token.value;
    const target = decls.has(name) ? name : null;
    if (target === null) continue;
    const owner = ownerOf(token.start);
    if (owner === null) { roots.add(target); continue; }
    if (owner === target) continue;
    if (!edges.has(owner)) edges.set(owner, new Set());
    edges.get(owner).add(target);
  }

  const reachable = new Set(roots);
  const queue = [...roots];
  while (queue.length > 0) {
    const cur = queue.pop();
    for (const next of edges.get(cur) ?? []) {
      if (reachable.has(next)) continue;
      reachable.add(next);
      queue.push(next);
    }
  }
  const deadNames = new Set([...decls.keys()].filter((n) => !reachable.has(n)));
  return { file, source, lines: source.split('\n'), decls, edges, roots, reachable, deadNames, lineOf };
}

function patternNames(p) {
  const out = [];
  const walk = (n) => {
    if (n === null || typeof n !== 'object') return;
    if (n.type === 'Identifier') out.push(n.name);
    else if (n.type === 'RestElement') walk(n.argument);
    else if (n.type === 'AssignmentPattern') walk(n.left);
    else if (n.type === 'ObjectPattern') n.properties.forEach((x) => walk(x.value ?? x.argument));
    else if (n.type === 'ArrayPattern') n.elements.forEach(walk);
  };
  walk(p);
  return out;
}

function findFactory(node) {
  let found;
  (function walk(n) {
    if (found !== undefined || n === null || typeof n !== 'object') return;
    if (n.type === 'Property' && n.key?.name === 'factory' && n.value?.type === 'ArrowFunctionExpression') { found = n.value; return; }
    for (const k of Object.keys(n)) {
      if (k === 'parent') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object' && v.type) walk(v);
    }
  })(node);
  return found;
}
