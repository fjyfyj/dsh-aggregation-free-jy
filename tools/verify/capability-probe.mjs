// 真测能力的判别与缓存用例。运行：node tools/verify/capability-probe.mjs
import assert from 'node:assert/strict';
import { createCapabilityProbe } from '../../lib/capability-probe.js';

function fakeContext(stream) {
  return {
    get() {
      return { saveImage: async () => ({ attachmentId: 'sha256:test' }) };
    },
    llm: { stream },
  };
}

const failing = (message) => () => {
  throw new Error(message);
};
const one = async (stream, options) => {
  const probe = createCapabilityProbe(fakeContext(stream), null, options);
  const [row] = await probe.probe([{ provider: 'p', model: 'm' }], { force: true });
  return row;
};

// 1) 真机文案：否定词在 reasoning effort 之前（修正前被漏判成「未确认」）。
//    识图那发正常答对，只有思考那发被拒 ⇒ 识图 true、思考 rejected。
const live = 'provider "buddy" model "glm-5.0" does not support reasoning effort "high"';
const liveRow = await one(async function* (options) {
  if (options.messages[0].content[0].type === 'image') {
    yield { type: 'text-delta', index: 0, text: 'red' };
  } else {
    throw new Error(live);
  }
});
assert.equal(liveRow.reasoning.status, 'rejected');
assert.equal(liveRow.image.status, true);

// 1b) 识图那发收到「不支持图片输入」⇒ 识图证伪；与思考那发互不影响。
const imageRejected = await one(async function* (options) {
  if (options.messages[0].content[0].type === 'image') {
    throw new Error('buddy: model "x" does not accept image input.');
  } else {
    yield { type: 'reasoning-delta', index: 0, text: 'thinking' };
  }
});
assert.equal(imageRejected.image.status, false);
assert.equal(imageRejected.reasoning.status, true);

// 2) 其余明确拒绝的写法。
for (const message of [
  'reasoning_effort high is not supported',
  'Unsupported parameter: reasoning_effort',
  '该模型不支持推理强度 high',
  'Invalid reasoning effort',
]) {
  const row = await one(failing(message));
  assert.equal(row.reasoning.status, 'rejected', message);
}

// 3) 网络 / 额度 / 超时 / 下线：必须保持「未确认」，不得误判为拒绝。
for (const message of [
  'fetch failed',
  'ETIMEDOUT',
  '429 Too Many Requests',
  'rate limit exceeded',
  'HTTP 502 Bad Gateway',
  'service info not found',
  'The operation was aborted due to timeout',
]) {
  const row = await one(failing(message));
  assert.equal(row.reasoning.status, null, message);
  assert.equal(row.image.status, null, message);
}

// 4) 确定结论缓存 7 天；31 分钟后仍命中缓存、不重发。
//    每轮探测发两条流（识图 + 思考），故「一轮」= 2 次流调用。
let clock = 1_000_000;
let liveCalls = 0;
const rejectedProbe = createCapabilityProbe(fakeContext(() => {
  liveCalls += 1;
  throw new Error(live);
}), null, { now: () => clock });
await rejectedProbe.probe([{ provider: 'buddy', model: 'glm-5.0' }], { force: true });
assert.equal(liveCalls, 2);
clock += 31 * 60 * 1000;
const cachedAgain = await rejectedProbe.probe([{ provider: 'buddy', model: 'glm-5.0' }]);
assert.equal(cachedAgain[0].cached, true);
assert.equal(liveCalls, 2);

// 5) 「未确认」30 分钟后重试（两条都失败 ⇒ 两个 null）。
clock = 1_000_000;
let nullCalls = 0;
const nullProbe = createCapabilityProbe(fakeContext(() => {
  nullCalls += 1;
  throw new Error('fetch failed');
}), null, { now: () => clock });
await nullProbe.probe([{ provider: 'p', model: 'm' }], { force: true });
assert.equal(nullCalls, 2);
clock += 31 * 60 * 1000;
const retried = await nullProbe.probe([{ provider: 'p', model: 'm' }]);
assert.equal(retried[0].cached, false);
assert.equal(nullCalls, 4);

// 6) 正向：答对红图 + 返回真实思考。
const okStream = async function* (options) {
  if (options.messages[0].content[0].type === 'image') {
    yield { type: 'text-delta', index: 0, text: '红色' };
  } else {
    yield { type: 'reasoning-delta', index: 0, text: '17 × 23 = 391' };
    yield { type: 'text-delta', index: 1, text: '391' };
  }
};
const okRow = await one(okStream);
assert.equal(okRow.image.status, true);
assert.equal(okRow.reasoning.status, true);
assert.equal(okRow.reasoning.adjustable, true);

// 7) 请求成功但答错颜色 ⇒ 证伪；无思考内容 ⇒ 未确认。
const wrongStream = async function* (options) {
  if (options.messages[0].content[0].type === 'image') {
    yield { type: 'text-delta', index: 0, text: 'blue' };
  } else {
    yield { type: 'text-delta', index: 0, text: '391' };
  }
};
const wrongRow = await one(wrongStream);
assert.equal(wrongRow.image.status, false);
assert.equal(wrongRow.reasoning.status, null);

console.log('PASS 真测能力：明确拒绝 / 未确认不误判 / 缓存分档 / 正向 / 证伪');
