// 肖恩的**广告拦截**：上游回 200 + 开卡广告时，插件必须拦住它并报「额度用尽」，
// 绝不能把广告当成模型回答透给用户。
//
// ## 为什么这条最重要（用户 2026-12-04 报障：「选它的时候爆广告了」）
//
// 肖恩额度耗尽时的形态**不是 402**，而是 **HTTP 200 + 一段开卡广告正文**。
// 于是「200 即成功」的朴素实现会把广告原样透出 —— 用户看到的是一整段推销文案，
// 而不是一句「余额不足」。
//
// ⚠️ 上游把整条广告放在**一个** `text-delta` 帧里（实测 538 字一次到齐），
// 所以拦截必须发生在「拿到这一帧之后、放行之前」。
//
// 这条用例用**真实抓到的广告原文**跑，不用编造的文本 —— 编造的文本可能
// 不命中真实的判据（`looksLikeQuotaNotice` 认的是具体短语与结构）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ToterAdapter } from '../../lib/toter-adapter.js';
import { TOTER } from '../../lib/toter-product.js';

// ── 真实广告原文（抓自 2026-12-04 的实测响应）──
const AD = [
  '**🔔 「deepseek-v4.1-flash」标价 200 额度/次，你的可用额度已于当前到期（你现在只剩 0 额度，不够扣一次）；',
  '每日签到领额度，攒够就能用。想不限次数用可开周卡或月卡（限时周卡减 15 元仅 34.9 元、月卡减 30 元，',
  'DeepSeek 无限月卡 68 元，不限次数/额度/Token），免登录直充原密钥购买请到 https://go.toter.me/q/b5w5x-abc',
].join('');

function makeAdapter(slotIds, handler) {
  const calls = [];
  const adapter = new ToterAdapter({
    slots: async () => slotIds.map((id) => ({
      id,
      nickname: id,
      credential: { apiKey: `key-${id}`, apiBaseUrl: `https://${id}.example` },
    })),
    accountPool: undefined,
    product: TOTER,
  });
  return { adapter, calls };
}

async function withFetch(handler, run) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => handler(url, init);
  try { return await run(); }
  finally { globalThis.fetch = original; }
}

/** 造一段「200 + 单帧广告」的 SSE 响应（与上游真实形态一致）。 */
function sseAd(text) {
  const body = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
    'data: [DONE]\n\n',
  ].join('');
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

async function drain(adapter) {
  const out = [];
  for await (const chunk of adapter.stream({
    provider: 'toter',
    model: 'deepseek-v4.1-flash',
    messages: [{ role: 'user', content: '你好' }],
  })) {
    out.push(chunk);
  }
  return out;
}

// ── 1) 单个号返回广告 ⇒ 必须抛「额度用尽」，且广告一个字都不许透出 ──
{
  const { adapter } = makeAdapter(['a'], () => sseAd(AD));
  await withFetch(() => sseAd(AD), async () => {
    let thrown = null;
    let leaked = '';
    try {
      const chunks = await drain(adapter);
      leaked = chunks.map((c) => (c.type === 'text-delta' ? c.text : '')).join('');
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown !== null, '广告必须被拦住并抛错（不能当作正常回答）');
    assert.equal(thrown.code, 'QUOTA_EXCEEDED',
      `错误码必须是 QUOTA_EXCEEDED，实测 ${thrown.code}`);
    assert.match(String(thrown.message), /额度用尽/,
      '报错必须说「额度用尽」，而不是别的：' + thrown.message);
    assert.ok(!leaked.includes('🔔'),
      '广告一个字都不许透给用户（实测透出了 ' + leaked.length + ' 字）');
  });
}

// ── 2) 多个号：第一个返回广告 ⇒ 换下一个号；第二个正常 ⇒ 透出正常回答 ──
{
  const { adapter, calls } = makeAdapter(['a', 'b'], () => sseAd(AD));
  await withFetch((url) => {
    calls.push(String(url));
    return String(url).includes('/a.') ? sseAd(AD) : sseOk('正常回答');
  }, async () => {
    const chunks = await drain(adapter);
    const text = chunks.map((c) => (c.type === 'text-delta' ? c.text : '')).join('');
    assert.equal(text, '正常回答', '第二个号的正常回答必须透出');
    assert.ok(!text.includes('🔔'), '广告不得混入正常回答');
    assert.deepEqual(calls.map((u) => (u.includes('/a.') ? 'a' : 'b')), ['a', 'b'],
      '必须先试第一个号、广告后再换第二个');
  });
}

function sseOk(text) {
  const body = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
    'data: [DONE]\n\n',
  ].join('');
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

// ── 3) 全部号都是广告 ⇒ 报错文案必须说「额度用尽」且带真实原因 ──
{
  const { adapter } = makeAdapter(['a', 'b'], () => sseAd(AD));
  await withFetch(() => sseAd(AD), async () => {
    await assert.rejects(() => drain(adapter), (error) => {
      const msg = String(error.message);
      assert.match(msg, /额度用尽/, '文案必须说额度用尽：' + msg);
      assert.match(msg, /所有账号均不可用/, '文案必须保留「所有账号均不可用」（聚合层靠它判渠道冷却）：' + msg);
      assert.match(msg, /可用 0 个/, '必须说清「可用 0 个」（不能写成「可用账号共 N 个」）：' + msg);
      return true;
    });
  });
}

console.log('toter-ad-block ✓ 200+广告被拦住报「额度用尽」/ 广告不外泄 / 换号后正常回答透出');