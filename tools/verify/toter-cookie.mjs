// set-cookie 解析用例。运行：node tools/verify/toter-cookie.mjs
//
// 守的是 2026-11-27 的真实故障：肖恩AI 登录开始同发 `xe_did` + `auth_token` 两个 cookie，
// 而 Node 的 `headers.get('set-cookie')` 把它们拼成一个字符串。旧解析按 ';' 取第一段 ⇒
// 永远只拿到 `xe_did` ⇒ 余额读取与签到一律报「登录成功但没有发会话」。
import assert from 'node:assert/strict';
import { cookieValue, setCookieList } from '../../lib/toter-cookie.js';

/** 造一个只有 getSetCookie（标准路径）的头对象。 */
const withGetSetCookie = (list) => ({ getSetCookie: () => list, get: () => list.join(', ') });
/** 造一个只有 get（旧环境兜底路径）的头对象。 */
const withGetOnly = (joined) => ({ get: (name) => (name === 'set-cookie' ? joined : undefined) });

// 真实抓到的形状：xe_did 在前，auth_token 在后，且 Expires 自己带逗号。
const XE_DID = 'xe_did=403c5fa9.78caa722; Path=/; Expires=Wed, 26 May 2027 06:37:12 GMT; Max-Age=15552000; Secure; HttpOnly; SameSite=lax';
const AUTH = 'auth_token=eyJhbGciOiJIUzI1NiJ9.payload.sig; Path=/; Expires=Fri, 04 Dec 2026 06:37:12 GMT; Max-Age=604800; Secure; HttpOnly; SameSite=lax';

// 1) 标准路径：getSetCookie 给数组。
{
    assert.deepEqual(setCookieList(withGetSetCookie([XE_DID, AUTH])), [XE_DID, AUTH]);
    assert.equal(cookieValue(withGetSetCookie([XE_DID, AUTH])), 'eyJhbGciOiJIUzI1NiJ9.payload.sig');
}

// 2) 兜底路径：只有拼接后的字符串。Expires 里的逗号**不得**把一条 cookie 切成两条。
{
    const joined = `${XE_DID}, ${AUTH}`;
    const list = setCookieList(withGetOnly(joined));
    assert.equal(list.length, 2, `应切成 2 条，实际 ${list.length} 条：${JSON.stringify(list)}`);
    assert.ok(list[0].startsWith('xe_did='));
    assert.ok(list[1].startsWith('auth_token='));
    assert.ok(list[0].includes('Expires=Wed, 26 May 2027 06:37:12 GMT'), 'Expires 的完整时间不得被切断');
    assert.equal(cookieValue(withGetOnly(joined)), 'eyJhbGciOiJIUzI1NiJ9.payload.sig');
}

// 3) 回归：旧实现按 ';' 取第一段只能拿到 xe_did —— 这正是故障的形态，必须确认现在不再是它。
{
    const joined = `${XE_DID}, ${AUTH}`;
    const naive = joined.split(';')[0];
    assert.ok(naive.startsWith('xe_did='), '前提：旧写法拿到的是 xe_did');
    assert.equal(cookieValue(withGetOnly(joined)), 'eyJhbGciOiJIUzI1NiJ9.payload.sig', '现在必须能拿到 auth_token');
}

// 4) 只有 xe_did、没有 auth_token：如实返回空串（不能编一个）。
{
    assert.equal(cookieValue(withGetSetCookie([XE_DID])), '');
    assert.equal(cookieValue(withGetOnly(XE_DID)), '');
}

// 5) 空输入 / 异常输入都不抛。
{
    assert.deepEqual(setCookieList(undefined), []);
    assert.deepEqual(setCookieList(null), []);
    assert.deepEqual(setCookieList(''), []);
    assert.deepEqual(setCookieList({}), []);
    assert.equal(cookieValue(undefined), '');
    assert.equal(cookieValue({ get: () => null }), '');
}

// 6) 向后兼容：直接传数组或字符串（旧签名只有这两类）。
{
    assert.equal(cookieValue([XE_DID, AUTH]), 'eyJhbGciOiJIUzI1NiJ9.payload.sig');
    assert.equal(cookieValue(`${XE_DID}, ${AUTH}`), 'eyJhbGciOiJIUzI1NiJ9.payload.sig');
    assert.equal(cookieValue(AUTH), 'eyJhbGciOiJIUzI1NiJ9.payload.sig');
}

// 7) getSetCookie 返回空数组时，必须回落到 get（老 Node 行为）。
{
    const headers = { getSetCookie: () => [], get: () => `${XE_DID}, ${AUTH}` };
    assert.equal(cookieValue(headers), 'eyJhbGciOiJIUzI1NiJ9.payload.sig');
}

// 8) 取别的 cookie 名。
{
    assert.equal(cookieValue(withGetSetCookie([XE_DID, AUTH]), 'xe_did'), '403c5fa9.78caa722');
}

console.log('PASS 肖恩 set-cookie：多 cookie 拼接 / Expires 逗号不切断 / 缺 auth_token 为空 / 异常输入不抛');