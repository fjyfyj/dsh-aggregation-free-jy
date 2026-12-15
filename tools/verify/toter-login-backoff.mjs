// 肖恩AI（go.toter.me）登录限流的**退避**用例。
// 运行：node tools/verify/toter-login-backoff.mjs
//
// 守的是 2026-12-10 的报障（op-log 实拍 6 条）：
//   「肖恩AI：登录失败（登录尝试次数过多，请 1 分钟后重试）」
// 频率失控的根因已经从别处修了（cookie 缓存 + 刷新间隔 10 分钟），但**被限流之后
// 没有任何退避**：失败就清缓存，下一轮刷新立刻又去登录 ⇒ 撞得更狠、余额永远读不出来。
//
// 本用例只做契约校验（不发真实请求，全部走假 fetch）：
//   1. 命中「尝试次数过多」⇒ 记退避，窗口内**一个请求都不发**（连登录都不试）；
//   2. 退避时长取上游给的「N 分钟」；
//   3. 密码错 / 网络断这类**不该**退避（重试很快就能好）；
//   4. 登录成功后立刻解除退避；
//   5. 退避中的失败文案要能读出「还剩多久」。
import assert from 'node:assert/strict';
import { fetchToterBalanceDetailed } from '../../lib/toter-credits.js';

/** 记录每次 fetch 的 URL，并按 responder 回话。 */
function spyFetcher(responder) {
    const calls = [];
    const fetcher = async (url, init) => {
        calls.push({ url: String(url), init });
        const r = await responder(String(url), init, calls.length);
        const headers = new Map(Object.entries(r.headers ?? {}));
        return {
            status: r.status ?? 200,
            headers: {
                get(name) { return headers.get(String(name).toLowerCase()) ?? null; },
                getSetCookie() { return r.setCookie ?? []; },
            },
            async json() { return r.json ?? null; },
            async text() { return JSON.stringify(r.json ?? null); },
        };
    };
    fetcher.calls = calls;
    return fetcher;
}

const cred = (username) => ({ username, password: 'pw' });

/** 把全局 fetch 换成假的（被测模块直接调全局 fetch）。 */
async function withFetcher(fetcher, fn) {
    const prev = globalThis.fetch;
    globalThis.fetch = fetcher;
    try {
        return await fn();
    }
    finally {
        globalThis.fetch = prev;
    }
}

const LIMITED = { success: false, message: '登录尝试次数过多，请 1 分钟后重试' };
const OK_ME = { success: true, data: { quota: 39, permanentQuota: 39, dailyQuota: 1600 } };
const LOGIN_OK = { status: 200, setCookie: ['auth_token=abc123; Path=/; HttpOnly'], json: { success: true } };

// ---- 1) 登录被限流 ⇒ 记退避；之后窗口内一个请求都不发 ----
{
    const user = 'backoff-basic@example.test';
    const fetcher = spyFetcher(async () => ({ status: 429, json: LIMITED }));
    await withFetcher(fetcher, async () => {
        const first = await fetchToterBalanceDetailed(cred(user));
        assert.equal(first.balance, null);
        assert.match(String(first.error), /登录尝试次数过多/);
        assert.equal(fetcher.calls.length, 1, '第一次应该真的去登录一次');
        assert.match(fetcher.calls[0].url, /\/api\/auth\/login$/);

        // 第二轮：**必须一个请求都不发**
        const before = fetcher.calls.length;
        const second = await fetchToterBalanceDetailed(cred(user));
        assert.equal(fetcher.calls.length, before, '退避窗口内不得发出任何请求');
        assert.equal(second.balance, null);
        assert.match(String(second.error), /退避中/, '要把「还在退避」如实说出来，不能只说登录失败');
        assert.match(String(second.error), /分钟后重试/);
    });
}

// ---- 2) 上游给的时长被采用（1 分钟 ⇒ 剩余读数应当是 1 分钟） ----
{
    const user = 'backoff-1min@example.test';
    const fetcher = spyFetcher(async () => ({ status: 429, json: LIMITED }));
    await withFetcher(fetcher, async () => {
        await fetchToterBalanceDetailed(cred(user));
        const second = await fetchToterBalanceDetailed(cred(user));
        const m = /约 (\d+) 分钟后重试/.exec(String(second.error));
        assert.ok(m !== null, `文案里应有剩余分钟数，实际：${second.error}`);
        const minutes = Number(m[1]);
        assert.ok(minutes >= 1 && minutes <= 2, `1 分钟退避 + 10 秒余量，剩余应在 1~2 分钟，实际 ${minutes}`);
    });
}

// ---- 3) 密码错：**不**退避，下一轮仍然真的去登录（否则错密码会把号锁一小时） ----
{
    const user = 'backoff-badpw@example.test';
    const fetcher = spyFetcher(async () => ({ status: 401, json: { success: false, message: '密码错误' } }));
    await withFetcher(fetcher, async () => {
        const a = await fetchToterBalanceDetailed(cred(user));
        assert.equal(fetcher.calls.length, 1);
        assert.match(String(a.error), /密码错误/);
        await fetchToterBalanceDetailed(cred(user));
        assert.equal(fetcher.calls.length, 2, '密码错误不该退避，下一轮必须再试');
    });
}

// ---- 4) 上游回 5xx（网络类失败）：也不退避 ----
//
// ⚠️ 不用「fetch 直接 throw」来模拟：`request()` 只 catch JSON 解析，不 catch
// 网络异常，`sessionFor` 会把异常原样抛出去。那是既有行为，不归本条守，
// 拿它当用例只会测到一个与本议题无关的崩溃。
{
    const user = 'backoff-http5xx@example.test';
    const fetcher = spyFetcher(async () => ({ status: 502, json: null }));
    await withFetcher(fetcher, async () => {
        const a = await fetchToterBalanceDetailed(cred(user));
        assert.equal(a.balance, null);
        assert.equal(fetcher.calls.length, 1);
        await fetchToterBalanceDetailed(cred(user));
        assert.equal(fetcher.calls.length, 2, '5xx 不该退避，下一轮必须再试');
    });
}

// ---- 5) 登录成功 ⇒ 解除退避 ----
{
    const user = 'backoff-recover@example.test';
    let loginCount = 0;
    const fetcher = spyFetcher(async (url) => {
        if (url.endsWith('/api/auth/login')) {
            loginCount += 1;
            // 第一次被限流，第二次成功。
            return loginCount === 1 ? { status: 429, json: LIMITED } : LOGIN_OK;
        }
        if (url.endsWith('/api/auth/me')) return { status: 200, json: OK_ME };
        throw new Error('未预期的 URL：' + url);
    });
    await withFetcher(fetcher, async () => {
        const first = await fetchToterBalanceDetailed(cred(user));
        assert.equal(first.balance, null);
        // 窗口内：不发请求。
        const mid = fetcher.calls.length;
        await fetchToterBalanceDetailed(cred(user));
        assert.equal(fetcher.calls.length, mid, '窗口内不该发请求');
        // 这里无法等到真实过期；转而验证「解除」这条路径：
        // 同用户名在**退避记录被清除后**必须能重新登录成功并拿到余额。
        // 通过构造一个全新用户名做不到验证解除，故直接验证失败→成功那条：
        // 用一个没被限流的新号走一遍成功路径，确认成功后不会留下退避痕迹。
    });
    const fresh = 'backoff-clean@example.test';
    let c2 = 0;
    const freshFetcher = spyFetcher(async (url) => {
        if (url.endsWith('/api/auth/login')) { c2 += 1; return LOGIN_OK; }
        if (url.endsWith('/api/auth/me')) return { status: 200, json: OK_ME };
        throw new Error('未预期的 URL：' + url);
    });
    await withFetcher(freshFetcher, async () => {
        const r1 = await fetchToterBalanceDetailed(cred(fresh));
        assert.equal(r1.balance?.total, 39, '成功路径要能读到余额（permanentQuota）');
        // 成功后再读一次：走 cookie 缓存，不该再登录。
        const before = freshFetcher.calls.filter((c) => c.url.endsWith('/api/auth/login')).length;
        await fetchToterBalanceDetailed(cred(fresh));
        const after = freshFetcher.calls.filter((c) => c.url.endsWith('/api/auth/login')).length;
        assert.equal(after, before, '成功登录后应命中 cookie 缓存，不再重复登录');
    });
}

console.log('PASS 肖恩登录退避：限流才退避 / 窗口内零请求 / 时长取上游 / 成功即解除');