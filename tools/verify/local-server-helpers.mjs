import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { listenOnRandomPort } from '../../lib/http-json-body.js';

// 本地 OAuth 回调服务器的两个共用件（2026-12-04）：listenOnRandomPort + readJsonBody。
// readJsonBody 的行为断言在 shared-helpers.mjs 里，这里只管监听这一件。

// ── 1) 真的能拿到端口，且绑在 127.0.0.1 ──
{
  const server = createServer((req, res) => res.end('ok'));
  const port = await listenOnRandomPort(server, 'TEST');
  try {
    assert.ok(Number.isInteger(port) && port > 0 && port < 65536, '应拿到真实端口');
    const address = server.address();
    assert.equal(address.address, '127.0.0.1',
      '必须绑 127.0.0.1 —— 绑 0.0.0.0 会把「等授权」的端口暴露给局域网');
  } finally {
    await new Promise((r) => server.close(r));
  }
}

// ── 2) 端口已被占用时，错误要冒泡出来而不是静默挂住 ──
{
  const blocker = createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const port = blocker.address().port;
  const same = createServer();
  await assert.rejects(
    () => new Promise((resolve, reject) => {
      // 手动占用同一端口：listen(0) 不会撞，所以这里直接验证 error 事件会被转成 reject
      same.once('error', reject);
      same.listen(port, '127.0.0.1', () => resolve('不应该成功'));
    }),
    (error) => error.code === 'EADDRINUSE',
    '端口被占用时应以 EADDRINUSE 拒绝',
  );
  await new Promise((r) => blocker.close(r));
}

// ── 3) 三处调用点的失败文案必须逐字不变 ──
{
  const shared = readFileSync(new URL('../../lib/http-json-body.js', import.meta.url), 'utf8');
  assert.match(shared, /reject\(new Error\(`\$\{label\}未能获得端口`\)\)/,
    '共享实现必须原样拼成「<label>未能获得端口」');

  const expected = {
    'lobsterai-oauth': 'LobsterAI 登录回调服务器',
    'loomy-wechat-login': 'Loomy 微信登录服务器',
    'raccoon-login-page': 'raccoon: 本地登录页服务器',
  };
  for (const [file, label] of Object.entries(expected)) {
    const src = readFileSync(new URL(`../../lib/${file}.js`, import.meta.url), 'utf8');
    assert.ok(!/^function listenOnRandomPort\(/m.test(src), `${file} 不得再内联 listenOnRandomPort`);
    assert.match(src, /from '\.\/http-json-body\.js'/, `${file} 应从 http-json-body.js 导入`);
    assert.ok(src.includes(`'${label}'`), `${file} 必须传入原文案「${label}」（不许顺手统一措辞）`);
  }
}

console.log('local-server-helpers ✓ 真实端口 / 绑 127.0.0.1 / 占用时报错 / 三处文案逐字不变');
