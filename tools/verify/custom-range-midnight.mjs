import assert from 'node:assert/strict';
// 巡查：自定义区间的 CUSTOM_OF 存的是下标，跨零点前移后会错位
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const block=blocks.find(b=>b.includes('__feedSeries'));
function makeDocument(){const byId=new Map();
 const el=()=>{let h='';const o={style:{setProperty(){},removeProperty(){},getPropertyValue:()=>''},dataset:{},textContent:'',className:'',children:[],
 classList:(()=>{const s=new Set();return{add:c=>s.add(c),remove:c=>s.delete(c),toggle:(c,on)=>on===undefined?(s.has(c)?s.delete(c):s.add(c)):(on?s.add(c):s.delete(c)),contains:c=>s.has(c)};})(),
 appendChild(c){this.children.push(c);return c;},insertBefore(){},remove(){},
 addEventListener(e,f){this.__l=this.__l||{};this.__l[e]=f;},removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],getAttribute:()=>null,setAttribute(){},
 getBoundingClientRect:()=>({left:0,width:0,top:0,height:0})};
 Object.defineProperty(o,'innerHTML',{get:()=>h,set:v=>{h=v;if(v==='')o.children.length=0;}});return o;};
 const chips=[...html.matchAll(/data-range="([^"]+)"/g)].map(m=>m[1]).map(k=>{const c=el();c.__k=k;c.getAttribute=n=>n==='data-range'?k:null;c.__onclick=null;c.addEventListener=(e,f)=>{if(e==='click')c.__onclick=f;};return c;});
 return {getElementById:id=>{if(!byId.has(id))byId.set(id,el());return byId.get(id);},querySelector:()=>null,querySelectorAll:s=>String(s).includes('rchip')?chips:[],createElement:()=>el(),body:el(),documentElement:el(),addEventListener(e,f){this.__l=this.__l||{};this.__l[e]=f;},removeEventListener(){}};}
let NOW = new Date(2027,0,1,23,50,0).getTime();
const RealDate=Date;
class FakeDate extends RealDate { constructor(...a){ if(a.length===0) super(NOW); else super(...a);} static now(){return NOW;} }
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
function seriesTo(endDate,n=90){const a=[];for(let i=n-1;i>=0;i--){const d=new Date(endDate);d.setDate(d.getDate()-i);
 a.push({date:ymd(d),usage:1000000,claim:100,credits:-50,localTokens:1000000,lanTokens:0,req:10});}return a;}
sandbox.__feedSeries(seriesTo(new RealDate(2027,0,1)));
sandbox.__setState('usage');
// 模拟选自定义区间：12/28 ~ 12/30（三天）
const from='2026-12-28', to='2026-12-30';
// 用界面钩子：直接设 input 值 + 触发 apply
const df=sandbox.document.getElementById('dFrom'), dt2=sandbox.document.getElementById('dTo');
df.value=from; dt2.value=to;
const applyBtn=sandbox.document.getElementById('dApply');
// 触发 dApply：选 12/28~12/30
applyBtn.__l.click();
const rt0 = sandbox.__rangeTotal('usage');
assert.equal(rt0.days, 3, '自定义区间应覆盖 3 天');
const label0 = sandbox.document.getElementById('heroLabel').innerHTML;
assert.match(label0, /12\/28/, '标题应写 12/28 起');

// 跨零点：CUSTOM_OF 存的是下标，必须跟着窗口平移
NOW = new RealDate(2027,0,2,0,5,0).getTime();
sandbox.__feedSeries(seriesTo(new RealDate(2027,0,2)));
const rt1 = sandbox.__rangeTotal('usage');
const label1 = sandbox.document.getElementById('heroLabel').innerHTML;
assert.equal(rt1.days, 3, '跨零点后自定义区间仍应是 3 天');
assert.equal(rt1.sum, rt0.sum, '跨零点后区间合计不该变（同一段日子）');
assert.equal(label1.replace(/<[^>]+>/g,''), label0.replace(/<[^>]+>/g,''), '跨零点后区间日期标签不能漂移');
console.log('custom-range-midnight ✓ 自定义区间跨零点后下标跟着平移，不漂移');
