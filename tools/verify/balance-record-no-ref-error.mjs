// 「删代码块」不许留下未声明的标识符（2026-12-13 真实事故）。
// 运行：node tools/verify/balance-record-no-ref-error.mjs
//
// 事故：做「只保留今日到账合计」的清理时，把 `const limit = Number(balance?.limit);`
// 一并删掉了，而下面 `...(Number.isFinite(limit) ? { quotaLimit: limit } : {})` 还在用它
// ⇒ `buildAccountBalanceRecord` 一执行就抛 `ReferenceError: limit is not defined`
// ⇒ **每个渠道的余额记录都建不出来** ⇒ 面板所有渠道积分全是空、
//   「刷新」直接报「统计有问题」（用户 2026-12-13 报障）。
//
// 本用例把那个函数体**真跑一遍**：它引用的每个自由变量都必须有声明。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');

/** 取出 `buildAccountBalanceRecord` 的函数体（到下一个顶层 `const` 为止）。 */
function bodyOf(name) {
    const at = SRC.indexOf(`const ${name} = (`);
    assert.notEqual(at, -1, `找不到 ${name}`);
    const end = SRC.indexOf('\n    const ', at + 10);
    assert.notEqual(end, -1, `找不到 ${name} 的结尾`);
    return SRC.slice(at, end);
}

const body = bodyOf('buildAccountBalanceRecord');

// ---- 1) **真跑一遍**（最能说明问题：删掉一个声明就会在这里抛 ReferenceError） ----
{
    // 用 `new Function` 把这段函数体变成可调用对象，喂一个最小 balance。
    const fnSrc = body
        .replace(/^const buildAccountBalanceRecord = \(balance\) => \{/, 'const balance = _balance;')
        /* 去掉最后那个 `};` 的收尾 `}`（保留 `;` 会让 new Function 语法错）。 */
        .replace(/\}\s*;\s*$/, '')
        .trim();
    /* formatDay：注入一个等价实现（UTC+8）——它来自 `ui-shape.js`，在本仓直接 import
       会一路引到宿主依赖（ERR_MODULE_NOT_FOUND），故这里用等价实现。 */
    const formatDay = (ts) => {
        const t = new Date(Number(ts) + 8 * 3600 * 1000);
        const p = (v) => String(v).padStart(2, '0');
        return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
    };
    /* ⚠️ 体内自己就 `const packages = …` / `const buckets = …`，所以**不能**再从外面传同名形参。
       ⇒ 只把 `balance` 与 `formatDay` 作为形参注入（这两个体内没有同名声明），
          其余值都靠 `balance` 里的字段算出来。 */
    // eslint-disable-next-line no-new-func
    const fn = new Function('_balance', 'formatDay', fnSrc);
    const out = fn(
        {
            total: 100, limit: 50, used: 10,
            packages: [{ name: 'pkg', remaining: 100, total: 100, cycleStartTime: formatDay(Date.now()) + ' 00:00:00' }],
        },
        formatDay,
    );
    assert.equal(out.pts, 100, 'pts 要有值');
    assert.equal(out.quotaLimit, 50, 'quotaLimit 要透出（少 limit 声明时这里会直接抛）');
    assert.equal(out.quotaUsed, 10, 'quotaUsed 要透出');
    assert.equal(out.grantedTodayTotal, 100, '今日发放合计 = 100（那个包的 face）');
}

// ---- 2) 关键：limit / used 必须**各自有声明** ----
{
    assert.match(body, /const limit = Number\(balance\?\.limit\)/, 'limit 必须声明（少这一行 → 全渠道积分空）');
    assert.match(body, /const used = Number\(balance\?\.used\)/, 'used 必须声明');
    assert.match(body, /Number\.isFinite\(limit\)/, 'limit 要被用');
    assert.match(body, /Number\.isFinite\(used\)/, 'used 要被用');
}

console.log('PASS 余额记录：无未声明标识符 / limit 与 used 各有声明 / 真跑一遍不抛');
