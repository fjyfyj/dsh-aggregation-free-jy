import assert from 'node:assert/strict';
import { buildAgentV3Body, buildAgentV3Headers, buildAgentV3ToolSpecs, translateAgentV3Response } from '../../lib/trae-agent-v3.js';
import { recallTask, recallTaskByToolCalls, rememberTask } from '../../lib/trae-agent-v3-queue.js';

const identity = { userId: 'uid-test', deviceId: '123456789012345', machineId: 'a'.repeat(64), accessToken: 'token-test' };
const headers = buildAgentV3Headers(identity);
assert.match(headers['X-Helios'], /agent/);
assert.match(headers['X-Medusa'], /^m[0-9a-f]+$/);
assert.equal(headers['X-Device-Id'], identity.deviceId);
assert.equal(headers['X-Machine-Id'], identity.machineId);

const specs = buildAgentV3ToolSpecs([{ type: 'function', function: { name: 'read', description: 'read file', parameters: { type: 'object', properties: {} } } }]);
assert.equal(specs.available.length, 16);
assert.equal(specs.available[0], 'client_read');
assert.equal(specs.names.client.length, 16);
assert.equal(specs.servers[0].tools.length, 16);
assert.ok(specs.known.includes('read'));

const body = buildAgentV3Body([{ role: 'user', content: '只回答：收到' }], 'kimi-k3.2-flash', {
  identity, conversationId: 'a'.repeat(24), toolSpecs: specs,
});
assert.equal(body.function, 'solo_agent');
assert.equal(body.agent_version, 'v3');
assert.equal(body.model_name, 'kimi-k3.2-flash');
assert.equal(body.available_tool_list.length, 16);
assert.equal(body.mcp_tool_name.client.length, 16);
assert.match(body.conversation_id, /^[a-f0-9]{24}$/);

const sse = [
  'event:task_created', 'data:{"task_id":"t1","agent_run_id":"r1"}', '',
  'event:thought', 'data:{"thought":"想想"}', '',
  'event:output', 'data:{"response":"收到"}', '',
  'event:turn_completion', 'data:{"status":"completed"}', '',
].join('\n');
const response = new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
let task;
const translated = await translateAgentV3Response(response, { conversationId: 'a'.repeat(24), onComplete: value => { task = value; } }).text();
assert.match(translated, /event: output/);
assert.match(translated, /"response":"收到"/);
assert.match(translated, /event: done/);
assert.equal(task, undefined);
console.log('trae-agent-v3 ✓ 准入头 / 16 占位工具 / body 形状 / SSE 翻译');

// Agent v3 的 session_id 必须是每次任务新值；复用 DSH session_id 会触发 4000105。
{
  const first = buildAgentV3Body([{ role: 'user', content: '你好' }], 'kimi-k3.2-flash', {
    identity, conversationId: 'a'.repeat(24), toolSpecs: specs,
  });
  const second = buildAgentV3Body([{ role: 'user', content: '你好' }], 'kimi-k3.2-flash', {
    identity, conversationId: 'a'.repeat(24), toolSpecs: specs,
  });
  assert.notEqual(first.session_id, second.session_id, '每次 create_agent_task 必须生成新的 session_id');
  assert.match(first.session_id, /^[0-9a-f]{24}$/);
}

// 工具任务只能提交一次：按 session 键与按 tool_call_id 找回都必须消费掉缓存。
{
  rememberTask('acc:conv', { taskId: 't1', conversationId: 'conv', pendingToolCallIds: ['call_1'], toolNames: { call_1: 'echo_value' } });
  assert.equal(recallTask('acc:conv')?.taskId, 't1');
  assert.equal(recallTask('acc:conv'), undefined, '按 session 找回后必须消费缓存');
  rememberTask('acc:other', { taskId: 't2', conversationId: 'other', pendingToolCallIds: ['call_2'], toolNames: { call_2: 'echo_value' } });
  assert.equal(recallTaskByToolCalls('acc', ['call_2'])?.taskId, 't2');
  assert.equal(recallTaskByToolCalls('acc', ['call_2']), undefined, '按 tool_call_id 找回后必须消费缓存');
  console.log('trae-agent-v3 ✓ 任务缓存单次消费');
}
