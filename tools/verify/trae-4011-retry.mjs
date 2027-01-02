// 4011（TRAE soft-rate）的**同账号退避重试**（用户 2026-12-19 报障）。
//
// ## 用户原话
//
// > 「在调用那个字节的时候，在我这个窗口它是有时成功，有时不成功，有时候就不弹那个
// >   4011，有时候就弹，是插件的问题还是上游的问题？」
// > 「我怎么感觉还是插件的问题啊？你仔细查查……我有点怕你的判断了，总是不对。」
//
// ## 实测结论（真实账号，逐项对照）
//
// | 实验 | 结果 |
// |---|---|
// | `deepseek-v4.1-flash-1214` 走 `chat_v3` | 成功（它只在 chat_v3，发去 solo_work_lite 会 4001） |
// | `deepseek-v4.1-flash`（另一个模型）同样跑 6 次 | 也有 1 次 4011 |
// | 30 秒间隔连发 6 次 | 仍 3 次 4011（不是按分钟计的配额） |
// | 普通体 vs Max 模式体交替各 8 次 | 5/8 vs 6/8，无显著差异 |
// | **4011 之后原地重试** | **4–8 秒内就恢复**（0.4s 失败 → 4.6s 成功） |
//
// ⇒ 4011 是上游随机的短时拒绝，与模型名、请求体、频率都无关。
// **但插件把它放大成了一分钟黑障**：旧行为一命中 4011 就写 60 秒冷却并换号，
// 两个账号都标记后，用户整分钟里每次请求都直接失败在「所有账号均在限流中」。
//
// ## 现在的行为
//
// 1. 4011 且未产出任何内容时，先在**同一账号**上退避重试 3 次（1.5s / 3s / 4.5s）；
// 2. 三次都失败才走原来的换号 + 冷却；
// 3. soft-rate 冷却从 60s 收紧到 10s（实测 4–8 秒就恢复）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../../lib/trae-adapter.js', import.meta.url), 'utf8');
const TABLE = readFileSync(new URL('../../lib/trae-cooldown-table.js', import.meta.url), 'utf8');

function bodyOf(declaration, src = SRC) {
    const at = src.indexOf(declaration);
    assert.ok(at >= 0, `找不到 ${declaration}`);
    let depth = 0;
    let started = false;
    for (let i = at; i < src.length; i += 1) {
        if (src[i] === '{') { depth += 1; started = true; }
        else if (src[i] === '}') { depth -= 1; if (started && depth === 0) return src.slice(at, i + 1); }
    }
    throw new Error(`${declaration} 没有配对花括号`);
}

// ① 结构：必须有同账号退避重试，且排在「写冷却」之前
{
    assert.match(SRC, /TRAE_SOFT_RATE_RETRIES\s*=\s*3/u, '要有 3 次退避重试常量');
    assert.match(SRC, /TRAE_SOFT_RATE_BACKOFF_MS\s*=\s*1_?500/u, '退避步长 1.5 秒');
    const loop = bodyOf('const triedStreamAccounts = new Set();');
    const retryAt = loop.indexOf("attemptKind === 'soft-rate'");
    const markAt = loop.indexOf('updateModelRateLimit');
    assert.ok(retryAt > 0, '要在流内可换号错误分支里识别 soft-rate');
    assert.ok(markAt > retryAt, '退避重试必须排在写冷却之前（否则一次抖动仍然锁死一分钟）');
    assert.match(loop, /abortableSleep\(TRAE_SOFT_RATE_BACKOFF_MS \* softRateRetries/u,
        '退避必须用可中止的 sleep（用户取消时不能干等）');
}

// ② 冷却表：soft-rate 必须远短于 60 秒
{
    const m = /'soft-rate':\s*([\d_]+)/u.exec(TABLE);
    assert.ok(m !== null, '冷却表里要有 soft-rate');
    const ms = Number(m[1].replaceAll('_', ''));
    assert.ok(ms <= 15_000, `soft-rate 冷却必须 ≤15 秒（实测 4–8 秒恢复），实际 ${ms}ms`);
    assert.ok(ms >= 3_000, `也不能短到立刻重试（会自己撞自己），实际 ${ms}ms`);
}

// ③ 运行时：连续 4011 后同账号重试成功、且**不写冷却**
{
    // 本用例专门锁定旧 llm_utils_chat 的 4011 退避；Agent v3 默认开启后会先走任务通道，
    // 其 SSE 夹具没有 turn_completion，必须临时关闭新通道。
    const prevV3 = process.env.DSH_TRAE_AGENT_V3;
    process.env.DSH_TRAE_AGENT_V3 = '0';
    const { TraeAdapter } = await import('../../lib/trae-adapter.js');
    const SSE_4011 = ['event:error', 'data:{"code":4011,"message":"rate limit","extra":null}', '', 'event:done', 'data:{"finish_reason":"stop"}', '', ''].join('\n');
    const SSE_OK = ['event:output', 'data:{"response":"hi"}', '', 'event:done', 'data:{"finish_reason":"stop"}', '', ''].join('\n');
    const marks = [];
    let calls = 0;
    const adapter = new TraeAdapter({
        credentialRef: 'TRAE_ACCOUNT_T',
        resolveCredential: async () => ({
            access_token: 'tok', uid: '903178003960412',
            machine_id: 'a'.repeat(32), device_id: 'b'.repeat(32), refresh_token: 'r',
        }),
        refresh: async () => {},
        accountPool: {
            updateModelRateLimit: async (id, model, until) => { marks.push({ id, model, until }); },
            getAvailableAccount: async () => { throw new Error('重试成功后不应换号'); },
        },
        fetchImpl: async () => new Response(calls >= 2 ? SSE_OK : SSE_4011,
            { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    });
    // fetchImpl 里读 calls，要先自增再判：包一层。
    let n = 0;
    const rawFetch = adapter.fetchImpl;
    adapter.fetchImpl = async (...args) => { n += 1; calls = n; return rawFetch(...args); };
    let chunks = 0;
    for await (const _chunk of adapter.stream({
        model: 'deepseek-v4.1-flash-1214',
        messages: [{ role: 'user', content: 'hi' }],
        maxTokens: 16,
    })) {
        chunks += 1;
        if (chunks > 3) break;
    }
    assert.equal(n, 2, `应在前一次 4011 后同账号重试一次即成功（实际发了 ${n} 次请求）`);
    assert.ok(chunks > 0, '重试成功后要真的产出内容');
    assert.equal(marks.length, 0, '重试成功不得写限流冷却（否则仍会锁死该模型）');
    if (prevV3 === undefined) delete process.env.DSH_TRAE_AGENT_V3; else process.env.DSH_TRAE_AGENT_V3 = prevV3;
}

console.log('trae-4011-retry ✓ soft-rate 同账号退避重试（3 次 / 1.5s 起）/ 冷却收紧到 10s / 重试排在写冷却之前');
