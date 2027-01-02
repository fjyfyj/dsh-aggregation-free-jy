// 详情页跨零点：DS 是加载时建的固定 90 天窗口，接口多返回一天时必须接住。
// 2027-01-02 巡查发现：__feedRecords 找不到日期 → di<0 → 整天的明细静默丢弃。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
function makeDocument(){const byId=new Map();
 const el=()=>{const cls=new Set();let h='';const o={style:{}, dataset:{}, textContent:'', className:'',
   children:[], classList:{add:c=>cls.add(c), remove:c=>cls.delete(c), toggle:(c,on)=>on===undefined?(cls.has(c)?cls.delete(c):cls.add(c)):(on?cls.add(c):cls.delete(c)), contains:c=>cls.has(c)},
   appendChild(c){this.children.push(c);return c;}, remove(){}, addEventListener(e,f){this.__l=this.__l||{};this.__l[e]=f;}, removeEventListener(){},
   querySelector:()=>null, querySelectorAll:()=>[], getAttribute:()=>null, setAttribute(){}, insertAdjacentHTML(){}};
   Object.defineProperty(o,'innerHTML',{get:()=>h,set:v=>{h=v;if(v==='')o.children.length=0;}});
   return o;};
 const chipKeys=[...html.matchAll(/data-dr="([^"]+)"/g)].map(m=>m[1]);
 const chips=chipKeys.map(k=>{const c=el();c.__attrs={'data-dr':k};
   c.getAttribute=(n)=>c.__attrs[n];return c;});
 return {getElementById:id=>{if(!byId.has(id))byId.set(id,el());return byId.get(id);},
   querySelector:()=>null,
   querySelectorAll:(sel)=>String(sel).includes('#dtRange')?chips:[],
   createElement:()=>el(), body:el(), documentElement:el(),
   addEventListener(){}, removeEventListener(){}};}
let NOW=new Date(2027,0,1,23,50,0).getTime();
const RealDate=Date;
class FakeDate extends RealDate { constructor(...a){ if(a.length===0) super(NOW); else super(...a);} static now(){return NOW;} }
const sandbox={console,Date:FakeDate,Math,JSON,Number,String,Array,Object,Map,Set,RegExp,parseInt,parseFloat,isFinite,isNaN,Promise,
 setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,clearInterval:()=>{},requestAnimationFrame:()=>0,performance:{now:()=>0},document:makeDocument()};
sandbox.window=sandbox;sandbox.globalThis=sandbox;sandbox.addEventListener=()=>{};sandbox.removeEventListener=()=>{};
sandbox.dispatchEvent=()=>true;
sandbox.location={href:'',hostname:'127.0.0.1',origin:'http://127.0.0.1'};sandbox.navigator={userAgent:'node'};
sandbox.DSH_API={base:'',deviceKey:''};sandbox.dshCall=()=>Promise.resolve({});
sandbox.POOL={todayUsage:0,localUsage:0,lanUsage:0,todayReqs:0,localReqs:0,lanReqs:0,usageLimit:0,accountCount:0,remainCredits:0,todayClaimed:0,streakDays:0};
sandbox.CHANNELS=[];sandbox.API_LIVE=()=>true;sandbox.toast=()=>{};
sandbox.fmtTok=v=>String(v);sandbox.ks=v=>String(Math.round(Number(v)||0));sandbox.fmtPts=sandbox.ks;
sandbox.avgFmt=sandbox.fmtTok;sandbox.short=sandbox.fmtTok;sandbox.fmtAmt=sandbox.ks;
sandbox.unitOf=()=>'pts';sandbox.unitLabel=()=>'积分';sandbox.UNIT_SUFFIX={pts:'',tok:'',money:''};
vm.createContext(sandbox);
for (const code of blocks) { if (code.includes('__feedRecords')) vm.runInContext(code, sandbox, {timeout:5000}); }
if (sandbox.__feedRoutes) sandbox.__feedRoutes([{id:'combo:x',name:'X',on:true}], null);

// 1/1 灌 1/1 记录
sandbox.__feedRecords('usage', [{date:'2027-01-01', records:[{ts:NOW, kind:'usage', channel:'xlh', model:'m', req:1, tk:111, net:'direct'}]}]);
sandbox.__setDetailRange(1, 'usage');
assert.ok(/1 月 1 日/.test(sandbox.document.getElementById('dtList').innerHTML), '1/1 应显示 1 月 1 日');

// 跨零点到 1/2，接口多返回 1/2 的记录
NOW=new Date(2027,0,2,0,5,0).getTime();
sandbox.__feedRecords('usage', [{date:'2027-01-02', records:[{ts:NOW, kind:'usage', channel:'xlh', model:'m', req:1, tk:222, net:'direct'}]}]);
sandbox.__setDetailRange(1, 'usage');
const h=sandbox.document.getElementById('dtList').innerHTML;
assert.ok(/1 月 2 日/.test(h), `跨零点后应显示 1 月 2 日（实际 ${h.slice(0,80)}）`);
const sum=sandbox.document.getElementById('dtSum').innerHTML;
assert.ok(/222/.test(sum), `合计应是 222 tokens（实际 ${sum}）`);
// 自定义区间也必须跟着平移：只把 CUS 置 null 会让 DR 停在 'custom'、
// fromIdx 返回 NaN ⇒ 筛选整体失效（区间外记录漏进来）。2027-01-02 巡查发现。
//
// ⚠️ 必须用**全新沙箱**：上面几组已经把 DS 推到 1/2，再喂 1/2 不会触发 shiftDS，
//    等于压根没测到这条路径（第一版就是这样假绿的，变异验证当场抓到）。
{
  let NOW2 = new RealDate(2027, 0, 1, 23, 50, 0).getTime();
  class FakeDate2 extends RealDate {
    constructor(...a) { if (a.length === 0) super(NOW2); else super(...a); }
    static now() { return NOW2; }
  }
  const sb = {
    console, Date: FakeDate2, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
    parseInt, parseFloat, isFinite, isNaN, Promise,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: () => 0, performance: { now: () => 0 }, document: makeDocument(),
  };
  sb.window = sb; sb.globalThis = sb;
  sb.addEventListener = () => {}; sb.removeEventListener = () => {};
  sb.dispatchEvent = () => true;
  sb.location = { href: '', hostname: '127.0.0.1', origin: 'http://127.0.0.1' };
  sb.navigator = { userAgent: 'node' };
  sb.DSH_API = { base: '', deviceKey: '' };
  sb.dshCall = () => Promise.resolve({});
  sb.POOL = {};
  sb.CHANNELS = []; sb.API_LIVE = () => true; sb.toast = () => {};
  sb.fmtTok = (v) => String(v); sb.ks = (v) => String(Math.round(Number(v) || 0)); sb.fmtPts = sb.ks;
  sb.avgFmt = sb.fmtTok; sb.short = sb.fmtTok; sb.fmtAmt = sb.ks;
  sb.unitOf = () => 'pts'; sb.unitLabel = () => '积分'; sb.UNIT_SUFFIX = { pts: '', tok: '', money: '' };
  vm.createContext(sb);
  for (const code of blocks) { if (code.includes('__feedRecords')) vm.runInContext(code, sb, { timeout: 5000 }); }
  const D = sb.document;
  const feed = (date, tk) => sb.__feedRecords('usage', [{ date, records: [
    { ts: NOW2, kind: 'usage', channel: 'xlh', model: 'm', req: 1, tk, net: 'direct' }] }]);
  const sum = () => D.getElementById('dtSum').innerHTML.replace(/<[^>]+>/g, '');

  feed('2026-12-21', 111);
  sb.__setDetailRange(1, 'usage');
  D.getElementById('cusF').value = '2026-12-20';
  D.getElementById('cusT').value = '2026-12-26';
  D.getElementById('cusGo').__l.click();
  assert.ok(/111/.test(sum()), `自定义区间内那条记录应可见（实际 ${sum()}）`);

  // 跨到 1/2 ⇒ 窗口前移一天（这一步必须真的发生，否则测不到 CUS 平移）
  NOW2 = new RealDate(2027, 0, 2, 0, 5, 0).getTime();
  feed('2027-01-02', 999);
  assert.ok(!/999/.test(sum()), `自定义区间外的记录不得漏进来（实际 ${sum()}）`);
  // 再跨一天，确认连续前移也稳
  NOW2 = new RealDate(2027, 0, 3, 0, 5, 0).getTime();
  feed('2027-01-03', 888);
  assert.ok(!/888/.test(sum()), `连续跨零点后区间外的记录仍不得漏进来（实际 ${sum()}）`);
}
// 自定义区间整段滑出窗口 ⇒ DR 回「今日」，chip 高亮与标签必须一起复位
// （只复位 DR 会让 chip 亮着旧区间、列表却是今日，2027-01-02 巡查发现）。
{
  let NOW3 = new RealDate(2027, 0, 1, 23, 50, 0).getTime();
  class FakeDate3 extends RealDate {
    constructor(...a) { if (a.length === 0) super(NOW3); else super(...a); }
    static now() { return NOW3; }
  }
  const sb = {
    console, Date: FakeDate3, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
    parseInt, parseFloat, isFinite, isNaN, Promise,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: () => 0, performance: { now: () => 0 }, document: makeDocument(),
  };
  sb.window = sb; sb.globalThis = sb;
  sb.addEventListener = () => {}; sb.removeEventListener = () => {};
  sb.dispatchEvent = () => true;
  sb.location = { href: '', hostname: '127.0.0.1', origin: 'http://127.0.0.1' };
  sb.navigator = { userAgent: 'node' };
  sb.DSH_API = { base: '', deviceKey: '' };
  sb.dshCall = () => Promise.resolve({});
  sb.POOL = {};
  sb.CHANNELS = []; sb.API_LIVE = () => true; sb.toast = () => {};
  sb.fmtTok = (v) => String(v); sb.ks = (v) => String(Math.round(Number(v) || 0)); sb.fmtPts = sb.ks;
  sb.avgFmt = sb.fmtTok; sb.short = sb.fmtTok; sb.fmtAmt = sb.ks;
  sb.unitOf = () => 'pts'; sb.unitLabel = () => '积分'; sb.UNIT_SUFFIX = { pts: '', tok: '', money: '' };
  vm.createContext(sb);
  for (const code of blocks) { if (code.includes('__feedRecords')) vm.runInContext(code, sb, { timeout: 5000 }); }
  const D = sb.document;
  const feed3 = (date, tk) => sb.__feedRecords('usage', [{ date, records: [
    { ts: NOW3, kind: 'usage', channel: 'xlh', model: 'm', req: 1, tk, net: 'direct' }] }]);
  const activeChips = () => D.querySelectorAll('#dtRange .rchip')
    .filter((c) => c.classList.contains('active')).map((c) => c.getAttribute('data-dr')).join(',');

  sb.__setDetailRange(1, 'usage');
  // 窗口是 2026-10-04..2027-01-01 ⇒ 选最老端，保证能被滑出
  D.getElementById('cusF').value = '2026-10-05';
  D.getElementById('cusT').value = '2026-10-08';
  D.getElementById('cusGo').__l.click();
  assert.equal(activeChips(), 'custom', `选自定义后 chip 应是 custom（实际 ${activeChips()}）`);
  assert.match(D.getElementById('dtCustomLbl').textContent, /10\/5/, '应当显示所选区间');

  // 前移 10 天 ⇒ 整段滑出窗口
  NOW3 = new RealDate(2027, 0, 11, 0, 5, 0).getTime();
  feed3('2027-01-11', 888);
  assert.equal(activeChips(), '1', `区间滑出后 chip 应回「今日」（实际 ${activeChips()}）`);
  assert.equal(D.getElementById('dtCustomLbl').textContent, '自定义', '区间滑出后自定义 chip 的文字要复位');
}
console.log('detail-cross-midnight ✓ 详情页跨零点后窗口前移，新一天明细不丢，自定义区间不失效，滑出后 chip 复位');
