// 肖恩AI「额度用尽被包装成 200 + 广告文案」用例。
// 运行：node tools/verify/quota-notice.mjs
//
// 守的是 2026-12-01 用户报障：
//   「肖恩 AI 没有额度了，它会输出这个（开卡广告文案），这样子它不能自动跳过
//    某个账号而到另一个账号，就一直卡在第一个账号，一直输出这样。」
//
// 根因：适配器按「HTTP 200 即成功」处理，把上游的额度提示**正文**当成模型回答
// 流出去 ⇒ 不换号（轮换只看状态码）、不换渠道（聚合层看到的是一轮正常回答），
// 首字超时 / 零输出改道 / 续写改道全部不触发，坏号永远占首位。
//
// 修法：首块正文嗅探（`lib/quota-notice.js`），命中即抛 QUOTA_EXCEEDED，走既有轮换。
import assert from 'node:assert/strict';
import { looksLikeQuotaNotice, mentionsQuotaExhausted } from '../../lib/quota-notice.js';
import { ToterAdapter } from '../../lib/toter-adapter.js';

// ── 真实文案（用户实测拿到的那两段，「额度数字」已替换成占位） ──────────────
const REAL_NOTICE = '🔔 「deepseek-v4.1-flash」标价 200 额度/次，你的可用额度已于当前到期'
  + '（你现在只剩 46 额度，不够扣一次）；每日签到领额度，攒够就能用。想不限次数用可开周卡或月卡'
  + '（限时周卡减 15 元仅 34.9 元、月卡减 30 元，DeepSeek 无限月卡 68 元，不限次数/额度/Token），'
  + '免登录直充原密钥购买请到 https://go.toter.me/q/xxxx\n\n'
  + '你的肖恩AI（Sean AI）免费额度已经用完啦～\n\n'
  + '- 想直接不限次畅聊：现在开通周卡立减 ¥15（到手 ¥34.9）…';

// ── 1) 判据：广告文案必须命中，正常回答必须不命中 ─────────────────────────
assert.equal(looksLikeQuotaNotice(REAL_NOTICE), true, '真实广告文案必须命中');
assert.equal(looksLikeQuotaNotice('你的可用额度已于当前到期'), true, '半句也要能命中');
assert.equal(looksLikeQuotaNotice(''), false);
assert.equal(looksLikeQuotaNotice('额度'), false, '单个「额度」词绝不能误杀');
assert.equal(looksLikeQuotaNotice('这个 API 的额度怎么算？'), false, '用户问额度是正常问题');
assert.equal(looksLikeQuotaNotice('余额不足会导致 402，你可以先充值再调用。'), false,
  '正常解释「余额不足」不能被当成广告');
assert.equal(looksLikeQuotaNotice('我在 go.toter.me 上有账号'), false, '只提域名不算');
assert.equal(looksLikeQuotaNotice('go.toter.me 的额度还剩多少？'), false, '域名+额度也不行（用户在问）');
assert.equal(looksLikeQuotaNotice('x'.repeat(5_000)), false, '超长文本直接放行');

// ── 1b) 严格判据不得误伤「正文里正常提到额度」的回答 ─────────────────────
assert.equal(looksLikeQuotaNotice('你的额度已用完了，可以在控制台签到再领。'), false,
  '正文里说「额度已用完」可能是模型在正常答疑，严格判据不能命中');
assert.equal(looksLikeQuotaNotice('共享额度是每人每天 1000 万 tokens。'), false,
  '解释「共享额度」是正常回答，不能当成广告');

// ── 1c) 宽松判据（只用于错误消息）：小力孩那条实测文案必须命中 ────────────
const XLH_NOTICE = 'xlh: 免费模型个人每日额度已用完(510万/500万 tokens)。 '
  + '今日共享额度(每人每天 1000万)需购买激活卡后开启, 激活后当天有效。';
assert.equal(mentionsQuotaExhausted(XLH_NOTICE), true, '小力孩额度文案必须识别成额度尽');
assert.equal(mentionsQuotaExhausted('quota exceeded'), true);
assert.equal(mentionsQuotaExhausted('Qoder: HTTP 402'), false, '纯状态码不猜，交给 status 判据');
assert.equal(mentionsQuotaExhausted(''), false);
assert.equal(mentionsQuotaExhausted(undefined), false);

// ── 2) 集成：第一个号回广告文案 ⇒ 必须换到第二个号 ─────────────────────────
function sseResponse(chunks) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return { status: 200, ok: true, body };
}

function noticeSse() {
  // 分三帧到达，模拟真实流式切分（判据必须跨帧累积才成立）。
  const parts = [
    REAL_NOTICE.slice(0, 40),
    REAL_NOTICE.slice(40, 90),
    REAL_NOTICE.slice(90),
  ];
  return sseResponse([
    ...parts.map((p) => `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`),
    'data: [DONE]\n\n',
  ]);
}

function okSse() {
  return sseResponse([
    `data: ${JSON.stringify({ choices: [{ delta: { content: '正常回答' } }] })}\n\n`,
    'data: [DONE]\n\n',
  ]);
}

{
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const auth = init?.headers?.authorization ?? '';
    calls.push(auth);
    // 第一个号（key-bad）返回广告文案；第二个号（key-good）返回正常回答。
    return auth.includes('key-bad') ? noticeSse() : okSse();
  };
  try {
    const adapter = new ToterAdapter({
      product: undefined,
      slots: async () => [
        { accountId: 'acct-1', credential: { apiKey: 'key-bad', apiBaseUrl: 'https://api.example.test' } },
        { accountId: 'acct-2', credential: { apiKey: 'key-good', apiBaseUrl: 'https://api.example.test' } },
      ],
    });
    const out = [];
    for await (const chunk of adapter.stream({ model: 'deepseek-v4.1-flash', messages: [] })) out.push(chunk);
    const text = out.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
    assert.equal(text, '正常回答', '广告文案一个字都不能透给用户');
    assert.equal(calls.length, 2, '必须换到第二个账号');
    assert.ok(out.some((c) => c.type === 'finish'), '换号后要正常收尾');
  }
  finally {
    globalThis.fetch = original;
  }
}

// ── 3) 所有账号都回广告文案 ⇒ 报 QUOTA_EXCEEDED（能被聚合层识别成额度尽） ──
{
  const original = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async () => { n += 1; return noticeSse(); };
  try {
    const adapter = new ToterAdapter({
      slots: async () => [
        { accountId: 'a', credential: { apiKey: 'k1', apiBaseUrl: 'https://api.example.test' } },
        { accountId: 'b', credential: { apiKey: 'k2', apiBaseUrl: 'https://api.example.test' } },
      ],
    });
    await assert.rejects(
      (async () => { for await (const _ of adapter.stream({ model: 'm', messages: [] })) void _; })(),
      (error) => error.code === 'QUOTA_EXCEEDED');
    assert.equal(n, 2, '两个号都要试过再报错');
  }
  finally {
    globalThis.fetch = original;
  }
}

// ── 4) 正常短回答不能被嗅探吞掉（缓冲必须放行） ───────────────────────────
{
  const original = globalThis.fetch;
  globalThis.fetch = async () => sseResponse([
    `data: ${JSON.stringify({ choices: [{ delta: { content: '好' } }] })}\n\n`,
    'data: [DONE]\n\n',
  ]);
  try {
    const adapter = new ToterAdapter({
      slots: async () => [{ accountId: 'a', credential: { apiKey: 'k', apiBaseUrl: 'https://api.example.test' } }],
    });
    const out = [];
    for await (const chunk of adapter.stream({ model: 'm', messages: [] })) out.push(chunk);
    assert.equal(out.filter((c) => c.type === 'text-delta').map((c) => c.text).join(''), '好');
  }
  finally {
    globalThis.fetch = original;
  }
}

console.log('quota-notice ✓');