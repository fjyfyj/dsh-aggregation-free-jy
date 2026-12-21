// 「import 一个 lib 模块不得改动用户数据」（2026-12-21 三轮排查实锤事故）。
//
// ## 事故
//
// 做「把 lib/ 下 339 个模块全部 import 一遍看有没有运行时错误」的冒烟检查时，
// `migrate-ofm-accounts.js` 是**裸调 `main()`** 的 —— import 它 = 立刻执行一次
// 真实的 OFM 账号迁移：给当前账号池写进 12 个迁移账号、改写 `.credentials.yaml`。
// 靠它自己留的 `.bak-迁移前-*` 才恢复回来。
//
// ## 这条闸门守什么
//
// ① 用**只读快照**跑一遍「import 全部 lib 模块」，前后比对数据目录的文件指纹；
// ② 指纹有任何变化 ⇒ 有模块在 import 时写盘，直接红；
// ③ 顺带验证全部模块可 import（能抓到模块级 TDZ / 缺失导出这类只在运行时暴露的问题）。
//
// ⚠️ 必须在**一次性 DSH_HOME** 下跑：拿真实 home 跑它就等于拿用户数据做实验。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fileURLToPath } from 'node:url';
const LIB = fileURLToPath(new URL('../../lib/', import.meta.url));

// 一次性 home：所有模块若写盘，只会落在这里
const HOME = mkdtempSync(join(tmpdir(), 'fjy-import-guard-'));
const STATE = join(HOME, 'dsh-aggregation-free-jy');
mkdirSync(STATE, { recursive: true });
process.env.DSH_HOME = HOME;
process.env.DSH_JET_HUB_STATE_DIR = STATE;
process.env.DSH_AGGREGATION_FREE_JY_STATE_DIR = STATE;
process.env.HOME = HOME;

/** 对 home 下所有文件做指纹（路径 + 大小 + 内容）。 */
function snapshot() {
  const rows = [];
  const walk = (dir) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      try {
        const st = statSync(full);
        rows.push(`${full}:${String(st.size)}:${createHash('sha1').update(readFileSync(full)).digest('hex')}`);
      }
      catch { /* 读不到就跳过 */ }
    }
  };
  walk(HOME);
  return rows.sort().join('\n');
}

const before = snapshot();

const modules = readdirSync(LIB).filter((name) => name.endsWith('.js'));
const failures = [];
for (const name of modules) {
  try {
    await import(new URL(name, `file://${LIB.endsWith('/') ? LIB : LIB + '/'}`).href);
  }
  catch (error) {
    // 缺宿主依赖（@deepseek-ai/*）在仓库目录下是预期的，不算失败；
    // 其余错误（TDZ / 语法 / 缺失导出）必须红。
    const message = String(error?.message ?? error);
    if (/Cannot find package '@deepseek-ai\//u.test(message)) continue;
    failures.push(`${name}: ${message.slice(0, 120)}`);
  }
}

const after = snapshot();
assert.deepEqual(failures, [], `这些模块 import 时报错：\n  ${failures.join('\n  ')}`);
assert.equal(after, before,
  'import lib/ 下的模块改动了 DSH_HOME —— 有模块在 import 时写盘（破坏性副作用）');

// 收尾：写一个标记，确认 home 本身可写（否则上面的「没变」毫无意义）
writeFileSync(join(HOME, '.probe'), 'ok');
assert.equal(snapshot() === before, false, 'home 不可写，本闸门无效');

console.log(`✓ import 副作用：${String(modules.length)} 个模块全部 import 通过且未写盘`);
