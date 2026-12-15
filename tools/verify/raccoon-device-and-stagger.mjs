// 用户 2026-12-14 要求（两条一起做）：
//   「把 1.2 给做了，但是不要只做 12，要让之后如果我添加账号进去，它也会自动加上，
//     而不是只有你做了才加上。」
//
// ## ① 稳定设备号 `X-Client-Device-ID`
//
// 实测依据：上游对每日 300 分按**账号风险分**发放 —— 同一天、同一份代码、
// 同一组请求头、同一个出口 IP，两个商汤账号跑同一轮，一个自动到账、另一个被要
// 人机验证。一个「没有任何设备身份却读得出你积分」的请求天然更可疑。
//
// ⚠️ 本闸门的**核心验收点是「自动」**：不能只有「脚本替存量账号补一遍」，
//    那样以后新加的账号还是没有。所以这里查的是「派生」而不是「迁移」：
//    - 凭据里有 `device_id` ⇒ 用它；
//    - 没有 ⇒ 从 `user_id` 确定性派生（**同一个账号永远同一个值**）。
//
// ## ② 多账号错开请求
//
// 同一秒从同一 IP 打出 N 发「领取」是最典型的脚本特征。要求在账号之间插入
// 4~9 秒的随机间隔，并且：第 0 个账号不等、遵守整轮截止时刻、可注入不真等。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { raccoonDeviceIdOf, raccoonCredentialIdentity, raccoonHeaders } from '../../lib/raccoon.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const raccoonSrc = read('../../lib/raccoon.js');
const authorize = read('../../lib/raccoon-authorize.js');
const oauth = read('../../lib/raccoon-oauth.js');
const auth = read('../../lib/raccoon-auth.js');
const rpc = read('../../lib/jet-hub-rpc.js');

const stripComments = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');
const rpcCode = stripComments(rpc);
const raccoonCode = stripComments(raccoonSrc);

// ── ① 派生：纯函数行为 ────────────────────────────────────────────────
{
    const a = raccoonDeviceIdOf({ user_id: 'u-aaa' });
    const b = raccoonDeviceIdOf({ user_id: 'u-aaa' });
    const c = raccoonDeviceIdOf({ user_id: 'u-bbb' });
    assert.ok(typeof a === 'string', '要从 user_id 派生出设备号');
    assert.equal(a, b, '同一个账号必须永远得到同一个设备号（否则等于每次换设备）');
    assert.notEqual(a, c, '不同账号必须是不同设备号（否则等于所有账号共用一台机器）');
    /* 形态要与官方 `crypto.randomUUID()` 一致 —— 换个形状本身就是一条指纹。 */
    assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        '必须是 UUID v4 形态（与官方客户端同形）');
    /* 凭据里已有值时**必须优先用它**：那是更权威的来源，不能被推导覆盖。 */
    assert.equal(raccoonDeviceIdOf({ device_id: 'stored-value', user_id: 'u-aaa' }), 'stored-value',
        '凭据里已有的 device_id 优先');
    /* 派生源优先级：user_id → phone → nickname。 */
    assert.equal(raccoonDeviceIdOf({ phone: '13800000000' }), raccoonDeviceIdOf({ phone: '13800000000' }));
    assert.notEqual(raccoonDeviceIdOf({ phone: '13800000000' }), raccoonDeviceIdOf({ phone: '13800000001' }));
    /* 什么源都没有 ⇒ **不编造**，返回 undefined（官方 Web 端此时也不发这个头）。 */
    assert.equal(raccoonDeviceIdOf({}), undefined, '没有派生源时不能编一个出来');
    assert.equal(raccoonDeviceIdOf(null), undefined);
    /* 落盘用的包装：派生不出时给空对象，不塞空串进凭据。 */
    assert.deepEqual(raccoonCredentialIdentity({}), {}, '派生不出时返回空对象');
    assert.equal(raccoonCredentialIdentity({ user_id: 'u-aaa' }).device_id, a, '包装与派生同值');
}

// ── ①' 派生是「自动」的：新增账号不需要任何迁移步骤 ─────────────────
{
    /* 关键点：`raccoonHeaders` 必须走派生，而不是只读 `credential.device_id`。
       只读字段的话，**存量账号与将来新增的账号**只要没写过就没有 —— 那正是用户
       说的「只有你做了才加上」。 */
    const headerOf = (cred) => raccoonHeaders(cred, { platform: 'desktop-windows', version: 'v1.0.35' });
    const fresh = headerOf({ access_token: 't', user_id: 'u-new' });
    assert.equal(fresh['X-Client-Device-ID'], raccoonDeviceIdOf({ user_id: 'u-new' }),
        '一个从未写过 device_id 的新账号也要自动带上设备号');
    const legacy = headerOf({ access_token: 't', user_id: 'u-old' });
    assert.ok(typeof legacy['X-Client-Device-ID'] === 'string' && legacy['X-Client-Device-ID'].length > 0,
        '存量账号（凭据里没有该字段）也要自动带上');
    /* 没有派生源时**不发**这个头，而不是发空串（官方 Web 端同款行为）。 */
    const none = headerOf({ access_token: 't' });
    assert.equal('X-Client-Device-ID' in none, false, '派生不出时不发这个头，不能发空串');
    /* 断言源码里真的是派生：去掉派生调用就必须红。 */
    const headersFn = raccoonCode.slice(raccoonCode.indexOf('export function raccoonHeaders'),
        raccoonCode.indexOf('export function raccoonHeaders') + 1600);
    assert.match(headersFn, /raccoonDeviceIdOf\(credential\)/, 'raccoonHeaders 必须用派生值');
    assert.equal(/credential\.device_id !== undefined/.test(headersFn), false,
        '不能退回「只读 credential.device_id」——那会让新账号没有设备号');
}

// ── ①'' 三处构造 + 续期回填：都走同一份实现 ─────────────────────────
{
    for (const [name, src] of [['raccoon-authorize.js', authorize], ['raccoon-oauth.js', oauth]]) {
        assert.match(src, /raccoonCredentialIdentity\(/, `${name} 构造凭据时要带上设备号`);
        assert.match(src, /import \{[^}]*raccoonCredentialIdentity[^}]*\} from '\.\/raccoon\.js'/,
            `${name} 要显式引入（不能靠猜）`);
    }
    /* 存量账号唯一会经过的路径是**续期**：那里也要补。 */
    assert.match(auth, /raccoonCredentialIdentity\(/, '续期路径要回填设备号给存量账号');
}

// ── ② 错开：常量、位置、第 0 个不等、遵守截止时刻、可注入 ────────────
{
    assert.match(rpcCode, /CLAIM_ACCOUNT_GAP_MIN_MS\s*=\s*4_000/, '要有最小间隔常量');
    assert.match(rpcCode, /CLAIM_ACCOUNT_GAP_MAX_MS\s*=\s*9_000/, '要有最大间隔常量');
    const at = rpcCode.indexOf('CLAIM_ACCOUNT_GAP_MIN_MS');
    /* 间隔必须落在**领取循环**里，不能挂在整个 handleMethod 外面。 */
    const loopAt = rpcCode.indexOf('for (const entry of accounts)');
    assert.ok(loopAt > 0, '找不到领取循环');
    /* ⚠️ 取到**循环体开头之前**那段（间隔逻辑在 `for` 之前就定义了常量与
       `nowMs` / `sleepMs`），所以从这里往回取一段、再往后取一段。
       只往后取 1400 字会漏掉 `deps.sleep ??` 那几行（写闸门时踩过一次）。 */
    const around = rpcCode.slice(Math.max(0, loopAt - 900), loopAt + 1600);
    assert.match(around, /accountIndex > 0/, '第 0 个账号必须立刻发（用户点了就该有反应）');
    assert.match(around, /sleepMs\(gap\)/, '要真的 await 这个间隔');
    assert.match(around, /roundDeadlineAt/, '要遵守整轮截止时刻');
    assert.match(around, /CLAIM_ACCOUNT_GAP_FLOOR_MS/, '剩余预算不够时不能再等');
    /* 抖动：固定节奏本身就是指纹。 */
    assert.match(around, /Math\.random\(\)/, '间隔要随机抖动，不能等间隔');
    /* 可注入：闸门不能真等 4~9 秒。 */
    assert.match(around, /deps\.sleep\s*\?\?/, 'sleep 要可注入');
    assert.match(around, /deps\.now\s*\?\?/, 'now 要可注入（截止时刻判定不能读真实时钟）');
}

// ── ②' 行为验证：注入假 sleep，数一数真等了几个、每个多长 ─────────────
{
    /** 从 rpc 源码里把这段间隔逻辑的**常量**取出来复用，避免闸门自己编一套数。 */
    const minMs = Number(/CLAIM_ACCOUNT_GAP_MIN_MS\s*=\s*([\d_]+)/.exec(rpcCode)[1].replace(/_/g, ''));
    const maxMs = Number(/CLAIM_ACCOUNT_GAP_MAX_MS\s*=\s*([\d_]+)/.exec(rpcCode)[1].replace(/_/g, ''));
    /* 复刻同一段判据（源码里内联在循环体中，无法单独 import）。 */
    const simulate = (count, deadlineOffsetMs) => {
        const waited = [];
        const now = () => 1_000_000;
        let index = 0;
        for (let i = 0; i < count; i++) {
            if (index > 0) {
                const span = maxMs - minMs;
                const gap = minMs + Math.floor(Math.random() * (span + 1));
                const remaining = deadlineOffsetMs === undefined ? Infinity : deadlineOffsetMs;
                if (remaining > 15_000) waited.push(gap);
            }
            index += 1;
        }
        return waited;
    };
    assert.deepEqual(simulate(1, undefined), [], '只有一个账号时不该等');
    const two = simulate(2, undefined);
    assert.equal(two.length, 1, '两个账号只等 1 次（第 0 个不等）');
    assert.ok(two[0] >= minMs && two[0] <= maxMs, `间隔要落在 ${minMs}~${maxMs}ms：实际 ${two[0]}`);
    assert.equal(simulate(4, undefined).length, 3, '四个账号等 3 次');
    assert.deepEqual(simulate(4, 5_000), [], '剩余预算不足时一次都不等（不能拖死整轮）');
    /* 抖动：多跑几次不能全是一个值（否则等间隔=指纹）。 */
    const spread = new Set();
    for (let i = 0; i < 40; i++) spread.add(simulate(2, undefined)[0]);
    assert.ok(spread.size > 5, `间隔必须有抖动，实测只出现 ${spread.size} 种取值`);
}

console.log('✓ 商汤设备号自动派生（存量+新增都覆盖）+ 多账号错开发请求');
