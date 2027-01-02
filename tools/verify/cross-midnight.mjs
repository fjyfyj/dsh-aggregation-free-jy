// 跨零点回归：页面加载后过了零点，接口多返回「今天」一天时必须能接住。
// 2027-01-02 巡查发现：days 是加载时建的固定 90 天窗口，新一天落不进去被整段丢弃。
// 2027-01-02 巡查：页面加载后过了零点，接口多返回一天时必须能接住（days 要跟着前移）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const block=blocks.find(b=>b.includes('__feedSeries'));
function makeDocument(){const byId=new Map();
 const el=()=>{let h='';const o={style:{setProperty(){},removeProperty(){},getPropertyValue:()=>''},dataset:{},textContent:'',className:'',children:[],
 classList:(()=>{const s=new Set();return{add:c=>s.add(c),remove:c=>s.delete(c),toggle:(c,on)=>on===undefined?(s.has(c)?s.delete(c):s.add(c)):(on?s.add(c):s.delete(c)),contains:c=>s.has(c)};})(),
 appendChild(c){this.children.push(c);return c;},insertBefore(){},remove(){},
 addEventListener(){},removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],getAttribute:()=>null,setAttribute(){},
 getBoundingClientRect:()=>({left:0,width:0,top:0,height:0})};
 Object.defineProperty(o,'innerHTML',{get:()=>h,set:v=>{h=v;if(v==='')o.children.length=0;}});return o;};
 const chips=[...html.matchAll(/data-range="([^"]+)"/g)].map(m=>m[1]).map(k=>{const c=el();c.__k=k;c.getAttribute=n=>n==='data-range'?k:null;c.__onclick=null;c.addEventListener=(e,f)=>{if(e==='click')c.__onclick=f;};return c;});
 return {getElementById:id=>{if(!byId.has(id))byId.set(id,el());return byId.get(id);},querySelector:()=>null,querySelectorAll:s=>String(s).includes('rchip')?chips:[],createElement:()=>el(),body:el(),documentElement:el(),addEventListener(){},removeEventListener(){}};}

let NOW = new Date(2027,0,1,23,50,0).getTime();
const RealDate = Date;
class FakeDate extends RealDate {
  constructor(...a){ if(a.length===0) super(NOW); else super(...a); }
  static now(){ return NOW; }
}
const sandbox={console,Date:FakeDate,Math,JSON,Number,String,Array,Object,Map,Set,RegExp,parseInt,parseFloat,isFinite,isNaN,Promise,
 setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,clearInterval:()=>{},requestAnimationFrame:()=>0,performance:{now:()=>0},document:makeDocument()};
sandbox.window=sandbox;sandbox.globalThis=sandbox;sandbox.addEventListener=()=>{};sandbox.removeEventListener=()=>{};
sandbox.location={href:'',hostname:'127.0.0.1',origin:'http://127.0.0.1'};sandbox.navigator={userAgent:'node'};
sandbox.DSH_API={base:'',deviceKey:''};sandbox.API_LIVE=()=>false;sandbox.dshCall=()=>Promise.resolve({});sandbox.toast=()=>{};
sandbox.fmtTok=v=>String(v);sandbox.ks=v=>String(v);sandbox.money=v=>String(v);sandbox.short=sandbox.ks;sandbox.pad=n=>n;
sandbox.channelNameOf=id=>id;sandbox.modelNameOf=id=>id;sandbox.paintBadge=()=>{};sandbox.creditTierOf=()=>'mid';
sandbox.pickBadge=()=>({t:'',e:''});sandbox.usageTierOf=()=>'idle';
vm.createContext(sandbox);vm.runInContext(block,sandbox,{timeout:8000});
Object.assign(sandbox.POOL,{todayUsage:777,todayClaimed:55,remainCredits:1234,localUsage:777,lanUsage:0,todayReqs:1,localReqs:1,lanReqs:0,usageLimit:0,accountCount:0,totalCredits:0,streakDays:0,autoClaimAt:'',lastUsageAt:0});

const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function seriesTo(endDate, n=90){
  const a=[];
  for(let i=n-1;i>=0;i--){const d=new Date(endDate); d.setDate(d.getDate()-i);
    a.push({date:ymd(d), usage:1000000, claim:100, credits:-50, localTokens:1000000, lanTokens:0, req:10});}
  return a;
}
// 1/1 加载，灌到 1/1 的 90 天
sandbox.__feedSeries(seriesTo(new RealDate(2027,0,1)));
assert.equal(sandbox.__rangeTotal('usage').isMulti, true, '加载后应是多天区间');

// 时钟走到 1/2，接口返回含 1/2 的数据（多一天，最后一天数值设为 2M 便于识别）
NOW = new RealDate(2027,0,2,0,5,0).getTime();
const s2 = seriesTo(new RealDate(2027,0,2));
s2[s2.length-1].usage = 2000000;
sandbox.__feedSeries(s2);

const lastDay = sandbox.__rangeTotal('usage').b;
const xAxis = sandbox.document.getElementById('xAxis').children;
assert.equal(xAxis[xAxis.length-1].textContent, '1/2', '最后一天必须是新的一天 1/2');
sandbox.__pickDay(lastDay);
assert.equal(sandbox.__viewOf('usage'), 2000000, '新一天的数据必须灌得进去（2M）');

// 选中某一天后再跨零点：选中日必须跟着窗口平移（否则标签写旧日、数字换成新日）
sandbox.__pickDay(lastDay - 1);                       /* 选 1/1，值 1000000 */
assert.equal(sandbox.__viewOf('usage'), 1000000, '选中的 1/1 值应是 1000000');
NOW = new RealDate(2027,0,3,0,5,0).getTime();         /* 再过一天到 1/3 */
const s3 = seriesTo(new RealDate(2027,0,3));
s3[s3.length-1].usage = 4000000;                      /* 1/3 = 4M */
s3[s3.length-2].usage = 5000000;                      /* 1/2 = 5M */
sandbox.__feedSeries(s3);
assert.equal(sandbox.__viewOf('usage'), 1000000, '选中的 1/1 跨零点后仍是 1/1（1000000）');
assert.match(sandbox.document.getElementById('heroLabel').innerHTML, /1 月 1 日/, '标题仍应是 1 月 1 日');
// 选着某天（selDay 非空）跨零点：窗口前移后柱状图/x 轴刻度必须重建，选中柱高亮保留
{
  NOW = new RealDate(2027,0,4,0,5,0).getTime();
  const s4 = seriesTo(new RealDate(2027,0,4));
  s4[s4.length-1].usage = 9000000;
  sandbox.__feedSeries(s4);
  const x2 = sandbox.document.getElementById('xAxis').children;
  assert.equal(x2[x2.length-1].textContent, '1/4', '选日后跨零点，x 轴刻度也要跟到 1/4');
  const bars2 = sandbox.document.getElementById('bars');
  const selIdx = [];
  for (let i = 0; i < bars2.children.length; i += 1) {
    if (bars2.children[i].classList.contains('sel')) selIdx.push(i);
  }
  assert.equal(selIdx.length, 1, '重建后必须仍有一个选中柱高亮');
  assert.equal(sandbox.__viewOf('usage'), 1000000, '选中的 1/1 仍读到 1000000');
}
console.log('cross-midnight ✓ 页面跨零点后窗口自动前移，新一天数据不丢，选中日不错位，选日时刻度也重建');
