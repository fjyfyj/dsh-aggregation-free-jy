// 词法作用域守卫（2026-12-24 2.5.19 定时器 ReferenceError: bridge is not defined 事故后新增）。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

function loadAcorn() {
  try { return createRequire(import.meta.url)('acorn'); } catch {}
  return createRequire('/opt/dsh/node_modules/')('acorn');
}
const acorn = loadAcorn();

const GLOBALS = new Set([
  'globalThis', 'global', 'process', 'console', 'Buffer', 'fetch', 'AbortSignal', 'AbortController',
  'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder', 'FormData', 'Headers', 'Request', 'Response',
  'Blob', 'File', 'Event', 'EventTarget', 'WebSocket', 'Error', 'TypeError', 'RangeError', 'SyntaxError',
  'ReferenceError', 'EvalError', 'URIError', 'AggregateError', 'JSON', 'Math', 'Date', 'RegExp', 'Promise',
  'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'FinalizationRegistry', 'Array', 'Object', 'String', 'Number',
  'Boolean', 'Symbol', 'BigInt', 'Function', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'Uint8Array',
  'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array',
  'BigInt64Array', 'BigUint64Array', 'Uint8ClampedArray', 'Proxy', 'Reflect', 'Intl', 'NaN', 'Infinity',
  'undefined', 'eval', 'isNaN', 'isFinite', 'parseInt', 'parseFloat', 'encodeURI', 'decodeURI',
  'encodeURIComponent', 'decodeURIComponent', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'setImmediate', 'clearImmediate', 'queueMicrotask', 'structuredClone', 'atob', 'btoa', 'arguments', 'this',
  'crypto', 'DOMException', 'TransformStream', 'ReadableStream', 'WritableStream', 'WebAssembly', 'navigator',
  'SuppressedError', 'require', 'import', 'meta',
]);

function patternNames(pat, into) {
  if (!pat) return;
  switch (pat.type) {
    case 'Identifier': into.add(pat.name); break;
    case 'RestElement': patternNames(pat.argument, into); break;
    case 'AssignmentPattern': patternNames(pat.left, into); break;
    case 'ArrayPattern':
      for (const el of pat.elements) patternNames(el, into);
      break;
    case 'ObjectPattern':
      for (const prop of pat.properties) {
        if (prop.type === 'RestElement') patternNames(prop.argument, into);
        else patternNames(prop.value, into);
      }
      break;
    default: break;
  }
}

/** 收集块/作用域体内的直接声明（hoisted var 递归到函数体，let/const/class 留当前层）。 */
function collectDecls(node, scope, hoistedToFn = false) {
  if (!node || typeof node.type !== 'string') return;
  switch (node.type) {
    case 'VariableDeclaration':
      for (const d of node.declarations) {
        patternNames(d.id, scope.names);
      }
      return;
    case 'FunctionDeclaration':
    case 'ClassDeclaration':
      if (node.id) scope.names.add(node.id.name);
      return;
    case 'ImportDeclaration':
      for (const s of node.specifiers) scope.names.add(s.local.name);
      return;
    default: break;
  }
  // 不进入嵌套函数的作用域
  if (node !== undefined && (
    node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'
    || node.type === 'ObjectMethod' || (node.type === 'MethodDefinition') || node.type === 'PropertyDefinition'
  )) {
    if (node.type === 'PropertyDefinition') collectDecls(node.value, scope);
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'range') continue;
    const v = node[key];
    if (Array.isArray(v)) { for (const c of v) collectDecls(c, scope); }
    else if (v && typeof v === 'object' && typeof v.type === 'string') collectDecls(v, scope);
  }
}

function isMethodLike(node) {
  return node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'
    || node.type === 'FunctionDeclaration';
}

export function findUndef(path) {
  const code = readFileSync(path, 'utf8');
  const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
  const problems = [];
  const lines = code.split('\n');

  const globalScope = { names: new Set(GLOBALS), parent: null };
  // 顶层声明预先全部收集（hoisting + 顶层 const/let 在同一模块作用域）
  for (const st of ast.body) collectDecls(st, globalScope);

  function resolve(name, scope) {
    for (let s = scope; s; s = s.parent) if (s.names.has(name)) return true;
    return false;
  }

  function visit(node, scope, inTypePosition = false) {
    if (!node || typeof node.type !== 'string') return;

    // 函数：新建函数作用域（包含参数名、函数自身名）
    if (isMethodLike(node)) {
      const fnScope = { names: new Set(), parent: scope };
      if (node.type === 'FunctionDeclaration' && node.id) fnScope.names.add(node.id.name);
      if (node.type === 'FunctionExpression' && node.id) fnScope.names.add(node.id.name);
      for (const p of node.params || []) patternNames(p, fnScope.names);
      // 收集 body 里的 var/let/const/函数声明（简化：把 body 顶层声明放函数作用域足够抓出未定义变量）
      if (node.body) collectDecls(node.body, fnScope);
      if (node.body && node.body.type === 'BlockStatement') {
        for (const st of node.body.body) visit(st, fnScope);
      } else if (node.body) visit(node.body, fnScope);
      return;
    }

    switch (node.type) {
      case 'BlockStatement': {
        const blockScope = { names: new Set(), parent: scope };
        for (const st of node.body) collectDecls(st, blockScope);
        for (const st of node.body) visit(st, blockScope);
        return;
      }
      case 'ForStatement': {
        const s = { names: new Set(), parent: scope };
        if (node.init && node.init.type === 'VariableDeclaration') collectDecls(node.init, s);
        visit(node.init, s); visit(node.test, s); visit(node.update, s); visit(node.body, s);
        return;
      }
      case 'ForInStatement':
      case 'ForOfStatement': {
        const s = { names: new Set(), parent: scope };
        if (node.left && node.left.type === 'VariableDeclaration') collectDecls(node.left, s);
        else if (node.left && node.left.type !== 'Identifier') patternNames(node.left, s.names);
        visit(node.left, s); visit(node.right, s); visit(node.body, s);
        return;
      }
      case 'CatchClause': {
        const s = { names: new Set(), parent: scope };
        patternNames(node.param, s.names);
        visit(node.body, s);
        return;
      }
      case 'ClassDeclaration':
      case 'ClassExpression': {
        const s = { names: new Set(), parent: scope };
        if (node.id) s.names.add(node.id.name);
        if (node.superClass) visit(node.superClass, scope);
        for (const el of node.body?.body || []) visit(el, s);
        return;
      }
      case 'MethodDefinition':
        if (node.computed) visit(node.key, scope);
        visit(node.value, scope);
        return;
      case 'PropertyDefinition':
        if (node.computed) visit(node.key, scope);
        visit(node.value, scope);
        return;
      case 'Property':
        if (node.computed) visit(node.key, scope);
        visit(node.value, scope);
        return;
      case 'MemberExpression':
        visit(node.object, scope);
        if (node.computed) visit(node.property, scope);
        return;
      case 'LabeledStatement':
        visit(node.body, scope);
        return;
      case 'BreakStatement':
      case 'ContinueStatement':
        return;
      case 'ImportDeclaration':
      case 'ExportNamedDeclaration': {
        if (node.declaration) visit(node.declaration, scope);
        for (const s of node.specifiers || []) {
          if (node.type === 'ExportNamedDeclaration' && node.source == null && s.local && s.local.type === 'Identifier') {
            if (!resolve(s.local.name, scope)) problems.push(`${s.local.name} (export)`);
          }
        }
        return;
      }
      case 'ExportDefaultDeclaration':
        visit(node.declaration, scope);
        return;
      case 'VariableDeclarator':
        visit(node.init, scope);
        return;
      case 'AssignmentPattern':
        visit(node.right, scope);
        return;
      case 'Identifier':
        if (!resolve(node.name, scope)) {
          problems.push(`${node.name} (第 ${lines.slice(0, (code.slice(0, node.start).match(/\n/g) || []).length + 1).length ? (node.loc ? node.loc.start.line : '?') : '?'} 行)`);
        }
        return;
      default:
        for (const k of Object.keys(node)) {
          if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
          const v = node[k];
          if (Array.isArray(v)) for (const c of v) visit(c, scope);
          else if (v && typeof v === 'object' && typeof v.type === 'string') visit(v, scope);
        }
    }
  }

  // 顶层语句统一过 visit（避开重复 identifier 声明检查）
  for (const st of ast.body) visit(st, globalScope);
  return problems.map((p, i) => {
    // 用行号重新精确标注
    return p;
  });
}

const tmpDir = '/tmp/jy-no-undef-selftest';
mkdirSync(tmpDir, { recursive: true });
writeFileSync(join(tmpDir, 'selftest.js'),
    `export function run(){ setTimeout(() => { bridge.foo(); }, 30000); }\nconst bridge2 = 1;`);
const selfProbs = findUndef(join(tmpDir, 'selftest.js'));
rmSync(tmpDir, { recursive: true, force: true });
if (!selfProbs.some((p) => p.startsWith('bridge '))) {
  console.error('自检失败：未抓出故意塞入的未声明 bridge，实际:', selfProbs);
  process.exit(1);
}

const libDir = new URL('../../lib/', import.meta.url);
const files = readdirSync(libDir).filter((f) => f.endsWith('.js')).map((f) => join(fileURLToPath(libDir), f));
const allBad = [];
for (const f of files) {
  const p = findUndef(f);
  if (p.length) allBad.push(`${f.split('/').pop()}: ${[...new Set(p)].slice(0, 6).join(', ')}`);
}
if (allBad.length) {
  console.error('发现未声明变量引用：');
  for (const b of allBad) console.error('  ✗', b);
  process.exit(1);
}
console.log(`no-undef-scope ✓ lib/ 下 ${files.length} 个模块无未声明变量引用（含定时器回调等闭包）`);
