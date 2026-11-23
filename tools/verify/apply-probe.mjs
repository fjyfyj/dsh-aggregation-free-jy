// 客户端插件 apply() 探针：用记录型 mock ctx 跑一遍 apply，把「注册了什么」变成可比对的日志。
// 用途：删死代码前后各跑一次，日志必须完全一致。
// 用法：node tools/verify/apply-probe.mjs [bundle] [--dump]
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--')) ?? '/root/workspace/dsh-providers-jy/lib/client/jet-hub.js';
const dump = args.includes('--dump');
const reqRoot = process.env.JY_REQ_ROOT ?? '/tmp/verify-root';
const cjs = createRequire(reqRoot + '/probe.cjs');
const log = [];

const sandbox = (() => {
  const el = (tag) => ({
    tagName: String(tag).toUpperCase(), style: {}, dataset: {}, children: [], attributes: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute(k, v) { this.attributes[k] = v; }, getAttribute(k) { return this.attributes[k] ?? null; }, removeAttribute(k) { delete this.attributes[k]; },
    appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); },
    insertBefore(c) { this.children.push(c); return c; }, removeChild() {}, remove() {},
    addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }),
    focus() {}, blur() {}, click() {}, set textContent(v) { this._t = v; }, get textContent() { return this._t ?? ''; },
    set innerHTML(v) { this._h = v; }, get innerHTML() { return this._h ?? ''; },
  });
  const head = el('head');
  const documentStub = {
    head, body: el('body'), documentElement: el('html'), readyState: 'complete', visibilityState: 'visible',
    createElement: el, createTextNode: (t) => ({ text: t }), createDocumentFragment: () => el('fragment'),
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    addEventListener() {}, removeEventListener() {},
  };
  const win = {
    document: documentStub, location: { href: 'http://127.0.0.1:8326/ui/zhishu.html', origin: 'http://127.0.0.1:8326', protocol: 'http:' },
    navigator: { userAgent: 'node-probe', language: 'zh-CN' },
    localStorage: { _m: new Map(), getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0), cancelAnimationFrame: (h) => clearTimeout(h),
    getComputedStyle: () => ({ getPropertyValue: () => '' }), addEventListener() {}, removeEventListener() {}, devicePixelRatio: 3,
  };
  win.window = win;
  win.__ModuleLoader__ = { load(entry) { win.__entry = entry; } };
  const box = {
    window: win, document: documentStub, navigator: win.navigator, localStorage: win.localStorage,
    matchMedia: win.matchMedia, requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame,
    getComputedStyle: win.getComputedStyle, location: win.location, console,
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    URL, URLSearchParams, TextEncoder, TextDecoder, AbortController,
    fetch: () => Promise.reject(new Error('probe: no fetch')),
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
  };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(fs.readFileSync(file, 'utf8'), box, { filename: file });
  return box;
})();

const primitives = new Proxy({}, { get: () => () => null });
const reqStub = (spec) => {
  if (spec === 'react') return cjs('react');
  if (spec === 'react-dom') return cjs('react-dom');
  if (spec === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
  throw new Error('未预期 require(' + spec + ')');
};
const exports = sandbox.window.__entry.factory(reqStub);

function chain(path) {
  const target = (...a) => { log.push('call:' + path); return chain(path + '()'); };
  return new Proxy(target, {
    get(_t, prop) {
      if (prop === Symbol.toPrimitive) return () => 0;
      if (prop === 'then') return undefined;
      if (typeof prop === 'symbol') return undefined;
      return chain(path + '.' + String(prop));
    },
    apply() { log.push('call:' + path); return chain(path + '()'); },
  });
}

const slots = {
  inject(name, factory) { log.push('slots.inject:' + name); try { factory(); } catch (e) { log.push('slots.inject-throw:' + name + ':' + e.message); } },
  register(entry, component) {
    log.push('slots.register:' + [entry?.name, entry?.id ?? entry?.key ?? ''].filter(Boolean).join(':'));
    if (typeof component === 'function') log.push('slots.register.component:' + component.name);
    return () => {};
  },
};
const connection = {
  fetch(input, init) {
    log.push('fetch:' + (typeof input === 'string' ? input : input?.url ?? '?'));
    return Promise.resolve({ ok: true, status: 200, text: async () => '{"result":null}', json: async () => ({ result: null }), headers: { get: () => null } });
  },
};
const ctx = {
  slots,
  connection,
  effect(fn, label) { log.push('effect:' + label); try { fn(); } catch (e) { log.push('effect-throw:' + label + ':' + e.message); } return () => {}; },
  get(name) { log.push('get:' + name); return chain('svc.' + name); },
  on() { log.push('on'); return () => {}; },
  set() { log.push('set'); },
  provide() { log.push('provide'); },
  ...chain('ctx.extra'),
};
// ctx 上的其它成员走容错代理
const proxyCtx = new Proxy(ctx, {
  get(t, prop) {
    if (prop in t) return t[prop];
    if (typeof prop === 'symbol') return undefined;
    log.push('ctx.get-prop:' + String(prop));
    return chain('ctx.' + String(prop));
  },
});

let error;
try { exports.apply(proxyCtx); } catch (e) { error = e; }
const normalized = log.join('\n');
const hash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
console.log('文件:', file);
console.log('apply 抛出:', error === undefined ? '否' : error.message);
console.log('日志条数:', log.length, '| 指纹:', hash);
const counts = {};
for (const entry of log) {
  const key = entry.split(':')[0];
  counts[key] = (counts[key] ?? 0) + 1;
}
console.log('分类:', JSON.stringify(counts));
if (dump) console.log('--- 日志 ---\n' + normalized);
