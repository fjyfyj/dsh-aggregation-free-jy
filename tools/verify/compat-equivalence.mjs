import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  contentToText,
  userContentParts,
  collectImages,
  isTransportError,
} from '../../lib/openai-compat.js';

// 既有适配器（buddy / lobsterai / trae）原先各自内联了这份 OpenAI 兼容层工具集。
// 2026-12-04 把它们并到 `openai-compat.js` 的共享实现上。
//
// ⚠️ `openai-compat.js` 的文件头原先写着「既有适配器刻意不改用它，若将来要统一，
//    应作为独立任务并配以**逐条对拍测试**」—— 这个文件就是那份对拍测试：
//    下面把**改前的四份实现原样抄下来**（`old_*`），逐条输入比对输出。
//
// 唯一**刻意不同**的一处：共享版 `userContentParts` 多了 `image_url` 原样透传分支
// （2026-10-22 修的真实缺陷）。三家适配器原来的副本没有它 ⇒ 收到已经拼好的
// `image_url` 块会静默丢弃。这一条单独断言，不算「等价」。

function old_contentToText(content) {
    if (typeof content === 'string')
        return content;
    if (!Array.isArray(content))
        return '';
    return content
        .filter((block) => typeof block === 'object' && block !== null && block.type === 'text')
        .map((block) => String(block.text))
        .join('');
}

function old_collectImages(content, refs) {
    for (const raw of content) {
        if (typeof raw !== 'object' || raw === null)
            continue;
        const block = raw;
        if (block.type === 'image' && typeof block.attachment?.attachmentId === 'string') {
            refs.set(block.attachment.attachmentId, block.attachment);
            continue;
        }
        if (block.type === 'tool-result' && Array.isArray(block.content))
            collectImages(block.content, refs);
    }
}

function old_isTransportError(error) {
    if (!(error instanceof Error))
        return false;
    const message = error.message.toLowerCase();
    if (message.includes('terminated'))
        return true;
    if (error.name.startsWith('UND_ERR_'))
        return true;
    if (message.includes('fetch failed'))
        return true;
    if (message.includes('econnreset') || message.includes('epipe') || message.includes('socket hang up'))
        return true;
    return false;
}

function old_userContentParts(content, imageUrls) {
    const parts = [];
    let hasImage = false;
    for (const raw of content) {
        if (typeof raw !== 'object' || raw === null)
            continue;
        const block = raw;
        if (block.type === 'text') {
            const text = String(block.text ?? '');
            if (text.length > 0)
                parts.push({ type: 'text', text });
            continue;
        }
        if (block.type === 'image') {
            hasImage = true;
            const url = block.attachment?.attachmentId === undefined
                ? undefined
                : imageUrls.get(String(block.attachment.attachmentId));
            // 解析不到字节时留占位文本，而不是静默吞掉整张图。
            parts.push(url === undefined
                ? { type: 'text', text: '[image unavailable]' }
                : { type: 'image_url', image_url: { url } });
            continue;
        }
        if (block.type === 'tool-result' && Array.isArray(block.content)) {
            // 递归取内层 parts：内层只要出现图片，hasImage 即为真，
            // 从而让整条消息升级为多模态形态。
            const inner = userContentParts(block.content, imageUrls);
            if (inner !== undefined) {
                hasImage = true;
                parts.push(...inner);
            }
            else {
                // 内层无图：保留其文本，避免内容丢失。
                const text = contentToText(block.content);
                if (text.length > 0)
                    parts.push({ type: 'text', text });
            }
        }
    }
    return hasImage && parts.length > 0 ? parts : undefined;
}

// ── 输入样本：覆盖三家适配器真实会遇到的形态 ──
const imageMap = new Map([['att-1', 'data:image/png;base64,AAA']]);

const textOnly = [{ type: 'text', text: '你好' }, { type: 'thinking', text: '...' }];
const withImage = [{ type: 'text', text: '看图' }, { type: 'image', attachment: { attachmentId: 'att-1' } }];
const withMissingImage = [{ type: 'image', attachment: { attachmentId: 'gone' } }];
const nestedWithImage = [{ type: 'tool-result', content: [{ type: 'image', attachment: { attachmentId: 'att-1' } }] }];
const nestedTextOnly = [{ type: 'tool-result', content: [{ type: 'text', text: '工具输出' }] }];
const deepNested = [{ type: 'tool-result', content: [{ type: 'tool-result', content: [{ type: 'image', attachment: { attachmentId: 'att-1' } }] }] }];
const emptyContent = [];
const junk = [null, 42, 'str', { type: 'unknown' }];
const samples = [textOnly, withImage, withMissingImage, nestedWithImage, nestedTextOnly, deepNested, emptyContent, junk];

// ── 1) contentToText：逐条对拍 ──
for (const s of samples) {
  assert.equal(contentToText(s), old_contentToText(s), 'contentToText 必须与旧实现逐字一致');
}
assert.equal(contentToText('直接字符串'), old_contentToText('直接字符串'));
assert.equal(contentToText(undefined), old_contentToText(undefined));

// ── 2) collectImages：逐条对拍 ──
for (const s of samples) {
  const a = new Map();
  const b = new Map();
  collectImages(s, a);
  old_collectImages(s, b);
  assert.deepEqual([...a.keys()], [...b.keys()], 'collectImages 收上来的 attachmentId 必须一致');
  assert.deepEqual([...a.values()], [...b.values()], 'collectImages 存的附件对象必须一致');
}

// ── 3) isTransportError：逐条对拍 ──
const errors = [
  new Error('plain'),
  Object.assign(new Error('x'), { code: 'UND_ERR_SOCKET' }),
  Object.assign(new Error('x'), { code: 'ECONNRESET' }),
  Object.assign(new Error('x'), { cause: { code: 'ECONNREFUSED' } }),
  new Error('fetch failed'),
  new Error('terminated'),
  new Error('socket hang up'),
  Object.assign(new Error('x'), { name: 'AbortError' }),
  null,
  undefined,
  'not an error',
  { message: 'fetch failed' },
];
for (const e of errors) {
  assert.equal(isTransportError(e), old_isTransportError(e),
    'isTransportError 判定必须与旧实现一致：' + String(e && e.message));
}

// ── 4) userContentParts：无 image_url 时逐条对拍 ──
for (const s of samples) {
  assert.deepEqual(userContentParts(s, imageMap), old_userContentParts(s, imageMap),
    'userContentParts 在无 image_url 输入时必须与旧实现一致');
}

// ── 5) 刻意不同：image_url 必须透传（旧实现会静默丢弃）──
{
  const preBuilt = [{ type: 'image_url', image_url: { url: 'data:image/png;base64,BBB' } }, { type: 'text', text: '这是什么' }];
  const now = userContentParts(preBuilt, imageMap);
  const before = old_userContentParts(preBuilt, imageMap);
  assert.equal(before, undefined, '旧实现确实会丢掉 image_url 块（这正是要修的那个缺陷）');
  assert.deepEqual(now, [
    { type: 'image_url', image_url: { url: 'data:image/png;base64,BBB' } },
    { type: 'text', text: '这是什么' },
  ], '新实现必须原样透传 image_url');
}

// ── 6) 三家适配器不得再内联，必须从 openai-compat 导入 ──
{
  const names = ['userContentParts', 'collectImages', 'contentToText', 'isTransportError'];
  for (const f of ['buddy-adapter', 'lobsterai-adapter', 'trae-adapter']) {
    const src = readFileSync(new URL(`../../lib/${f}.js`, import.meta.url), 'utf8');
    for (const n of names) {
      assert.ok(!new RegExp('^function ' + n + '\\(', 'm').test(src), `${f} 不得再内联 ${n}`);
    }
    assert.match(src, /from '\.\/openai-compat\.js'/, `${f} 应从 openai-compat.js 导入`);
    for (const n of names) {
      assert.match(src, new RegExp('\\b' + n + '\\b'), `${f} 应使用 ${n}`);
    }
  }
}



// ── 7) jet-hub-store 的两张三层表：同一份实现，两个导出名 ──
{
  const { sanitizeAggregateRejections, sanitizeAggregateAllowed } = await import('../../lib/jet-hub-store.js');

  // 改前的实现（原样抄下来当参照）
  const old_sanitize = (raw) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
      return {};
    const result = {};
    for (const [canonicalId, byProvider] of Object.entries(raw)) {
      if (typeof byProvider !== 'object' || byProvider === null || Array.isArray(byProvider))
        continue;
      const perProvider = {};
      for (const [provider, byRealId] of Object.entries(byProvider)) {
        if (typeof byRealId !== 'object' || byRealId === null || Array.isArray(byRealId))
          continue;
        const perRealId = {};
        for (const [realId, flag] of Object.entries(byRealId)) {
          if (flag === true) perRealId[realId] = true;
        }
        if (Object.keys(perRealId).length > 0) perProvider[provider] = perRealId;
      }
      if (Object.keys(perProvider).length > 0) result[canonicalId] = perProvider;
    }
    return result;
  };

  const samples = [
    null, undefined, 42, 'x', [], [1, 2], {},
    { 'a/b': { buddy: { m1: true } } },
    { 'a/b': { buddy: { m1: false, m2: 1, m3: 'true', m4: null, m5: true } } },
    { 'a/b': { buddy: {} } },
    { 'a/b': {} },
    { 'a/b': { buddy: { m1: true }, trae: { m2: true } } },
    { 'a/b': [], 'c/d': { x: { y: true } } },
    { a: { p: { r: true } }, b: { p: { r: false } } },
  ];
  for (const s of samples) {
    assert.deepEqual(sanitizeAggregateRejections(s), old_sanitize(s), 'rejections 与旧实现一致: ' + JSON.stringify(s));
    assert.deepEqual(sanitizeAggregateAllowed(s), old_sanitize(s), 'allowed 与旧实现一致: ' + JSON.stringify(s));
    assert.deepEqual(sanitizeAggregateRejections(s), sanitizeAggregateAllowed(s), '两张表口径必须一致');
  }
  assert.deepEqual(sanitizeAggregateRejections(JSON.parse('{"__proto__":{"p":{"r":true}}}')), {},
    '原型链键不应成为条目（Object.entries 天然保证）');

  // 两份实现不得再各写一遍：文件里只应有一个三层清洗循环
  const store = readFileSync(new URL('../../lib/jet-hub-store.js', import.meta.url), 'utf8');
  const loops = (store.match(/for \(const \[canonicalId, byProvider\] of Object\.entries\(raw\)\)/g) ?? []).length;
  assert.equal(loops, 1, `三层清洗循环只应有一份实现（实测 ${loops} 处）`);
  assert.match(store, /export function sanitizeAggregateRejections\(raw\)/, '导出名不得删（调用点按语义引用）');
  assert.match(store, /export function sanitizeAggregateAllowed\(raw\)/, '导出名不得删');
}

// ── 8) llm-adapter 的 isTransportError 改用共享实现 ──
{
  const llm = readFileSync(new URL('../../lib/llm-adapter.js', import.meta.url), 'utf8');
  assert.ok(!/^function isTransportError\(/m.test(llm), 'llm-adapter 不得再内联 isTransportError');
  assert.match(llm, /from '\.\/openai-compat\.js'/, 'llm-adapter 应从 openai-compat 导入');
  assert.match(llm, /\bisTransportError\b/, 'llm-adapter 仍在使用 isTransportError');
}

console.log('compat-equivalence ✓ 四工具 + 两层表 + llm-adapter 全部对拍 / image_url 透传是唯一刻意差异');