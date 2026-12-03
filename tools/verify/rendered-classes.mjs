// 渲染期类名采集：把 ctx 注册的每个组件用 react-dom/server 真渲染一遍，
// 收集这次渲染实际产出的所有 className。
//
// 目的：给「删死 CSS」提供**运行时**证据 —— 静态「JS 里没这个字符串」可能被
// 模板拼接、或者被别的模块注入绕开；渲染出来的是什么，就是什么。
//
// 用法：node tools/verify/rendered-classes.mjs [bundle] [--json]
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const fileArg = argv.find((a) => !a.startsWith('--'));
const file = fileArg ?? new URL('../../lib/client/jet-hub.js', import.meta.url).pathname;
const code = fs.readFileSync(file, 'utf8');
const reqRoot = process.env.JY_REQ_ROOT ?? '/tmp/verify-root';
const cjs = createRequire(reqRoot + '/probe.cjs');

const noop = () => {};
function stubEl(tag) {
  const el = {
    tagName: String(tag).toUpperCase(), style: {}, dataset: {}, children: [], attributes: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] ?? null; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(c) { this.children.push(c); return c; },
    append(...c) { this.children.push(...c); return c; },
    insertBefore(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
    remove: noop, addEventListener: noop, removeEventListener: noop,
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }),
    focus: noop, blur: noop, click: noop,
    set textContent(v) { this._t = v; }, get textContent() { return this._t ?? ''; },
    set innerHTML(v) { this._h = v; }, get innerHTML() { return this._h ?? ''; },
  };
  return el;
}
const head = stubEl('head');
const documentStub = {
  head, body: stubEl('body'), documentElement: stubEl('html'),
  createElement: (t) => stubEl(t), createTextNode: (t) => ({ text: t }),
  createDocumentFragment: () => stubEl('fragment'),
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
  addEventListener: noop, removeEventListener: noop,
  readyState: 'complete', visibilityState: 'visible',
};
const windowStub = {
  document: documentStub,
  location: { href: 'http://127.0.0.1:8326/ui/zhishu.html', origin: 'http://127.0.0.1:8326', protocol: 'http:' },
  navigator: { userAgent: 'render-probe', language: 'zh-CN' },
  localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } },
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
  requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0),
  cancelAnimationFrame: (h) => clearTimeout(h),
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  addEventListener: noop, removeEventListener: noop, devicePixelRatio: 3,
};
let captured;
windowStub.__ModuleLoader__ = { load(e) { captured = e; } };
windowStub.window = windowStub;
const sandbox = {
  window: windowStub, document: documentStub, navigator: windowStub.navigator,
  localStorage: windowStub.localStorage, matchMedia: windowStub.matchMedia,
  requestAnimationFrame: windowStub.requestAnimationFrame,
  cancelAnimationFrame: windowStub.cancelAnimationFrame,
  getComputedStyle: windowStub.getComputedStyle, location: windowStub.location,
  console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  URL, URLSearchParams, TextEncoder, TextDecoder, AbortController,
  fetch: () => Promise.reject(new Error('render-probe: no fetch')),
  MutationObserver: class { observe() {} disconnect() {} },
  ResizeObserver: class { observe() {} disconnect() {} },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: file });

const primitives = {
  Button: (p) => null, Icon: () => null, Modal: () => null, Input: () => null,
  Select: () => null, Switch: () => null, Tooltip: () => null, Spinner: () => null,
};
const requireStub = (spec) => {
  if (spec === 'react') return cjs('react');
  if (spec === 'react-dom') return cjs('react-dom');
  if (spec === 'react-dom/server') return cjs('react-dom/server');
  if (spec === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
  throw new Error('render-probe: 未预期 require("' + spec + '")');
};
const exports = captured.factory(requireStub);
const React = cjs('react');
const { renderToStaticMarkup } = cjs('react-dom/server');

const registrations = [];
function rec(desc, component) {
  registrations.push({ name: desc?.name, id: desc?.id, component });
  return noop;
}
const ctx = {
  effect(fn) { try { fn(); } catch { /* 样式注入在探针里会失败，无所谓 */ } return noop; },
  inject(_n, fn) { try { fn({}); } catch { /* ignore */ } },
  when: noop, on: noop, off: noop, emit: noop,
  logger: { info: noop, warn: noop, error: noop, debug: noop },
  connection: { rpc: { call: async () => ({ ok: true, value: null }) } },
  modelDirectories: {
    directoryFor: () => ({
      store: { getSnapshot: () => ({ current: null, status: 'idle' }), subscribe: () => noop },
      load: async () => {}, syncInputs: noop,
    }),
  },
  sessions: { list: () => [], get: () => null },
  remote: { session: null },
  slots: { register: rec, inject(name, fn) { try { fn({ register: rec }); } catch { /* ignore */ } return noop; } },
};
exports.apply(ctx);

// 渲染用 props：既能跑过首屏，又不触发真实网络。
const rpcCall = async () => null;
const readBadge = async () => null;
const readPool = async () => null;
const propsSets = [
  { rpcCall },
  { rpcCall, chrome: 'modal', onClose: noop },
  { rpcCall, chrome: 'pane', onClose: noop },
  { rpcCall, provider: 'aggregate', providerLabel: (x) => x, readBadge, readPool, writePreference: async () => null, setAutoCheckin: async () => null, dismissAutoCheckin: async () => null, claimCredits: async () => null },
  {},
];

const found = new Set();
const rendered = [];
for (const r of registrations) {
  if (typeof r.component !== 'function') continue;
  for (const props of propsSets) {
    try {
      const html = renderToStaticMarkup(React.createElement(r.component, props));
      for (const m of html.matchAll(/class="([^"]*)"/g)) {
        for (const cls of m[1].split(/\s+/)) if (cls.startsWith('dim-jh-')) found.add(cls);
      }
      rendered.push({ slot: r.name, props: Object.keys(props), bytes: html.length });
      break;
    } catch { /* 这个 props 组合不适用，换下一个 */ }
  }
}

const out = [...found].sort();
if (asJson) {
  console.log(JSON.stringify(out));
} else {
  console.log('已渲染组件:', rendered.length, '/', registrations.length);
  console.log('渲染期出现过的 dim-jh-* 类名:', out.length);
  console.log(out.join('\n'));
}
console.log('RESULT: rendered=' + out.length);