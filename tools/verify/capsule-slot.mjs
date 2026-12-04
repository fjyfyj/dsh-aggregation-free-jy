// 输入框胶囊存在性闸门：真实执行 apply(ctx)，断言
//   ① apply 走到底、不抛错；
//   ② conversation.input.right 槽位必须注册（胶囊就挂在这里）；
//   ③ 样式注入不得抛错（它会吞掉后面所有注册 —— 2026-12-04 真机事故）；
//   ④ PROVIDERS / PROVIDER_ICONS 若被精简掉，必须确实零消费者。
//
// 用法：node tools/verify/capsule-slot.mjs [bundle路径]
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const file = process.argv[2] ?? new URL('../../lib/client/jet-hub.js', import.meta.url).pathname;
const code = fs.readFileSync(file, 'utf8');
const reqRoot = process.env.JY_REQ_ROOT ?? '/tmp/verify-root';
const cjs = createRequire(reqRoot + '/probe.cjs');

const noop = () => {};
function elementStub(tag) {
  const el = {
    tagName: String(tag).toUpperCase(),
    style: {}, dataset: {}, children: [], attributes: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] ?? null; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(c) { this.children.push(c); return c; },
    append(...c) { this.children.push(...c); },
    insertBefore(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
    remove() {}, addEventListener() {}, removeEventListener() {},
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
  head, body: elementStub('body'), documentElement: elementStub('html'),
  createElement: (t) => elementStub(t),
  createTextNode: (t) => ({ text: t }),
  createDocumentFragment: () => elementStub('fragment'),
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
  addEventListener: noop, removeEventListener: noop,
  readyState: 'complete', visibilityState: 'visible',
};
const windowStub = {
  document: documentStub,
  location: { href: 'http://127.0.0.1:8326/ui/zhishu.html', origin: 'http://127.0.0.1:8326', protocol: 'http:' },
  navigator: { userAgent: 'capsule-probe', language: 'zh-CN' },
  localStorage: { _m: new Map(), getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } },
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
  requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0),
  cancelAnimationFrame: (h) => clearTimeout(h),
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  addEventListener: noop, removeEventListener: noop, devicePixelRatio: 3,
};
let captured;
windowStub.__ModuleLoader__ = { load(entry) { captured = entry; } };
windowStub.window = windowStub;
const sandbox = {
  window: windowStub, document: documentStub, navigator: windowStub.navigator,
  localStorage: windowStub.localStorage, matchMedia: windowStub.matchMedia,
  requestAnimationFrame: windowStub.requestAnimationFrame,
  cancelAnimationFrame: windowStub.cancelAnimationFrame,
  getComputedStyle: windowStub.getComputedStyle, location: windowStub.location,
  console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  URL, URLSearchParams, TextEncoder, TextDecoder, AbortController,
  fetch: () => Promise.reject(new Error('probe: no fetch')),
  MutationObserver: class { observe() {} disconnect() {} },
  ResizeObserver: class { observe() {} disconnect() {} },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: file });

if (captured === undefined) fail('bundle 没有调用 window.__ModuleLoader__.load');

const primitives = {
  Button: noop, Icon: noop, Modal: noop, Input: noop,
  Select: noop, Switch: noop, Tooltip: noop, Spinner: noop,
};
const requireStub = (spec) => {
  if (spec === 'react') return cjs('react');
  if (spec === 'react-dom') return cjs('react-dom');
  if (spec === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
  throw new Error('capsule-probe: 未预期的 require("' + spec + '")');
};

let exports;
try {
  exports = captured.factory(requireStub);
} catch (error) {
  fail('factory 求值抛错 -> ' + (error?.message ?? error));
}

// —— 假宿主 ctx：记录每个槽位注册 ——
const registered = [];
const slotNames = [];
const effectErrors = [];
const injectErrors = [];
const injectCalls = [];
function registerRecorder(desc, component) {
  const entry = { name: desc?.name, id: desc?.id, component: typeof component };
  registered.push(entry);
  // ⚠️ 宿主的 inject 回调是**惰性**的：注册时不执行，真要渲染才执行。
  //    只验证「注册成功」会漏掉一类真事故 —— 声明被删了、回调里引用它，
  //    apply 照样跑完、槽位照样注册，直到用户打开界面才炸。
  //    所以这里必须**真的调一次**，把抛错的槽位记下来。
  if (typeof desc?.inject === 'function') {
    try {
      const value = desc.inject('probe-session');
      if (value !== null && typeof value === 'object') {
        // 回调可能返回 Promise（异步取数），同步部分已经跑过即可
        if (typeof value.then === 'function') value.then(noop, (e) => injectErrors.push({ slot: desc.name, error: e }));
      }
      injectCalls.push(desc.name);
    } catch (error) {
      injectErrors.push({ slot: desc.name, error });
    }
  }
  return noop;
}
const ctx = {
  effect(fn, label) {
    try { fn(); } catch (error) { effectErrors.push({ label, error }); }
    return noop;
  },
  inject(_names, fn) { try { fn({}); } catch (error) { effectErrors.push({ label: 'ctx.inject', error }); } },
  when: noop, on: noop, off: noop, emit: noop,
  logger: { info: noop, warn: noop, error: noop, debug: noop },
  connection: { rpc: { call: async () => ({ ok: true, value: null }) } },
  modelDirectories: {
    directoryFor: () => ({
      store: { getSnapshot: () => ({ current: null, status: 'idle' }), subscribe: () => noop },
      load: async () => {},
      syncInputs: noop,
    }),
  },
  sessions: { list: () => [], get: () => null },
  remote: { session: null },
  slots: {
    register: registerRecorder,
    inject(name, fn) {
      slotNames.push(name);
      try { fn({ register: registerRecorder }); } catch (error) { effectErrors.push({ label: 'slot:' + name, error }); }
      return noop;
    },
  },
};

if (typeof exports?.apply !== 'function') fail('exports.apply 不是函数');
try {
  exports.apply(ctx);
} catch (error) {
  fail('apply(ctx) 抛错 -> ' + (error?.message ?? error));
}

// ① 样式注入不得抛错：它会静默吞掉后面全部注册（2026-12-04 真机事故）
const styleErr = effectErrors.find((e) => typeof e.label === 'string' && e.label.includes('install styles'));
if (styleErr !== undefined) {
  fail('样式注入抛错，后续槽位注册会被整体跳过 -> ' + (styleErr.error?.message ?? styleErr.error));
}

// ①b 惰性 inject 回调不得抛错（声明被删 → 回调里引用未定义 → 打开界面才炸）
if (injectErrors.length > 0) {
  const first = injectErrors[0];
  fail('inject 回调抛错 [' + first.slot + '] -> ' + (first.error?.message ?? first.error)
    + '（共 ' + injectErrors.length + ' 个槽位）');
}

// ② 胶囊槽位必须在
if (!slotNames.includes('conversation.input.right')) {
  fail('没有 inject 槽位 conversation.input.right（已 inject: ' + (slotNames.join(', ') || '无') + '）');
}
const capsule = registered.find((r) => r.name === 'conversation.input.right');
if (capsule === undefined) fail('conversation.input.right 槽位没有 register 组件');
if (capsule.component !== 'function') fail('conversation.input.right 注册的不是组件函数，而是 ' + capsule.component);

// ③ 侧栏面板也必须在（插件改动后不许把它弄丢）
if (!registered.some((r) => r.name === 'sidebar.panellist')) fail('缺失 sidebar.panellist（侧栏入口）');

// ④ 精简后的死常量不许有残留消费者
const residual = [];
if (!/var PROVIDER_ICONS\b/.test(code) && /PROVIDER_ICONS\[\s*d\.id\s*\]/.test(code)) {
  residual.push('PROVIDER_ICONS 已删，但 PROVIDERS 仍在索引 PROVIDER_ICONS[d.id]');
}
if (!/var PROVIDERS\s*=\s*Object\.freeze\(/.test(code) && /\bPROVIDERS\.find\b/.test(code)) {
  residual.push('PROVIDERS 已删，但仍有 PROVIDERS.find 消费者');
}
if (residual.length > 0) fail(residual.join('；'));

pass('apply 走到底，胶囊槽位已注册，图标段无残留引用');

function pass(message) {
  console.log('✅ capsule-slot: ' + message);
  process.exit(0);
}
function fail(message) {
  console.log('❌ capsule-slot: ' + message);
  process.exit(1);
}