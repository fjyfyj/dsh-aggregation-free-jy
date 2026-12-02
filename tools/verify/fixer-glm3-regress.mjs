// M1/M2/M3/M4/M5/M8 + 低危A/B/C 回归用例（fixer-glm3）。
// 运行：node --experimental-vm-modules tools/verify/fixer-glm3-regress.mjs
//
// VM 只替换外部 peer（@deepseek-ai/dsh-llm），仍执行仓库里的真实目标模块。
// /tmp/verify-root 软链坏了，不依赖它。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// ── VM context ──────────────────────────────────────────────
const context = vm.createContext({
  console, process, Buffer, URL, URLSearchParams,
  TextEncoder, TextDecoder,
  AbortController, Headers, Request, Response, fetch,
  setTimeout, clearTimeout, setInterval, clearInterval,
  queueMicrotask, structuredClone, crypto: globalThis.crypto,
  ReadableStream: globalThis.ReadableStream,
  ReadableStreamDefaultReader: globalThis.ReadableStreamDefaultReader,
});
context.Headers = class Headers extends globalThis.Headers {
  getSetCookie() { const v = this.get('set-cookie'); return v === null ? [] : [v]; }
};

// ── peer stub：解析 referencing 源代码的 named imports ──────
function parseNamedImports(source, specifier) {
  const names = new Set();
  const regex = /import\s*(?:\{([^}]+)\}|(\*\s+as\s+\w+))\s*from\s*['"`]([^'"`]+)['"`]/g;
  let match;
  while ((match = regex.exec(source)) !== null) {
    if (match[3] !== specifier) continue;
    if (match[1]) {
      match[1].split(',').forEach(part => {
        const trimmed = part.trim();
        if (trimmed) {
          const name = trimmed.split(/\s+as\s+/)[0].trim();
          if (name) names.add(name);
        }
      });
    }
  }
  return [...names];
}

const moduleCache = new Map();
async function loadModule(url) {
  const key = String(url);
  if (moduleCache.has(key)) return moduleCache.get(key);
  const source = await readFile(url, 'utf8');
  const mod = new vm.SourceTextModule(source, { context, identifier: key });
  moduleCache.set(key, mod);
  await mod.link(async (specifier, referencing) => {
    if (specifier.startsWith('node:')) {
      const builtin = await import(specifier);
      const names = [...new Set(['default', ...Object.keys(builtin)])];
      const stub = new vm.SyntheticModule(names, function () {
        for (const name of names) this.setExport(name, name === 'default' ? builtin : builtin[name]);
      }, { context, identifier: specifier });
      await stub.link(() => {}); await stub.evaluate(); return stub;
    }
    if (!specifier.startsWith('.')) {
      let namedImports = [];
      try {
        const refPath = referencing.identifier.startsWith('file:')
          ? fileURLToPath(referencing.identifier) : referencing.identifier;
        const refSource = await readFile(refPath, 'utf8');
        namedImports = parseNamedImports(refSource, specifier);
      } catch {}
      const allNames = [...new Set(['default', ...namedImports])];
      // @deepseek-ai/dsh-llm：LlmError 作为真实 Error 子类（instanceof 可用）
      if (specifier === '@deepseek-ai/dsh-llm') {
        const stub = new vm.SyntheticModule(allNames, function () {
          const chain = new Proxy(function () {}, { get: () => chain, apply: () => chain });
          class LlmError extends Error {
            constructor(message, code, options) {
              super(message, options);
              this.code = code;
              this.name = 'LlmError';
            }
          }
          class LlmAdapter {
            constructor() {}
          }
          const map = { default: chain, LlmError, LlmAdapter };
          for (const name of allNames) this.setExport(name, map[name] ?? chain);
        }, { context, identifier: `peer:${specifier}` });
        await stub.link(() => {}); await stub.evaluate(); return stub;
      }
      // 其他 peer：chain proxy
      const stub = new vm.SyntheticModule(allNames, function () {
        const chain = new Proxy(function () {}, { get: () => chain, apply: () => chain });
        for (const name of allNames) this.setExport(name, chain);
      }, { context, identifier: `peer:${specifier}` });
      await stub.link(() => {}); await stub.evaluate(); return stub;
    }
    return loadModule(new URL(specifier, referencing.identifier));
  });
  await mod.evaluate();
  return mod;
}

const base = pathToFileURL('/root/workspace/dsh-providers-jy/');

// ── 加载目标模块 ─────────────────────────────────────────────
const compatNs = (await loadModule(new URL('lib/openai-compat.js', base))).namespace;
const streamNs = (await loadModule(new URL('lib/openai-gateway/stream.js', base))).namespace;
const msgsNs   = (await loadModule(new URL('lib/openai-gateway/messages.js', base))).namespace;
const modelsNs = (await loadModule(new URL('lib/openai-gateway/models.js', base))).namespace;

// ── 辅助：构造 fake SSE response ─────────────────────────────
function fakeSseResponse(sseChunks) {
  const encoder = new TextEncoder();
  const data = sseChunks.map(c => encoder.encode(c));
  let i = 0;
  const reader = {
    read: async () => i < data.length ? { done: false, value: data[i++] } : { done: true, value: undefined },
    cancel: async () => {},
    releaseLock: () => {},
  };
  return {
    status: 200, ok: true,
    body: { getReader: () => reader },
    headers: new Headers(),
  };
}

// ── 收集 generator 所有 yield ─────────────────────────────────
async function collect(gen) {
  const out = [];
  for await (const item of gen) out.push(item);
  return out;
}

const results = [];
async function test(name, fn) {
  try { await fn(); results.push(`✅ ${name}`); }
  catch (e) { results.push(`❌ ${name}: ${e.message.split('\n')[0]}`); }
}

// ════════════════════════════════════════════════════════════
// M1：allocUpstreamWireIndex 稳定映射 — 相同 rawIndex 复用同一 wireIndex
// ════════════════════════════════════════════════════════════
await test('M1 相同 rawIndex=-1 的多分片合并到同一工具块', async () => {
  const sse = [
    'data: {"choices":[{"delta":{"tool_calls":[{"index":-1,"id":"call_1","function":{"name":"get_weather","arguments":""}}]}}]}\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":-1,"function":{"arguments":"{\\"loc"}}]}}]}\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":-1,"function":{"arguments":"\\":\\"NYC\\"}"}}]}}]}\n',
    'data: {"choices":[{"finish_reason":"tool_calls"}]}\n',
    'data: [DONE]\n',
  ];
  const resp = fakeSseResponse(sse);
  const chunks = await collect(compatNs.consumeOpenAiSse(resp, {}, { label: 'test' }));
  // 统计 tool-call 类型的 block-start 数量（应=1，说明多分片合并到同一块）
  const blockStarts = chunks.filter(c => c.type === 'block-start' && c.blockType === 'tool-call');
  assert.equal(blockStarts.length, 1, `应有 1 个 tool-call block-start，实际 ${blockStarts.length}`);
  // block-end 的 arguments 应为完整 JSON
  const blockEnds = chunks.filter(c => c.type === 'block-end' && c.block?.type === 'tool-call');
  assert.equal(blockEnds.length, 1, `应有 1 个 tool-call block-end`);
  const args = blockEnds[0].block.arguments;
  assert.equal(args, '{"loc":"NYC"}', `arguments 应为完整 JSON，实际: ${args}`);
});

// ════════════════════════════════════════════════════════════
// M2：末帧无换行被处理 + 不双重添加（每个帧只出现一次）
// ════════════════════════════════════════════════════════════
await test('M2 最后一帧无换行仍被处理（usage 不丢）', async () => {
  // 最后一帧 data:{...usage...} 后面没有 \n
  const sse = [
    'data: {"choices":[{"delta":{"content":"hi"}}]}\n',
    'data: {"choices":[{}],"usage":{"prompt_tokens":10,"completion_tokens":2}}', // 无换行
  ];
  const resp = fakeSseResponse(sse);
  const chunks = await collect(compatNs.consumeOpenAiSse(resp, {}, { label: 'test' }));
  const usageChunks = chunks.filter(c => c.type === 'usage');
  assert.equal(usageChunks.length, 1, `应有 1 个 usage 帧（末帧 flush），实际 ${usageChunks.length}`);
});

await test('M2 不双重添加 — content 只出现一次', async () => {
  const sse = [
    'data: {"choices":[{"delta":{"content":"hello"}}]}\n',
    'data: [DONE]\n',
  ];
  const resp = fakeSseResponse(sse);
  const chunks = await collect(compatNs.consumeOpenAiSse(resp, {}, { label: 'test' }));
  const textDeltas = chunks.filter(c => c.type === 'text-delta');
  const totalText = textDeltas.map(c => c.text).join('');
  assert.equal(totalText, 'hello', `content 应只出现一次 "hello"，实际: "${totalText}"`);
});

// ════════════════════════════════════════════════════════════
// 低危A：reasoning_content 空串时取 reasoning 字段
// ════════════════════════════════════════════════════════════
await test('低危A reasoning_content="" + reasoning="思考" → 思考不丢', async () => {
  const sse = [
    'data: {"choices":[{"delta":{"reasoning_content":"","reasoning":"思考内容"}}]}\n',
    'data: {"choices":[{"delta":{"content":"答案"}}]}\n',
    'data: [DONE]\n',
  ];
  const resp = fakeSseResponse(sse);
  const chunks = await collect(compatNs.consumeOpenAiSse(resp, {}, { label: 'test' }));
  const reasoningChunks = chunks.filter(c => c.type === 'reasoning-delta');
  const reasoningText = reasoningChunks.map(c => c.text || c.reasoning || '').join('');
  assert.ok(reasoningText.includes('思考内容'),
    `reasoning 应包含 "思考内容"，实际 reasoning chunks: ${JSON.stringify(reasoningChunks.map(c => ({ type: c.type, text: c.text })) )}`);
});

// ════════════════════════════════════════════════════════════
// 低危B：data.error 字符串形态兼容
// ════════════════════════════════════════════════════════════
await test('低危B data.error="真实原因"（字符串）→ 错误消息含真实原因', async () => {
  const sse = [
    'data: {"error":"真实原因"}\n',
  ];
  const resp = fakeSseResponse(sse);
  let caught = null;
  try {
    await collect(compatNs.consumeOpenAiSse(resp, {}, { label: 'test-label' }));
  } catch (e) {
    caught = e;
  }
  assert.ok(caught, '应抛出错误');
  assert.ok(caught.message.includes('真实原因'),
    `错误消息应含 "真实原因"，实际: ${caught.message}`);
  assert.ok(!caught.message.includes('unknown error'),
    `不应退化成 "unknown error"，实际: ${caught.message}`);
});

// ════════════════════════════════════════════════════════════
// M4：block-end 权威参数覆盖 deltas + 空串兜底 '{}'
// ════════════════════════════════════════════════════════════
await test('M4 block-end 权威参数覆盖 deltas 累加值', async () => {
  async function* mockChunks() {
    yield { type: 'block-start', block: { type: 'tool-call', index: 0, name: 'get_weather' } };
    yield { type: 'tool-call-delta', index: 0, id: 'call_1', name: 'get_weather', argumentsDelta: 'partial' };
    yield { type: 'block-end', block: { type: 'tool-call', arguments: '{"loc":"NYC"}' }, index: 0 };
    yield { type: 'finish', reason: { kind: 'tool-calls' } };
  }
  const result = await streamNs.collectOpenAiCompletion(mockChunks(), 'req-1', 'test-model');
  const toolCalls = result.choices?.[0]?.message?.tool_calls;
  assert.ok(toolCalls, '应有 tool_calls');
  assert.equal(toolCalls.length, 1, '应有 1 个 tool_call');
  assert.equal(toolCalls[0].function.arguments, '{"loc":"NYC"}',
    `arguments 应为权威值 '{"loc":"NYC"}'，实际: ${toolCalls[0].function.arguments}`);
});

await test('M4 空参数工具 arguments 兜底 "{}"', async () => {
  async function* mockChunks() {
    yield { type: 'block-start', block: { type: 'tool-call', index: 0, name: 'noop' } };
    yield { type: 'tool-call-delta', index: 0, id: 'call_2', name: 'noop', argumentsDelta: '' };
    yield { type: 'block-end', block: { type: 'tool-call', arguments: '' }, index: 0 };
    yield { type: 'finish', reason: { kind: 'tool-calls' } };
  }
  const result = await streamNs.collectOpenAiCompletion(mockChunks(), 'req-2', 'test-model');
  const toolCalls = result.choices?.[0]?.message?.tool_calls;
  assert.ok(toolCalls, '应有 tool_calls');
  assert.equal(toolCalls[0].function.arguments, '{}',
    `空串应兜底成 '{}'，实际: "${toolCalls[0].function.arguments}"`);
});

// ════════════════════════════════════════════════════════════
// 低危C：toOpenAiSse 流式 catch 补 normalize + withSuggestion
// ════════════════════════════════════════════════════════════
await test('低危C 流式 catch 模型不存在→翻 404 + status 字段', async () => {
  async function* throwingChunks() {
    yield { type: 'block-start', block: { type: 'text' } };
    throw new Error('model not found: unknown-model');
  }
  const sseLines = await collect(streamNs.toOpenAiSse(throwingChunks(), 'req-c', 'unknown-model'));
  // 找包含 error 的 SSE 行
  const errorLine = sseLines.find(l => typeof l === 'string' && l.includes('"error"'));
  assert.ok(errorLine, '应有 error SSE 行');
  const parsed = JSON.parse(errorLine.replace(/^data:\s*/, '').trim());
  assert.ok(parsed.error, 'error 行应有 error 字段');
  assert.equal(parsed.error.status, 404,
    `模型不存在应翻 404，实际 status: ${parsed.error.status}`);
  assert.equal(parsed.error.code, 'model_not_found',
    `code 应为 model_not_found，实际: ${parsed.error.code}`);
});

await test('低危C 流式 catch 非模型错误→保持 502（不误翻 404）', async () => {
  async function* throwingChunks() {
    throw new Error('upstream timeout');
  }
  const sseLines = await collect(streamNs.toOpenAiSse(throwingChunks(), 'req-c2', 'test-model'));
  const errorLine = sseLines.find(l => typeof l === 'string' && l.includes('"error"'));
  assert.ok(errorLine, '应有 error SSE 行');
  const parsed = JSON.parse(errorLine.replace(/^data:\s*/, '').trim());
  assert.notEqual(parsed.error.status, 404,
    `非模型错误不应翻 404，实际 status: ${parsed.error.status}`);
});

// ════════════════════════════════════════════════════════════
// M3：developer 分支套 rewriteTencentContentFingerprints
// ════════════════════════════════════════════════════════════
await test('M3 developer 角色经腾讯指纹改写（buddy provider）', async () => {
  const fingerprint = 'You are an AI agent powered by DeepSeek Harness';
  const body = {
    model: 'buddy/test-model',
    messages: [{ role: 'developer', content: fingerprint }],
  };
  const result = await msgsNs.toGenerateOptions(body, undefined, undefined, undefined, {});
  assert.ok(result.messages && result.messages.length > 0, '应有转换后的消息');
  const msg = result.messages[0];
  // developer 被映射成 system 角色（既有行为）
  assert.equal(msg.role, 'system', 'developer 应映射成 system');
  // text 应被改写（不再是原指纹文本）
  const text = msg.content?.[0]?.text ?? '';
  assert.notEqual(text, fingerprint,
    `developer 文本应经 rewriteTencentContentFingerprints 改写，实际仍为原文本`);
  assert.ok(text.length > 0, `改写后文本不应为空，实际: "${text}"`);
});

await test('M3 developer 与 system 同一文本得到相同改写', async () => {
  const fingerprint = 'You are an AI agent powered by DeepSeek Harness';
  // system 和 developer 用同一文本
  const bodySys = {
    model: 'buddy/test-model',
    messages: [{ role: 'system', content: fingerprint }],
  };
  const bodyDev = {
    model: 'buddy/test-model',
    messages: [{ role: 'developer', content: fingerprint }],
  };
  const rSys = await msgsNs.toGenerateOptions(bodySys, undefined, undefined, undefined, {});
  const rDev = await msgsNs.toGenerateOptions(bodyDev, undefined, undefined, undefined, {});
  const tSys = rSys.messages[0]?.content?.[0]?.text ?? '';
  const tDev = rDev.messages[0]?.content?.[0]?.text ?? '';
  assert.equal(tDev, tSys,
    `developer 与 system 同一文本应得到相同改写结果\nsystem: "${tSys}"\ndeveloper: "${tDev}"`);
});

// ════════════════════════════════════════════════════════════
// M8：slot.providers/onError 每次调用显式重置
// ════════════════════════════════════════════════════════════
await test('M8 不传 providers 时 slot 被重置（fallback 到 listProviders）', async () => {
  // mock llm：listProviders 返回 [{id:'real'}]，listModels('real') 返回模型
  const seenProviders = [];
  const llm = {
    listProviders: () => [{ id: 'real-provider' }],
    listModels: async (provider) => {
      seenProviders.push(provider);
      if (provider === 'real-provider') return [{ id: 'real-model', name: 'Real Model' }];
      return [];
    },
  };
  // 第一次传 providers=[{id:'bad'}]，force=true 触发重新采集
  await modelsNs.collectGatewayCatalogSnapshot(llm, {
    providers: [{ id: 'bad-provider' }],
    force: true,
    onError: () => {},
  });
  // 第二次不传 providers，force=true
  const snap2 = await modelsNs.collectGatewayCatalogSnapshot(llm, { force: true });
  // 修复后：slot.providers=undefined → loadGatewayCatalog 用 llm.listProviders() → 'real-provider'
  // 修复前：slot.providers 残留 [{id:'bad-provider'}] → 用 'bad-provider'
  const allProviders = seenProviders.filter(p => p !== 'listProviders');
  assert.ok(allProviders.includes('real-provider'),
    `第二次应 fallback 到 listProviders() 拿到 'real-provider'，实际 seen: ${JSON.stringify(allProviders)}`);
});

await test('M8 不传 onError 时 slot.onError 被重置为 undefined', async () => {
  let onErrorCalls = 0;
  const llm = {
    listProviders: () => [{ id: 'p1' }],
    listModels: async () => { throw new Error('boom'); },
  };
  // 第一次传 onError
  await modelsNs.collectGatewayCatalogSnapshot(llm, {
    force: true,
    onError: () => { onErrorCalls++; },
  });
  const callsAfter1 = onErrorCalls;
  // 第二次不传 onError
  await modelsNs.collectGatewayCatalogSnapshot(llm, { force: true });
  // 修复后：slot.onError=undefined → 不会调第一次的回调
  assert.equal(onErrorCalls, callsAfter1,
    `第二次不传 onError 时不应调旧回调，调用数 ${callsAfter1} → ${onErrorCalls}`);
});

// ════════════════════════════════════════════════════════════
// M5：xlh 额度正文 sniff — 命中 looksLikeQuotaNotice 抛 QUOTA_EXCEEDED
// ════════════════════════════════════════════════════════════
await test('M5 额度提示正文→looksLikeQuotaNotice 检测（sniff 用严格判据）', async () => {
  const quotaNs = (await loadModule(new URL('lib/quota-notice.js', base))).namespace;
  // 用 QUOTA_NOTICE_PHRASES 里的真实短语（正文严格判据，防误杀）
  const adText = '您的免费额度已经用完，请签到领额度或购买月卡';
  assert.ok(quotaNs.looksLikeQuotaNotice(adText),
    `looksLikeQuotaNotice 应检测到额度广告文案（含 QUOTA_NOTICE_PHRASES 短语）`);
  // mentionsQuotaExhausted 是错误消息宽松判据（catch 兜底用），用对应的 hint 文案
  const errMsg = '每日额度已用完，请明天再来';
  assert.ok(quotaNs.mentionsQuotaExhausted(errMsg),
    `mentionsQuotaExhausted 应检测到错误消息中的额度 hint`);
});

await test('M5 正常回答文案不触发 quota 检测', async () => {
  const quotaNs = (await loadModule(new URL('lib/quota-notice.js', base))).namespace;
  const normalText = '这是一段正常的模型回答，讲述了一个关于天气的故事。';
  assert.ok(!quotaNs.looksLikeQuotaNotice(normalText),
    `正常回答不应触发 quota 检测`);
});

await test('M5 xlh sniff 缓冲放行正常短回答（不吞帧）', async () => {
  // 模拟 consumeOpenAiSse 产出正常回答 → sniff 放行所有帧
  const sse = [
    'data: {"choices":[{"delta":{"content":"你好"}}]}\n',
    'data: {"choices":[{"finish_reason":"stop"}]}\n',
    'data: [DONE]\n',
  ];
  const resp = fakeSseResponse(sse);
  const chunks = await collect(compatNs.consumeOpenAiSse(resp, {}, { label: 'xlh' }));
  // 正常回答应产出 block-start + text-delta + block-end + finish
  const textDeltas = chunks.filter(c => c.type === 'text-delta');
  const totalText = textDeltas.map(c => c.text).join('');
  assert.equal(totalText, '你好', `正常回答应完整放行，实际: "${totalText}"`);
});

// ── 汇总 ─────────────────────────────────────────────────────
console.log('\n═══ fixer-glm3 测试结果 ═══');
for (const r of results) console.log(r);
const failed = results.filter(r => r.startsWith('❌'));
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
if (failed.length > 0) process.exitCode = 1;
