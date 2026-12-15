// 「账号卡片里的到期日」与「折叠态那行的到期日」必须说同一批积分。
// 运行：node tools/verify/bucket-expiry-consistency.mjs
//
// 守的是 2026-12-11 报障：
//   「有些渠道的对，有些渠道的不对，就比如那个刚改那个国际版的，它账号卡里面
//     明明是显示 1 月多到期的 30 积分，但是它在外面那个卡，它却显示 12 月 25 号到期。」
//
// 根因：`bucketSplit` 求和 / 取最近到期日时**不看金额**。而「已用完但仍在有效期内」
// 的包（`remaining: 0` + `deductionEndTime` 还在）会把它自己的到期日塞进 `next`。
// 展开态的桶列表本来就把 0 过滤掉了 ⇒ 两处说法对不上。
//
// 判据（唯一一份）：**0 额度的批次既不算金额，也不算到期**。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const HTML = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 从页面里抠出 `window.bucketSplit=function(a,c){…};` 整段（到第一处行首 `};`）。 */
function extractBucketSplit(html) {
    const start = html.indexOf('window.bucketSplit=function(a,c){');
    assert.notEqual(start, -1, '页面里找不到 window.bucketSplit —— 函数被改名或删了？');
    const end = html.indexOf('\n};', start);
    assert.notEqual(end, -1, '找不到 window.bucketSplit 的结尾');
    return html.slice(start, end + 3);
}

/** 在沙箱里跑一段 bucketSplit 源码，返回结果。`accBuckets` 用给定的桶列表直接返回。 */
function runBucketSplit(src, buckets, channel = {}) {
    const sandbox = { window: {} };
    sandbox.window.accBuckets = () => buckets;
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    assert.equal(typeof sandbox.window.bucketSplit, 'function', '抠出来的源码没有定义 window.bucketSplit');
    return sandbox.window.bucketSplit({ pts: 0 }, channel);
}

const SRC = extractBucketSplit(HTML);

// ---- 1) 用户实拍的形态：30 积分到期在 1 月，另有一个 0 积分旧包到期在 12/25 ----
{
    const buckets = [
        { amount: 30, until: '2027-01-20', kind: 'act' },
        { amount: 0, until: '2026-12-25', kind: 'act' },
    ];
    const sp = runBucketSplit(SRC, buckets);
    assert.equal(sp.exp, 30, `到期桶应只汇总 30，实际 ${sp.exp}`);
    assert.equal(sp.next, '2027-01-20',
        `折叠态那行必须显示 30 积分自己的到期日（2027-01-20），实际 ${sp.next} —— `
        + '这是用户报的「外面显示 12/25、里面显示 1 月」');
    assert.equal(sp.perm, 0);
}

// ---- 2) 全零批次不该把 next 变成一个「什么都没有」的日期 ----
{
    const sp = runBucketSplit(SRC, [
        { amount: 0, until: '2026-12-25', kind: 'act' },
        { amount: 0, until: '2027-03-01', kind: 'act' },
    ]);
    assert.equal(sp.exp, 0, '没有正额度时到期合计必须是 0（否则会渲染「含 0 积分 · xx 到期」）');
    assert.equal(sp.next, null, '没有正额度时不该有到期日');
}

// ---- 3) 正常多桶：永久 + 两个到期桶，next 取**有额度的**最早那个 ----
{
    const sp = runBucketSplit(SRC, [
        { amount: 100, until: null, kind: 'perm' },
        { amount: 40, until: '2027-02-01', kind: 'act' },
        { amount: 20, until: '2027-01-15', kind: 'act' },
        { amount: 0, until: '2026-12-20', kind: 'act' },
    ]);
    assert.equal(sp.perm, 100);
    assert.equal(sp.exp, 60);
    assert.equal(sp.next, '2027-01-15', `next 应是有额度的最早到期日，实际 ${sp.next}`);
}

// ---- 4) 反向控制：把判据去掉（旧实现），第 1 组必须红 ----
{
    const OLD = `
window.bucketSplit=function(a,c){
  var bs=window.accBuckets(a,c), perm=0, exp=0, next=null;
  bs.forEach(function(b){
    if(!b.until){ perm += b.amount; }
    else { exp += b.amount; if(!next || b.until<next) next=b.until; }
  });
  return {perm:perm, exp:exp, next:next, list:bs};
};`;
    const old = runBucketSplit(OLD, [
        { amount: 30, until: '2027-01-20', kind: 'act' },
        { amount: 0, until: '2026-12-25', kind: 'act' },
    ]);
    assert.equal(old.next, '2026-12-25',
        '反向控制失效：旧实现本应取到 2026-12-25（0 积分那个包），拿不到说明样本不对');
}

// ---- 5) 展示层的 0 过滤必须还在（两处口径要一致，不能只修一边） ----
{
    assert.match(HTML, /var shown=sp\.list\.filter\(function\(b\)\{ return Number\(b\.amount\)>0; \}\);/,
        '展开态桶列表的「0 不显示」过滤被删了 —— 那会让两处又对不上');
}

console.log('PASS 到期日口径一致：0 额度批次不算金额也不算到期 / 折叠与展开同一批积分 / 反向控制可红');