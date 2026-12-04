// 两处「抄了多份」的判据已收敛成一份，锁住别再分叉（2026-12-03）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCredential } from '../../lib/auth-credential.js';
import { sleep } from '../../lib/abortable-sleep.js';
import { readJsonBody } from '../../lib/http-json-body.js';
import { readableDetail } from '../../lib/upstream-error-detail.js';
import { Readable } from 'node:stream';

// ---- 1) parseCredential 的语义 ----
{
  assert.deepEqual(parseCredential(JSON.stringify({ access_token: 'T', refresh_token: 'R' })),
    { access_token: 'T', refresh_token: 'R' }, '正常凭据应原样解析');
  assert.equal(parseCredential(JSON.stringify({ refresh_token: 'R' })), undefined,
    '缺 access_token ⇒ undefined（账号归属靠它）');
  assert.equal(parseCredential(JSON.stringify({ access_token: 123 })), undefined,
    'access_token 不是字符串 ⇒ undefined');
  // ⚠️ 2026-12-04：判据补上「非空」。改前只判 `typeof === 'string'`，
  //    空串凭据会被当成合法 ⇒ 账号显示为可用，直到真正请求才 401，
  //    错误信息却指向上游拒绝，排查方向被带偏。
  assert.equal(parseCredential(JSON.stringify({ access_token: '' })), undefined,
    'access_token 是空串 ⇒ undefined（空凭据不能算有效）');
  // ⚠️ 判据是 `length > 0`，**不是** `trim()` 后非空 —— 与既有那 4 个
  //    `parse*Credential` 逐字一致。改成 trim 会收紧既有账号的判据（真实 token
  //    不会带空白，但没必要在这条上冒行为变更的风险）。
  assert.deepEqual(parseCredential(JSON.stringify({ access_token: ' ' })), { access_token: ' ' },
    '空白串按「非空」放行（与既有 4 个 parse*Credential 的 length > 0 一致）');
  assert.equal(parseCredential('not json'), undefined, '坏 JSON ⇒ undefined（不抛错）');
  assert.equal(parseCredential('null'), undefined, 'JSON null ⇒ undefined');
  assert.equal(parseCredential(undefined), undefined, 'undefined 入参 ⇒ undefined');
}

// ---- 2) 十一个 auth 服务必须都用同一份，不许再各写一个 ----
{
  const files = ['accio-auth', 'buddy-auth', 'cline-auth', 'lobsterai-auth', 'loomy-auth', 'qoder-auth', 'trae-auth',
    'baizhi-auth', 'minimax-auth', 'modelscope-auth', 'qiniu-auth'];
  for (const f of files) {
    const src = readFileSync(new URL(`../../lib/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/function parseCredential\s*\(/.test(src), `${f} 不得再内联 parseCredential`);
    // 后加的四个用的是自己的导出名（parseBaizhiCredential 等），必须是**转发**而不是另写一份判据
    assert.ok(!/parse\w+Credential[\s\S]{0,400}?typeof parsed\.access_token/.test(src),
      `${f} 不得再自带一份 access_token 判据（应转发给 parseCredential）`);
    assert.ok(/from '\.\/auth-credential\.js'/.test(src), `${f} 应从 auth-credential.js 导入`);
  }
  // ⚠️ codearts（service.js）刻意**不**合并：它的凭据形状不需要 access_token，
  //    把强判据抬过去会让 codearts 的凭据被判无效。
  const svc = readFileSync(new URL('../../lib/service.js', import.meta.url), 'utf8');
  assert.ok(/function parseCredential\s*\(/.test(svc), 'service.js 的弱判据应保留（不是重复）');
}

// ---- 3) index.js 的「各账号余额求和」只留一份实现 ----
{
  const src = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
  const defs = (src.match(/const sumAccountPts = /g) ?? []).length;
  assert.equal(defs, 1, 'sumAccountPts 只应有 1 处定义');
  const uses = (src.match(/sumAccountPts\(/g) ?? []).length;
  assert.ok(uses >= 3, `三处调用点应都走它（实测 ${uses} 次，含定义自身）`);
  // 旧的内联求和循环不许回来：`sum += pts` 只应出现在 `sumAccountPts` 体内**一次**。
  // ⚠️ 只看**代码行**（注释里会引用这段文字说明「为什么收敛」，算进来会误报）。
  const codeLines = src.split('\n').filter((l) => {
    const t = l.trim();
    return t !== '' && !t.startsWith('*') && !t.startsWith('//') && !t.startsWith('/*');
  });
  const adds = codeLines.filter((l) => l.includes('sum += pts')).length;
  assert.equal(adds, 1, `「sum += pts」只应存在于 sumAccountPts 体内（实测 ${adds} 处）`);
}

// ---- 4) sleep：三份逐字节相同的实现已收敛（2026-12-04） ----
{
  // 正常等待
  const t0 = Date.now();
  await sleep(5);
  assert.ok(Date.now() - t0 >= 4, '应真的等待');
  // 已取消的 signal：立刻 reject，且**不能**再等
  const pre = new AbortController();
  pre.abort();
  await assert.rejects(() => sleep(1000, pre.signal), /登录已取消/,
    '已取消的 signal 应立即 reject（先判 aborted 再起定时器，否则永远等下去）');
  // 等待期间取消
  const mid = new AbortController();
  const pending = sleep(10_000, mid.signal);
  setTimeout(() => mid.abort(), 5);
  await assert.rejects(() => pending, /登录已取消/, '等待期间取消应 reject');

  // 三个轮询模块不得再各写一份
  for (const f of ['cline-oauth', 'codely-auth', 'qoder-oauth']) {
    const src = readFileSync(new URL(`../../lib/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/^function sleep\(ms, signal\)\s*\{/m.test(src), `${f} 不得再内联 sleep`);
    assert.ok(/from '\.\/abortable-sleep\.js'/.test(src), `${f} 应从 abortable-sleep.js 导入`);
  }
  // ⚠️ buddy-oauth 的 sleep(ms) 是**单参数版**、没有取消语义，不是重复，别合并。
  const buddy = readFileSync(new URL('../../lib/buddy-oauth.js', import.meta.url), 'utf8');
  assert.ok(/^function sleep\(ms\)\s*\{/m.test(buddy), 'buddy-oauth 的单参数 sleep 应保留');
}

// ---- 5) readJsonBody：三份逐字节相同的实现已收敛（2026-12-04） ----
{
  const mk = (chunks) => Readable.from(chunks.map((c) => Buffer.from(c)));
  assert.deepEqual(await readJsonBody(mk(['{"a":1}'])), { a: 1 }, '正常 JSON 应解析');
  assert.deepEqual(await readJsonBody(mk([])), {}, '空 body ⇒ {}（有的回调就是无 body）');
  assert.deepEqual(await readJsonBody(mk(['[1,2]'])), {}, '数组 ⇒ {}（下游一律按对象取字段）');
  assert.deepEqual(await readJsonBody(mk(['123'])), {}, '数字 ⇒ {}');
  await assert.rejects(() => readJsonBody(mk(['not json'])), /不是合法 JSON/,
    '非法 JSON 必须抛错（这条路径是浏览器回传的结果，坏了要让用户看见）');
  await assert.rejects(() => readJsonBody(mk([Buffer.alloc(70 * 1024)])), /请求体过大/,
    '超过 64 KiB 必须拒绝');

  for (const f of ['astudio-oauth', 'loomy-wechat-login', 'raccoon-login-page']) {
    const src = readFileSync(new URL(`../../lib/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/async function readJsonBody\(/.test(src), `${f} 不得再内联 readJsonBody`);
    assert.ok(/from '\.\/http-json-body\.js'/.test(src), `${f} 应从 http-json-body.js 导入`);
  }
}

// ---- 6) readableDetail：三份逐字节相同的实现已收敛（2026-12-04） ----
{
  assert.equal(readableDetail(''), '（上游未返回错误详情）', '空正文给占位文案');
  assert.equal(readableDetail('{"message":"boom"}'), 'boom', '认 message');
  assert.equal(readableDetail('{"msg":"boom"}'), 'boom', '认 msg（各家写法不同，别只认 message）');
  assert.equal(readableDetail('{"error":{"message":"boom"}}'), 'boom', '认嵌套 error.message');
  assert.equal(readableDetail('{"error":"boom"}'), 'boom', '认字符串形式的 error');
  assert.equal(readableDetail('  plain text  '), 'plain text', '非 JSON 原样返回（去首尾空白）');
  const long = 'x'.repeat(600);
  const cut = readableDetail(long);
  assert.equal(cut.length, 501, '超长正文截到 500 字 + 省略号');
  assert.ok(cut.endsWith('…'), '截断要带省略号');

  for (const f of ['modelscope-product', 'opencode-product', 'qiniu-product']) {
    const src = readFileSync(new URL(`../../lib/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/^function readableDetail\(body\)/m.test(src), `${f} 不得再内联 readableDetail`);
    assert.ok(/from '\.\/upstream-error-detail\.js'/.test(src), `${f} 应从 upstream-error-detail.js 导入`);
  }
  // ⚠️ marvis 那份**不是**重复：它的字段顺序是 [msg, message, error]，与其余相反。
  const marvis = readFileSync(new URL('../../lib/marvis-product.js', import.meta.url), 'utf8');
  assert.ok(/^function readableDetail\(body\)/m.test(marvis), 'marvis 的字段顺序不同，应保留自己的实现');
}

console.log('✓ shared-helpers：parseCredential 十一合一（含非空判据） / sleep 三合一 / readJsonBody 三合一 / readableDetail 三合一 / 余额求和单实现');
