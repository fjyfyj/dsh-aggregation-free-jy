// WB 国际版：面板上的「今日已到账」= 余额包自己算出来的今日发放合计。
// 运行：node tools/verify/wb-granted-today.mjs
//
// 2026-12-13 用户定案：「只要把今日领的加上就行，把没用的都删了吧。」
// ⇒ 本用例守的是**最终形态**：只有「今日到账合计」这一条腿，其余全部不许复活。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const IDX = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const ACT = readFileSync(new URL('../../lib/workbuddy-intl-activity.js', import.meta.url), 'utf8');
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const CODE = strip(IDX);
const HCODE = strip(HTML);

// ---- ① 后端：只产出「今日到账合计」 ----
{
    assert.match(CODE, /grantedTodayTotal/, '要有 grantedTodayTotal');
    const at = CODE.indexOf('const grantedTodayTotal = packages.reduce');
    assert.notEqual(at, -1, '找不到 grantedTodayTotal 的计算');
    const block = CODE.slice(at, at + 700);
    assert.match(block, /cycleStartTime/, '按发放时刻筛「今天」');
    assert.match(block, /todayLocal/, '按今天这个自然日');
    assert.match(block, /const total = Number\(p\?\.total\)/, '面额取包的总额');
    assert.match(CODE, /intlGrantedToday: Number\(bal\.grantedTodayTotal\)/, '要下发给前端');
}

// ---- ② 死代码：昨日活跃到账那条腿必须**已删干净** ----
{
    assert.doesNotMatch(CODE, /activeGrantToday/, 'activeGrantToday 已删（用户说「把没用的都删了」）');
    assert.doesNotMatch(CODE, /intlActivityArrived/, 'intlActivityArrived 已删');
    assert.doesNotMatch(CODE, /workBuddyIntlActivityToday/, '进程内那张「今天发没发」的表已删');
    assert.doesNotMatch(ACT, /activitySentOn|markActivitySent|workBuddyIntlActivityToday/,
        'activity 模块里的记账表与导出也一并删掉');
    assert.doesNotMatch(HCODE, /intlActivityArrived/, '前端也不再引用 arrived');
    assert.doesNotMatch(HCODE, /acc-intl-act|acc-arrived/, '独立小字与其样式已删');
}

// ---- ③ 前端：徽标与展开那行只显示「今日已到账 N 分」 ----
{
    assert.match(HCODE, /var g = Number\(a\.intlGrantedToday\)/, '徽标用 intlGrantedToday');
    assert.match(HCODE, /kel\.textContent = '今日已到账 '\+fmtPts\(g\)\+' 分'/, '展开那行只写今日到账');
    assert.doesNotMatch(HCODE, /含昨日活跃/, '不再区分来源（用户明确不要那些说明）');
    assert.doesNotMatch(HCODE, /今日对话已发出|今日对话未计入/, '不再显示「今日对话发没发」');
}

// ---- ④ 不得与签到重复计数 ----
{
    const at = CODE.indexOf('if (hasGranted && Number(shaped.clm) === 0)');
    assert.notEqual(at, -1, '缺「只在 clm===0 时补」的守卫');
    assert.doesNotMatch(CODE, /shaped\.clm = shaped\.clm \+/, '不许把两笔相加');
}

console.log('PASS 今日到账：只留合计一条腿 / 死代码已删 / 不与签到重复计数');
