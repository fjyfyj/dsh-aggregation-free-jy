// 两处「抄了多份」的判据已收敛成一份，锁住别再分叉（2026-12-03）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCredential } from '../../lib/auth-credential.js';

// ---- 1) parseCredential 的语义 ----
{
  assert.deepEqual(parseCredential(JSON.stringify({ access_token: 'T', refresh_token: 'R' })),
    { access_token: 'T', refresh_token: 'R' }, '正常凭据应原样解析');
  assert.equal(parseCredential(JSON.stringify({ refresh_token: 'R' })), undefined,
    '缺 access_token ⇒ undefined（账号归属靠它）');
  assert.equal(parseCredential(JSON.stringify({ access_token: 123 })), undefined,
    'access_token 不是字符串 ⇒ undefined');
  assert.equal(parseCredential('not json'), undefined, '坏 JSON ⇒ undefined（不抛错）');
  assert.equal(parseCredential('null'), undefined, 'JSON null ⇒ undefined');
  assert.equal(parseCredential(undefined), undefined, 'undefined 入参 ⇒ undefined');
}

// ---- 2) 七个 auth 服务必须都用同一份，不许再各写一个 ----
{
  const files = ['accio-auth', 'buddy-auth', 'cline-auth', 'lobsterai-auth', 'loomy-auth', 'qoder-auth', 'trae-auth'];
  for (const f of files) {
    const src = readFileSync(new URL(`../../lib/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/function parseCredential\s*\(/.test(src), `${f} 不得再内联 parseCredential`);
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

console.log('✓ shared-helpers：parseCredential 七合一 / service.js 弱判据保留 / 余额求和单实现');
