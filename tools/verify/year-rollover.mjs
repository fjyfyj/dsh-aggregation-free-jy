// 跨年回归：days 数组不能依赖「当年 1 月 1 日」
// 2027-01-01 用户报障：跨年后 days 只剩 1 天 ⇒ 柱状图 1 根、区间全失效
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const block=blocks.find(b=>b.includes('__feedSeries'));

function makeDocument(){const byId=new Map();
 const el=()=>{let h='';const o={style:{setProperty(){},removeProperty(){},getPropertyValue:()=>''},dataset:{},textContent:'',className:'',children:[],
 classList:(()=>{const s=new Set();return{add:c=>s.add(c),remove:c=>s.delete(c),toggle:(c,on)=>on===undefined?(s.has(c)?s.delete(c):s.add(c)):(on?s.add(c):s.delete(c)),contains:c=>s.has(c)};})(),
 appendChild(c){this.children.push(c);return c;},insertBefore(){},remove(){},
 addEventListener(){},removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],getAttribute:()=>null,setAttribute(){},
 getBoundingClientRect:()=>({left:0,width:0,top:0,height:0})};
 Object.defineProperty(o,'innerHTML',{get:()=>h,set:v=>{h=v;if(v==='')o.children.length=0;}});return o;};
 return {getElementById:id=>{if(!byId.has(id))byId.set(id,el());return byId.get(id);},querySelector:()=>null,querySelectorAll:()=>[],
 createElement:()=>el(),body:el(),documentElement:el(),addEventListener(){},removeEventListener(){}};}

function boot(fakeNow) {
  const sandbox={console,Date,Math,JSON,Number,String,Array,Object,Map,Set,RegExp,parseInt,parseFloat,isFinite,isNaN,Promise,
    setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,clearInterval:()=>{},requestAnimationFrame:()=>0,
    performance:{now:()=>0},document:makeDocument()};
  sandbox.window=sandbox;sandbox.globalThis=sandbox;sandbox.addEventListener=()=>{};sandbox.removeEventListener=()=>{};
  sandbox.location={href:'',hostname:'127.0.0.1',origin:'http://127.0.0.1'};sandbox.navigator={userAgent:'node'};
  sandbox.DSH_API={base:'',deviceKey:''};sandbox.API_LIVE=()=>false;sandbox.dshCall=()=>Promise.resolve({});sandbox.toast=()=>{};
  sandbox.fmtTok=v=>String(v);sandbox.ks=v=>String(v);sandbox.money=v=>String(v);sandbox.short=sandbox.ks;sandbox.pad=n=>n;
  sandbox.channelNameOf=id=>id;sandbox.modelNameOf=id=>id;sandbox.paintBadge=()=>{};sandbox.creditTierOf=()=>'mid';
  sandbox.pickBadge=()=>({t:'',e:''});sandbox.usageTierOf=()=>'idle';
  vm.createContext(sandbox);
  // 用 vm 里注入的 Date 模拟跨年后的一天
  const RealDate = Date;
  sandbox.Date = class extends RealDate {
    constructor(...a){ if(a.length===0) super(fakeNow); else super(...a); }
    static now(){ return fakeNow; }
  };
  vm.runInContext(block,sandbox,{timeout:8000});
  Object.assign(sandbox.POOL,{todayUsage:777,todayClaimed:55,remainCredits:1234,localUsage:777,lanUsage:0,todayReqs:1,localReqs:1,lanReqs:0,usageLimit:0,accountCount:0,totalCredits:0,streakDays:0,autoClaimAt:'',lastUsageAt:0});
  return sandbox;
}

const cases = [
  ['2027-01-01 (跨年当天)', new Date(2027,0,1,10,0,0).getTime()],
  ['2026-12-31 (年末)', new Date(2026,11,31,10,0,0).getTime()],
  ['2027-03-15 (跨年后 2 月)', new Date(2027,2,15,10,0,0).getTime()],
  ['2026-06-15 (年中)', new Date(2026,5,15,10,0,0).getTime()],
];

for (const [label, ts] of cases) {
  const w = boot(ts);
  const d0 = new Date(ts); d0.setHours(0,0,0,0);
  const series=[];
  for(let i=89;i>=0;i--){const d=new Date(d0);d.setDate(d.getDate()-i);
    series.push({date:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,
      usage:1000000,claim:100,credits:-50,localTokens:1000000,lanTokens:0,req:10});}
  w.__feedSeries(series);
  const rt7 = w.__rangeTotal('usage');
  console.log(`${label}: rangeTotal(7)=days ${rt7.days}, sum ${(rt7.sum/1e6).toFixed(1)}M | bars=${w.document.getElementById('bars').children.length} | 7日 viewOf=${w.__viewOf('usage')}`);
  assert.equal(rt7.days, 7, `${label}: 近 7 日必须覆盖 7 天`);
}
// ⚠️ 变异守卫：把 days 改回「从当年 1 月 1 日构建」，跨年当天必须失败
{
  const src = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
  assert.ok(/new Date\(today\.getTime\(\)-89\*86400000\)/.test(src),
    'days 必须固定构建 90 天窗口，不能依赖「当年 1 月 1 日」');
  assert.ok(!/getFullYear\(\),0,1\)/.test(src), '不得再有从年初开始构建 days 的写法');
}
// 窗口必须正好 90 天（与后端 /stats/series?sinceDays=90 对齐；曾因 `>` 少一天）
{
  const w = boot(new Date(2027, 0, 2, 10, 0, 0).getTime());
  // 通过 rangeTotal 暴露的窗口长度间接断言：近 30 日区间 b - a + 1 应等于 30
  w.__feedSeries([]);
  const rt = w.__rangeTotal('usage');
  // 默认 range 是 7；改 30 验证窗口足够
  w.__clickRange('30');
  const rt30 = w.__rangeTotal('usage');
  assert.equal(rt30.days, 30, `近 30 日应覆盖 30 天（实际 ${rt30.days}）`);
  const n = (() => {
    const src = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
    return /d>=new Date\(today\.getTime\(\)-89\*86400000\)/.test(src);
  })();
  assert.ok(n, 'days 窗口必须含 90 天（用 >= 而不是 >）');
}
console.log('year-rollover ✓ 跨年前后 days 窗口都是 90 天，区间不失效');
