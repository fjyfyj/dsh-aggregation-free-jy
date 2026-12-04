import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// ── 肖恩余额折算（用户 2026-12-04 定案）
//
// 上游报文实测：`quota === permanentQuota + dailyQuota` 对每个号逐字成立，
// 而 `dailyQuota` 只在网页端登录时才刷新（插件侧读到的是发放额，不随消耗下降）。
// ⇒ 唯一可信的数字是 `permanentQuota`。
//
// 这组用例钉三件事：
//   ① `total` 必须取 `permanentQuota`，不是 `quota`；
//   ② 只拆出**一个**桶（`daily` 承载、`permanent` 留 0），否则面板显示成
//      「每日 1600 + 永久 39」——正是用户报的错形态；
//   ③ `bucketKind:'left'` 与前端「剩余」标签必须同时存在。

const me = { quota: 1639, permanentQuota: 39, dailyQuota: 1600, isVip: false };
let calls = [];

globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push(u);
    if (u.endsWith('/api/auth/login')) {
        return {
            status: 200,
            headers: new Headers({ 'set-cookie': 'auth_token=tok123; Path=/; HttpOnly' }),
            json: async () => ({ success: true }),
        };
    }
    if (u.endsWith('/api/auth/me')) {
        return { status: 200, headers: new Headers(), json: async () => ({ success: true, data: me }) };
    }
    throw new Error('意外的请求 ' + u);
};

const { fetchToterBalanceDetailed } = await import('../../lib/toter-credits.js');
const out = await fetchToterBalanceDetailed({ username: 'u', password: 'p' });
assert.ok(out.balance !== null, '应读到余额：' + out.error);
const b = out.balance;

// ① 真实剩余 = permanentQuota
assert.equal(b.total, 39, 'total 必须取 permanentQuota（39），不能取上游 quota（1639）');
assert.notEqual(b.total, 1639, '不得再把虚高的 quota 当余额');

// ② 只拆一个桶
assert.equal(b.permanent, 0, 'permanent 必须留 0，否则面板会拆出「永久」第二个桶');
assert.equal(b.daily, 39, 'daily 承载唯一那个桶，数值与 total 一致');

// ③ 标签与到期
assert.equal(b.bucketKind, 'left', '必须下发 bucketKind=left 让前端写「剩余」');
assert.equal(b.grantedDaily, 1600, '发放额仍要单独留一份，供「今日已领」展示');
assert.equal(b.upstreamQuota, 1639, '上游 quota 要带出来，便于排障对照');

// 全部为 0 的号：总额 0 而不是虚高
me.quota = 1600;
me.permanentQuota = 0;
me.dailyQuota = 1600;
const zero = await fetchToterBalanceDetailed({ username: 'u', password: 'p' });
assert.equal(zero.balance.total, 0, 'permanentQuota=0 时总额必须是 0（这种号调不动，最低 50）');

// 前端必须认识 left 这个桶标签，否则会显示成「积分」
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
assert.match(html, /BUCKET_KIND=\{[^}]*left:'剩余'/, 'BUCKET_KIND 必须补 left:"剩余"');

// 后端必须把 bucketKind 透进桶（否则只改了数字、标签仍是「每日」）
const index = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
assert.match(index, /balance\?\.bucketKind === 'left'/, 'buildAccountBalanceRecord 必须识别 bucketKind');

console.log('toter-balance-left ✓ 剩余=永久额度 / 单桶 / 标签「剩余」/ 0 值不被虚高');