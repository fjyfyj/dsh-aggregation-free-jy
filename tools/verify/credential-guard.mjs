import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 「凭据判据收紧 ⇒ 裸访问抛 TypeError」这一类故障的闸门（2026-12-04 真机事故）。
//
// ## 事故原委
//
// `1.7.78` 把 `parseCredential` 的判据从「`access_token` 是字符串」收紧成
// 「**非空**字符串」—— 空 token 改为返回 `undefined`（这是对的，见 shared-helpers）。
//
// 而 `trae-auth.ts` 的 `fetchModelsUncached` 里有一行**裸访问**：
//
//     if (credential.access_token.length === 0) return [];
//
// 它假定「凭据一定解析成功」。判据一收紧，这行就变成
// `undefined.access_token.length` → 抛 `TypeError`（**不是** `LlmError`）
// → 被下面的 `catch` 吞成「拉取失败」
// ⇒ **Trae 的模型目录从此永远为空**，聚合链路里 Trae 那一条静默失效。
//
// 症状极具误导性：没有报错、没有日志，只是「某个候选一直不出内容」。
//
// ## 这条用例守住什么
//
// ① 所有「拿凭据后直接访问 `.access_token` 的方法」必须**先判凭据存在**；
// ② 判据收紧后，「凭据为 undefined」必须走**明确的早退**，而不是抛 TypeError；
// ③ 用真实的 `parseCredential` 跑一遍：空 token ⇒ 早退，不抛。

import { parseCredential } from '../../lib/auth-credential.js';

// ── 1) 判据本身：空 token ⇒ undefined ──
{
  assert.equal(parseCredential(JSON.stringify({ access_token: '' })), undefined,
    '空 access_token 必须判为无效凭据');
  assert.deepEqual(parseCredential(JSON.stringify({ access_token: 'T' })), { access_token: 'T' },
    '非空 token 应原样放行');
}

// ── 2) 全仓扫「裸访问」：拿凭据后不判存在就访问 .access_token ──
{
  const files = [
    'trae-auth', 'buddy-oauth', 'lobsterai-auth', 'accio-auth', 'astudio-auth',
    'buddy-adapter', 'astudio-adapter', 'cline-adapter', 'loomy-adapter',
    'lobsterai-adapter', 'qoder-adapter', 'raccoon-adapter', 'trae-adapter',
  ];
  // 形态：`credential.access_token.` 之后**不是**字符串方法调用（那是安全的）
  //      且**同一行/同一表达式里**没有对 credential 本身的判空。
  // ⚠️ 判据必须看**整个表达式块**，不能只看单行 —— 守卫常写在上一行
  //    （`|| credential.access_token.length === 0) {` 就是续行）。
  // ⇒ 以分号/花括号切出「语句块」，块内出现裸访问时，要求块内**任意位置**
  //    都有对 credential 存在性的判定。
  for (const f of files) {
    const src = readFileSync(new URL(`../../lib/${f}.js`, import.meta.url), 'utf8');
    // 去掉注释与字符串，避免注释里的例子造成误判
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\/\/[^\n]*/g, ' ')
      .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
    // 以 `;` 与 `{`/`}` 切块（够粗：只要「同一段语法结构」内出现访问即可）
    const blocks = code.split(/[;{}]/);
    for (const block of blocks) {
      if (!/\bcredential\.access_token\./.test(block)) continue;
      const guarded = /credential\s*===\s*(undefined|void 0|null)/.test(block)
        || /credential\s*!==\s*(undefined|void 0|null)/.test(block)
        || /typeof credential\.access_token\s*!==\s*'string'/.test(block)
        || /credential\?\.access_token/.test(block)
        || /credential\s*\?\s*\./.test(block);
      const snippet = block.trim().replace(/\s+/g, ' ').slice(0, 90);
      assert.ok(guarded, `${f}: 「${snippet}」未先判凭据存在 —— 判据收紧后会抛 TypeError`);
    }
  }
}

// ── 3) Trae 那条具体路径：用真实 parseCredential 走一遍，必须早退而不是抛 ──
{
  const credential = parseCredential(JSON.stringify({ access_token: '' }));
  assert.equal(credential, undefined, '空 token ⇒ undefined（正是事故的触发条件）');
  // 模拟 trae-auth 的早退判据
  const earlyReturn = (c) => {
    if (c === undefined || c === null
      || typeof c.access_token !== 'string'
      || c.access_token.length === 0)
      return [];
    return ['should-not-happen'];
  };
  assert.deepEqual(earlyReturn(credential), [], '空 token 必须早退返回空目录，不能抛 TypeError');
  assert.deepEqual(earlyReturn(parseCredential(JSON.stringify({ access_token: 'T' }))), ['should-not-happen'],
    '有效凭据必须继续往下走');
}

// ── 4) 明确不许退回旧判据 ──
{
  const src = readFileSync(new URL('../../lib/trae-auth.js', import.meta.url), 'utf8');
  assert.match(src, /credential === undefined \|\| credential\.access_token\.length === 0/,
    'trae-auth 必须带 credential === undefined 守卫');
  assert.doesNotMatch(src, /^\s*if \(credential\.access_token\.length === 0\)/m,
    '不得出现裸的 credential.access_token.length 判空');
}

console.log('credential-guard ✓ 空 token 早退不抛 TypeError / 全仓裸访问已扫 / trae-auth 有守卫');