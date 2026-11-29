// 「今天没有可领活动」的提示用例。运行：node tools/verify/claim-inactive-hint.mjs
//
// 守的是 2026-11-29 的报障：「Qoder 免费体验版每月只有两周能领，我有个账号怎么领不了」。
// 查明三处：
//   1. 后端对「无可领活动」只说一句「当前没有可领取的活动」，用户看不出为什么；
//   2. 后端其实把真实原因记进了明细的 `note`，但**没有**传到账号卡；
//   3. 账号卡写死成「该账号已停用 / 不在活动范围内」—— 与「不在领取窗口」不是一回事。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shapeAccount } from '../../lib/ui-shape.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const qoder = read('../../lib/qoder-credits.js');
const index = read('../../lib/index.js');
const html = read('../../lib/ui/zhishu.html').replace(/\/\*[\s\S]*?\*\//g, '');

// ---- 1) 后端文案必须解释「免费体验版每月两周」 ----
{
    assert.ok(qoder.includes('NO_CLAIMABLE_HINT'), '应存在 NO_CLAIMABLE_HINT');
    const hint = /const NO_CLAIMABLE_HINT = ([\s\S]*?);\n/.exec(qoder);
    assert.ok(hint !== null, 'NO_CLAIMABLE_HINT 应有定义');
    const text = hint[1];
    assert.match(text, /每月只有两周/, '必须说明免费体验版每月只有两周能领');
    assert.match(text, /属正常|正常/, '应说明这段时间领不到是正常现象');
    assert.match(text, /Qoder 官方客户端/, '应给出下一步（去官方客户端确认）');
    // 分支必须用这条常量，不能还留着那句光秃秃的原文
    assert.ok(!qoder.includes("message: '当前没有可领取的活动'"), '分支不得再用无解释的原文');
    assert.ok(qoder.includes("message: NO_CLAIMABLE_HINT"), '分支应改用 NO_CLAIMABLE_HINT');
}

// ---- 2) 具体原因（note）必须一路带到账号卡 ----
{
    assert.match(index, /note: newest && typeof rec\.note === 'string'/, 'claimsTodayByName 应带出 note');
    assert.match(index, /note: newest && typeof rec\.note === 'string' && rec\.note !== '' \? rec\.note : prev\.note/,
        'note 应取最新那条，缺省沿用上一条');

    // 形状层：有 note 才出 claimNote（不编空值）
    const base = { id: 'a1', nickname: 'acc', enabled: true, credentialRef: 'R' };
    const withNote = shapeAccount(base, {
        claimedByName: new Map([['acc', { amount: 0, done: false, status: 'inactive', note: '免费体验版每月只有两周能领' }]]),
    });
    assert.equal(withNote.claimStatus, 'inactive');
    assert.equal(withNote.claimNote, '免费体验版每月只有两周能领', 'claimNote 应透出到账号形状');

    const withoutNote = shapeAccount(base, {
        claimedByName: new Map([['acc', { amount: 0, done: false, status: 'inactive' }]]),
    });
    assert.equal('claimNote' in withoutNote, false, '没有 note 时不应凭空造一个字段');
}

// ---- 3) 账号卡改用真实原因，不再写死猜测 ----
{
    assert.ok(!html.includes('该账号已停用 / 不在活动范围内'), '账号卡不得再写死这句猜测');
    assert.ok(html.includes('a.claimNote'), '账号卡应读后端给的 claimNote');
    assert.ok(html.includes("claimEl.textContent='无可领'"), "inactive 的胶囊文案应为「无可领」");
    // claimNote 必须纳入转义/文本赋值路径（本处用 textContent，天然安全）
    const branch = /claimStatus==='inactive'\)\{([\s\S]*?)\n  \}else if/.exec(html);
    assert.ok(branch !== null, '应能找到 inactive 分支');
    assert.ok(branch[1].includes('textContent'), '应通过 textContent 赋值（避免把上报文案当 HTML）');
}

// ---- 4) 领取报告里 inactive 不叫「停用」 ----
{
    assert.ok(!/inactive:\['停用'/.test(html), "报告的 TONE 里 inactive 不得叫「停用」");
    assert.ok(/inactive:\['无可领'/.test(html), "报告的 TONE 里 inactive 应叫「无可领」");
}

console.log('PASS 无可领提示：说明两周窗口 / 真实原因透传到账号卡 / 不再写死猜测');