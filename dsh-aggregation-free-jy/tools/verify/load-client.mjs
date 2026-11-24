// 客户端 bundle 载入探针：模拟宿主 __ModuleLoader__，真实执行 factory，确认 bundle 能求值。
// 用法：node /root/workspace/dsh-providers-jy/tools/verify/load-client.mjs [bundle路径]
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const file = process.argv[2] ?? '/root/workspace/dsh-providers-jy/lib/client/jet-hub.js';
const code = fs.readFileSync(file, 'utf8');
// react/react-dom 从一个独立的解析根装载（默认 /tmp/verify-root，里面有宿主同版本 react 18）
const reqRoot = process.env.JY_REQ_ROOT ?? '/tmp/verify-root';
const cjs = createRequire(reqRoot + '/probe.cjs');

function elementStub(tag) {
  const el = {
    tagName: String(tag).toUpperCase(),
    style: {},
    dataset: {},
    children: [],
    attributes: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] ?? null; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(c) { this.children.push(c); return c; },
    append(...c) { this.children.push(...c); },
    insertBefore(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
    remove() {},
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }),
    focus() {}, blur() {}, click() {},
    set textContent(v) { this._text = v; }, get textContent() { return this._text ?? ''; },
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html ?? ''; },
  };
  return el;
}

const head = elementStub('head');
const documentStub = {
  head,
  body: elementStub('body'),
  documentElement: elementStub('html'),
  createElement: (t) => elementStub(t),
  createTextNode: (t) => ({ text: t }),
  createDocumentFragment: () => elementStub('fragment'),
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener() {}, removeEventListener() {},
  readyState: 'complete',
  visibilityState: 'visible',
};

const windowStub = {
  document: documentStub,
  location: { href: 'http://127.0.0.1:8326/ui/zhishu.html', origin: 'http://127.0.0.1:8326', protocol: 'http:' },
  navigator: { userAgent: 'node-probe', language: 'zh-CN' },
  localStorage: { _m: new Map(), getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
  requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0),
  cancelAnimationFrame: (h) => clearTimeout(h),
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  addEventListener() {}, removeEventListener() {},
  devicePixelRatio: 3,
};

let captured;
windowStub.__ModuleLoader__ = { load(entry) { captured = entry; } };
windowStub.window = windowStub;

const sandbox = {
  window: windowStub,
  document: documentStub,
  navigator: windowStub.navigator,
  localStorage: windowStub.localStorage,
  matchMedia: windowStub.matchMedia,
  requestAnimationFrame: windowStub.requestAnimationFrame,
  cancelAnimationFrame: windowStub.cancelAnimationFrame,
  getComputedStyle: windowStub.getComputedStyle,
  location: windowStub.location,
  console,
  setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  URL, URLSearchParams, TextEncoder, TextDecoder, AbortController,
  fetch: () => Promise.reject(new Error('probe: no fetch')),
  MutationObserver: class { observe() {} disconnect() {} },
  ResizeObserver: class { observe() {} disconnect() {} },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: file });

if (captured === undefined) {
  console.error('FAIL: bundle 没有调用 window.__ModuleLoader__.load');
  process.exit(1);
}
console.log('bundle id:', captured.id);

const primitives = {
  Button: (p) => null, Icon: (p) => null, Modal: (p) => null, Input: (p) => null,
  Select: (p) => null, Switch: (p) => null, Tooltip: (p) => null, Spinner: (p) => null,
};
const requireStub = (spec) => {
  if (spec === 'react') return cjs('react');
  if (spec === 'react-dom') return cjs('react-dom');
  if (spec === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
  throw new Error('probe: 未预期的 require("' + spec + '")');
};

const started = Date.now();
let exports;
try {
  exports = captured.factory(requireStub);
} catch (error) {
  console.error('FAIL: factory 求值抛错 ->', error && error.stack ? error.stack.split('\n').slice(0, 6).join('\n') : error);
  process.exit(2);
}
console.log('factory 求值 OK，耗时', Date.now() - started, 'ms');
const keys = Object.keys(exports ?? {});
console.log('exports(' + keys.length + '):', keys.join(', ') || '(空)');
const fns = keys.filter((k) => typeof exports[k] === 'function');
console.log('函数导出(' + fns.length + '):', fns.join(', '));
const nonFn = keys.filter((k) => typeof exports[k] !== 'function');
if (nonFn.length > 0) console.log('非函数导出:', nonFn.map((k) => k + ':' + typeof exports[k]).join(', '));
const styleTags = head.children.filter((c) => c.tagName === 'STYLE');
console.log('注入的 style 标签数:', styleTags.length, styleTags.length > 0 ? '| 首个 data-plugin=' + (styleTags[0].dataset.plugin ?? '') : '');
const applied = fns.filter((k) => /^apply$/.test(k));
console.log('apply 导出:', applied.join(', ') || '(无)');
console.log('RESULT: OK');
