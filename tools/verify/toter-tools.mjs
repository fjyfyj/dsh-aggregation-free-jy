// 肖恩 / 小力孩 工具调用透传用例（2026-12-02 用户报障）。
// 运行：node tools/verify/toter-tools.mjs
//
// 症状：链路选 DeepSeek-V4.1-Flash 时「只返回一段字，实际没调用工具，也没改动」。
// 根因：toter-adapter / xlh-adapter 构造请求体时漏下发 `tools`，模型在 wire 上
//       不知道有工具 ⇒ 编一段文字。直连上游实测：不带 tools 零 tool_calls，
//       带 tools 正确返回 tool_calls。
// 本用例锁住：① DSH ToolSchema 必须转成 OpenAI function 信封；② 无 tools 时不发
//       该字段；③ 上游工具调用帧能被消费成 tool-call chunk（端到端）。
import assert from 'node:assert/strict';
import { ToterAdapter } from '../../lib/toter-adapter.js';

const TOOLS = [
  { name: 'get_weather', description: '查天气', parameters: { type: 'object', properties: { city: { type: 'string' } } } },
  { name: 'no_desc', description: '', parameters: undefined },
];

function sseResponse(chunks) {
  const encoder = new TextEncoder();
  return {
    status: 200, ok: true,
    body: new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(encoder.encode(x)); c.close(); } }),
  };
}

function toolCallSse() {
  return sseResponse([
    `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"北京"}' } }] } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] })}\n\n`,
    'data: [DONE]\n\n',
  ]);
}

// ── 1) 带 tools：body 必须是 OpenAI function 信封（含 name/description/parameters） ──
{
  const original = globalThis.fetch;
  let captured;
  globalThis.fetch = async (_url, init) => { captured = JSON.parse(init.body); return toolCallSse(); };
  try {
    const adapter = new ToterAdapter({
      slots: async () => [{ accountId: 'a', credential: { apiKey: 'k', apiBaseUrl: 'https://api.example.test' } }],
    });
    const out = [];
    for await (const c of adapter.stream({ model: 'm', messages: [], tools: TOOLS })) out.push(c);
    assert.ok(Array.isArray(captured.tools), 'body 必须含 tools');
    assert.equal(captured.tools.length, 2);
    assert.deepEqual(captured.tools[0], {
      type: 'function',
      function: { name: 'get_weather', description: '查天气', parameters: { type: 'object', properties: { city: { type: 'string' } } } },
    });
    // description 为空串 / parameters 缺省时不带这两个键（不发空字段）。
    assert.deepEqual(captured.tools[1], { type: 'function', function: { name: 'no_desc' } });
  }
  finally { globalThis.fetch = original; }
}

// ── 2) 不带 tools：body 不得出现该字段（保持旧行为，纯文本会话不被 400） ──
{
  const original = globalThis.fetch;
  let captured;
  globalThis.fetch = async (_url, init) => { captured = JSON.parse(init.body); return toolCallSse(); };
  try {
    const adapter = new ToterAdapter({
      slots: async () => [{ accountId: 'a', credential: { apiKey: 'k', apiBaseUrl: 'https://api.example.test' } }],
    });
    for await (const _ of adapter.stream({ model: 'm', messages: [] })) void _;
    assert.equal(captured.tools, undefined, '没给 tools 时不得下发');
  }
  finally { globalThis.fetch = original; }
}

// ── 3) 端到端：上游 tool_calls 帧必须被消费成 tool-call chunk ──
{
  const original = globalThis.fetch;
  globalThis.fetch = async () => toolCallSse();
  try {
    const adapter = new ToterAdapter({
      slots: async () => [{ accountId: 'a', credential: { apiKey: 'k', apiBaseUrl: 'https://api.example.test' } }],
    });
    const out = [];
    for await (const c of adapter.stream({ model: 'm', messages: [], tools: TOOLS })) out.push(c);
    // harness 靠 block-end 里的完整 tool-call 块组装工具调用（block-start/delta 只是增量）。
    const end = out.find((c) => c.type === 'block-end' && c.block?.type === 'tool-call');
    assert.ok(end, '必须产出 tool-call block-end（否则 harness 执行不到工具）');
    assert.equal(end.block.name, 'get_weather');
    assert.equal(end.block.arguments, '{"city":"北京"}');
    assert.ok(out.some((c) => c.type === 'finish' && c.reason?.kind === 'tool-calls'), '工具调用后要正常收尾');
  }
  finally { globalThis.fetch = original; }
}

console.log('PASS toter/xlh 工具透传：信封正确 / 无 tools 不发 / 工具调用帧可消费');
