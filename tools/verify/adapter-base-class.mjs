// 「目录委托型」适配器的公共基类：四个方法只留一份实现（2026-12-04）。
// 用户问「有没有能化简但写得复杂的代码」⇒ 27 个适配器里有 24 个把
// providerInfo / resolveModel / listModels / prepareCall 各自抄了一遍（合计 71 份）。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CatalogBackedAdapter } from '../../lib/catalog-adapter.js';
import { LlmAdapter } from '@deepseek-ai/dsh-llm';

const DIR = new URL('../../lib/', import.meta.url);
const read = (f) => readFileSync(new URL(f, DIR), 'utf8');

// ---- 1) 基类确实是 LlmAdapter 的子类，且四个方法都在原型上 ----
{
  assert.ok(new CatalogBackedAdapter({}) instanceof CatalogBackedAdapter);
  assert.equal(Object.getPrototypeOf(CatalogBackedAdapter.prototype), LlmAdapter.prototype,
    '必须直接继承 LlmAdapter（宿主按它判适配器）');
  for (const name of ['providerInfo', 'resolveModel', 'listModels', 'prepareCall']) {
    assert.equal(typeof CatalogBackedAdapter.prototype[name], 'function', `基类应有 ${name}`);
  }
}

// ---- 2) 行为：四个方法都确实转发给 this.product / this.catalog / this.stream ----
{
  const catalogCalls = [];
  // ⚠️ `LlmAdapter` 没有构造函数（不吃 options），故字段在实例化后注入 ——
  //    真实适配器也是这样：`this.product` / `this.catalog` 由各自构造函数赋值。
  const adapter = new CatalogBackedAdapter();
  adapter.product = { id: 'demo', displayName: '示例渠道' };
  adapter.catalog = {
    resolveModel: async (p, m, s) => { catalogCalls.push(['resolveModel', p, m, s]); return { id: m, ctx: 128 } },
    listModels: async (p) => { catalogCalls.push(['listModels', p]); return [{ id: 'x' }] },
  };
  assert.deepEqual(adapter.providerInfo(''), { id: 'demo', name: '示例渠道' }, '空串回落到本产品 id');
  assert.deepEqual(adapter.providerInfo('other'), { id: 'other', name: '示例渠道' }, '显式 id 原样返回');

  const signal = new AbortController().signal;
  const resolved = await adapter.resolveModel('demo', 'm1', signal);
  assert.deepEqual(resolved, { id: 'm1', ctx: 128 });
  assert.deepEqual(catalogCalls[0], ['resolveModel', 'demo', 'm1', signal], 'signal 必须原样透传');

  await adapter.listModels('demo');
  assert.deepEqual(catalogCalls[1], ['listModels', 'demo']);

  // prepareCall 必须把 stream 包成 (options) => this.stream(options)
  let streamed = null;
  adapter.stream = (options) => { streamed = options; return 'STREAM'; };
  const prepared = await adapter.prepareCall('demo', 'm2', signal);
  assert.deepEqual(prepared.model, { id: 'm2', ctx: 128 });
  assert.equal(prepared.stream({ a: 1 }), 'STREAM', 'stream 必须转发给 this.stream');
  assert.deepEqual(streamed, { a: 1 });
}

// ---- 3) 守卫：这四份实现不许再回到各适配器里 ----
//
// ⚠️ 用**花括号配对 + 去空白比对**，不用正则拍行：`codely` 的
//    `listModels` 调的是 `this.catalog.listModels(CODERLY.id)`（常量，不是入参）、
//    `llm` 的 `prepareCall` 带着自己的注释与语义 —— 它们**不是**重复，
//    拍行正则会把它们误判成重复。
{
  const files = readdirSync(DIR).filter((f) => /-adapter\.js$/.test(f) && f !== 'catalog-adapter.js');
  const norm = (x) => x.replace(/\s+/g, ' ').trim();
  const CANON = {
    providerInfo: [
      'providerInfo(provider) { const id = typeof provider === \'string\' && provider.length > 0 ? provider : this.product.id; return { id, name: this.product.displayName }; }',
      'providerInfo(provider) { return { id: typeof provider === \'string\' && provider.length > 0 ? provider : this.product.id, name: this.product.displayName }; }',
    ],
    resolveModel: [
      'async resolveModel(provider, model, signal) { return this.catalog.resolveModel(provider, model, signal); }',
      'async resolveModel(provider, model, signal) { return await this.catalog.resolveModel(provider, model, signal); }',
    ],
    listModels: [
      'async listModels(_provider) { return this.catalog.listModels(_provider); }',
      'async listModels(provider) { return this.catalog.listModels(provider); }',
      'async listModels(_provider) { return await this.catalog.listModels(_provider); }',
      'async listModels(provider) { return await this.catalog.listModels(provider); }',
    ],
    prepareCall: [
      'async prepareCall(provider, model, signal) { return { model: await this.resolveModel(provider, model, signal), stream: (options) => this.stream(options), }; }',
      'async prepareCall(provider, model, signal) { return { model: await this.resolveModel(provider, model, signal), stream: (callOptions) => this.stream(callOptions), }; }',
    ],
  };
  const dup = [];
  for (const f of files) {
    const src = read(f);
    for (const name of Object.keys(CANON)) {
      const re = new RegExp(`^[ \\t]+(?:async[ \\t]+)?${name}[ \\t]*\\(([^)]*)\\)[ \\t]*\\{`, 'gm');
      let m;
      while ((m = re.exec(src))) {
        const st = m.index;
        let i = src.indexOf('{', st), depth = 0, en = null;
        while (i < src.length) {
          const c = src[i];
          if (c === '{') depth += 1;
          else if (c === '}') { depth -= 1; if (depth === 0) { en = i + 1; break } }
          i += 1;
        }
        if (!en) continue;
        if (CANON[name].includes(norm(src.slice(st, en)))) { dup.push(`${f}:${name}`); break }
      }
    }
  }
  assert.deepEqual(dup, [], `这些适配器又把共享实现抄回去了：${dup.join(', ')}`);
}

// ---- 4) 承接方数量对得上（别悄悄只剩几个）----
{
  const files = readdirSync(DIR).filter((f) => /-adapter\.js$/.test(f));
  const inheriting = files.filter((f) => /extends CatalogBackedAdapter\b/.test(read(f)));
  assert.ok(inheriting.length >= 24,
    `应至少有 24 个适配器继承基类（实测 ${inheriting.length}：${inheriting.join(', ')}）`);
}

console.log('✓ adapter-base-class：基类行为 / 四个方法不再内联 / 继承面足够');
