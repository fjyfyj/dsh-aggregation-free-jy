// 诊断时间线折叠（用户 2026-12-08 要求：「诊断那里如果有相同的，也折叠成抽屉」）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const el=()=>({style:{},dataset:{},innerHTML:'',textContent:'',className:'',children:[],classList:{add(){},remove(){},toggle(){},contains:()=>false},appendChild(c){this.children.push(c);return c},addEventListener(){},removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],getAttribute:()=>null,setAttribute(){}});
const byId=new Map();
const sb={console,Date,Math,JSON,Number,String,Array,Object,Map,Set,RegExp,parseInt,parseFloat,isFinite,isNaN,
  setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},requestAnimationFrame:()=>0,performance:{now:()=>0},
  document:{getElementById:id=>{if(!byId.has(id))byId.set(id,el());return byId.get(id)},querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>el(),body:el(),documentElement:el(),addEventListener(){},removeEventListener(){}}};
sb.window=sb; sb.globalThis=sb; sb.addEventListener=()=>{}; sb.removeEventListener=()=>{}; sb.dispatchEvent=()=>true;
sb.location={href:'',hostname:'127.0.0.1',origin:''}; sb.navigator={userAgent:'node'}; sb.toast=()=>{};
sb.DSH_API={base:'',deviceKey:'',timeout:1000}; sb.dshCall=()=>Promise.resolve({});
vm.createContext(sb);
const blk=blocks.find(b=>b.includes('rdRender'));
assert.ok(blk,'找不到诊断面板块');
vm.runInContext(blk,sb,{timeout:5000});

const mk=(ts, attempts, outcome='completed')=>({startedAt:ts,durationMs:1000,outcome,model:'combo:test',
  attempts:attempts.map((a,i)=>({seq:i+1,total:attempts.length,provider:a[0],model:a[1],result:a[2],waitedMs:500,error:a[3]||null,switchedTo:null}))});

sb.ROUTES=[{id:'combo:test',name:'测试链路'}];
sb.RD={ci:0,tab:'trace',data:{ok:true,cooldowns:[],trace:[],now:Date.now()}};
const render=()=>{ sb.rdRender(); return String(sb.document.getElementById('rdBody').innerHTML||''); };

// ① 5 轮「一次就成功」⇒ 折成一张卡
{
  const tr=[]; for(let i=0;i<5;i++) tr.push(mk(Date.now()-i*60000,[['raccoon','sn-deepseek','ok']]));
  sb.RD.data.trace=tr; const out=render();
  assert.match(out,/dt-fold/,'连续成功必须折叠');
  assert.match(out,/5 次连续一次成功/,'要说清是几次');
  assert.equal((out.match(/<details/g)||[]).length,1,'只应有一个折叠卡');
}

// ② 中间有一轮失败换渠道 ⇒ 折叠断开
{
  const tr=[
    mk(Date.now(),[['raccoon','sn','ok']]),
    mk(Date.now()-60000,[['raccoon','sn','ok']]),
    mk(Date.now()-120000,[['raccoon','sn','fail','boom'],['trae','m','ok']]),
    mk(Date.now()-180000,[['raccoon','sn','ok']]),
    mk(Date.now()-240000,[['raccoon','sn','ok']]),
  ];
  sb.RD.data.trace=tr; const out=render();
  assert.equal((out.match(/2 次连续一次成功/g)||[]).length,2,'前后两段各折一张');
  assert.match(out,/boom/,'失败那轮必须单独列出、原因可见');
}

// ③ 全失败 ⇒ 不折
{
  sb.RD.data.trace=[
    mk(Date.now(),[['a','m','fail','x'],['b','m','fail','y']],'exhausted'),
    mk(Date.now()-60000,[['a','m','fail','z']],'exhausted'),
  ];
  assert.doesNotMatch(render(),/次连续一次成功/,'全失败的轮次不得折叠');
}

// ④ 不同候选交替 ⇒ 不折
{
  sb.RD.data.trace=[ mk(Date.now(),[['a','m','ok']]), mk(Date.now()-60000,[['b','m','ok']]) ];
  assert.doesNotMatch(render(),/次连续一次成功/,'换了候选就不该折');
}

// ⑤ 边界
{
  for(const [n,label] of [[0,'空'],[1,'单轮'],[25,'25 轮']]){
    const tr=[]; for(let i=0;i<n;i++) tr.push(mk(Date.now()-i*60000,[['a','m','ok']]));
    sb.RD.data.trace=tr; const out=render();
    if(n===0) assert.match(out,/还没有派发记录/,'空态要说明');
    if(n===1) assert.doesNotMatch(out,/dt-fold/,label+'不该折');
    if(n===25) assert.match(out,/20 次连续一次成功/,'超过 20 轮按 20 折');
  }
}
// ⑥ 清空记录必须先确认（用户 2026-12-08 要求）
{
  /**
   * 这个按钮清的是**服务端环形缓冲**，不可撤销。原本一点就执行 ⇒ 误触就丢掉
   * 刚排障的那批时间线。断言它必须走 `askConfirm`（本文件既有约 4 处用它做
   * 不可逆操作确认），且真正发请求只发生在确认回调里。
   */
  let asked = null;
  let called = 0;
  sb.askConfirm = (title, sub, ok) => { asked = { title, sub, ok }; };
  sb.RD.data = { ok: true, cooldowns: [], trace: [mk(Date.now(), [['a','m','ok']])] };
  sb.dshCall = () => { called++; return Promise.resolve({}); };
  sb.toast = () => {};

  sb.rdClear();
  assert.ok(asked, '清空必须弹确认框，不能直接执行');
  assert.match(String(asked.title), /清空/, '确认框标题要说清是清空');
  assert.match(String(asked.sub), /不能撤销|不可撤销/, '必须写明不可撤销');
  assert.equal(called, 0, '**确认之前绝不能已经发出清空请求**');

  /* 确认之后才真的清。 */
  await asked.ok();
  assert.equal(called, 1, '点确认后才发请求');
}

console.log('✓ 诊断时间线折叠：连续成功折叠 / 失败断开 / 换渠道不折 / 上限 20 / 清空需确认');
