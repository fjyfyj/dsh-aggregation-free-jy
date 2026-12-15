// 渠道列表循环里的「声明先于使用」（2026-12-06 真实事故）。
//
// 守的缺陷：`uiBridge.channels()` 的超时兜底分支读 `adapter.listAllModels()` 的同步缓存，
// 而 `const adapter` 只声明在更靠后的 `showAllModels` 旁边 ⇒ 走到兜底时 TDZ
// `ReferenceError: Cannot access 'adapter' before initialization` ⇒ 被每个渠道自己的
// `catch { models = []; }` 吞掉 ⇒ **兜底形同不存在，模型数反而被清成 0**，且完全静默。
//
// ⚠️ 这个文件当天已经栽过一次同类问题（1.6.5 的 `frozen` 声明在 `counts` 之后）。
//   外层每渠道 try/catch 的本意是「一个渠道坏了不拖垮整表」，代价就是这类**作用域错误
//   不会被任何一个渠道报出来** —— 所以只能靠静态断言把位置钉死。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');

// ── 1) 截出 channels() 的循环体（从 `async channels(options)` 到 `return out;`）──
const start = idx.indexOf('async channels(options) {');
assert.ok(start > 0, '要找到 uiBridge.channels()');
const end = idx.indexOf('return out.filter((x) => x !== undefined && x !== null);', start);
assert.ok(end > start, '要找到 channels() 的循环结束处');
const block = stripComments(idx.slice(start, end));

/**
 * 把注释**抹成空格**（保持字符下标不变，便于定位）。
 *
 * ⚠️ 必须抹：本文件里解释这条不变式的注释**自己就写着 `adapter`**
 *（「`adapter` 必须声明在……之前」），不抹的话「首次使用位置」会命中注释，
 * 断言永远报假红 —— 这条断言本身先栽在同一个坑里，正是要避免的那种事。
 */
function stripComments(source) {
  const out = source.split('');
  let i = 0;
  while (i < out.length) {
    const two = source.slice(i, i + 2);
    if (two === '/*') {
      const close = source.indexOf('*/', i + 2);
      const stop = close === -1 ? source.length : close + 2;
      for (let k = i; k < stop; k += 1) if (out[k] !== '\n') out[k] = ' ';
      i = stop;
      continue;
    }
    if (two === '//') {
      const close = source.indexOf('\n', i);
      const stop = close === -1 ? source.length : close;
      for (let k = i; k < stop; k += 1) out[k] = ' ';
      i = stop;
      continue;
    }
    i += 1;
  }
  return out.join('');
}

// ── 2) 逐个体检查「声明位置 < 首次使用位置」────────────────────────────────
//
// 只查 `const/let` 声明（var 提升到函数顶，不存在 TDZ），且只在**同一段**里比较：
// 这些标识符都声明在 `channelDefs.map(async (d, di) => {` 的回调体内。
/** 声明位置（`const|let X` 或解构里的 X）；找不到时抛错。 */
function declIndex(source, name) {
  const re = new RegExp(`(?:const|let)\\s+${name}\\s*[=;,)]`);
  const m = re.exec(source);
  assert.ok(m, `循环体里必须能找到 \`const/let ${name}\` 的声明`);
  return m.index;
}
/** 首次出现位置（排除声明本身那一处）。 */
function firstUse(source, name, declAt) {
  const re = new RegExp(`\\b${name}\\b`, 'g');
  let m;
  while ((m = re.exec(source)) !== null) {
    if (m.index !== declAt) return m.index;
  }
  return -1;
}

/**
 * 必需的被查标识符。
 *
 * - `adapter`：本次事故主角（兜底分支要用它）。
 * - `models` / `modelNames`：兜底分支往里 push，必须已初始化。
 *
 * ⚠️ 2026-12-12：**`showAllModels` 已整条删除**（「一键全关的渠道模型列表变 0」修复：
 * 全量目录现在无条件并进 `models`）。这条用例原先把它列为必需标识符，删掉后必然红 ——
 * 那不是回归，是判据过期。⇒ 从清单里移除，并新增一条断言：合并没有被重新加上条件。
 */
for (const name of ['models', 'modelNames', 'adapter']) {
  const declAt = declIndex(block, name);
  const useAt = firstUse(block, name, declAt);
  if (useAt === -1) continue;
  assert.ok(
    declAt < useAt,
    `${name} 必须先声明再使用：声明在 ${declAt}，首次使用在 ${useAt} —— `
    + '否则是 TDZ ReferenceError，会被每渠道 try/catch 静默吞掉',
  );
}

// ── 2b) 全量目录的合并不许再被条件包住（2026-12-12 用户实拍）─────────────
//
// 旧写法 `if (showAllModels && !models.includes(m.id))` 会让「被全部关闭」的渠道
// `models` 变空（宿主 `listModels` 按 disabledModels 过滤）⇒ 两个计数都是 0、
// 连重新打开的入口都没了（小力孩 45 个全关后实拍）。
{
    assert.doesNotMatch(block, /showAllModels/,
        'channels() 里不许再出现 showAllModels —— 全量目录必须无条件并进 models');
    assert.match(block, /if \(!models\.includes\(m\.id\)\) models\.push\(m\.id\)/,
        '全量目录必须无条件并进 models（`if (!models.includes(m.id)) models.push(m.id)`）');
}

// ── 3) 兜底分支真的还在（防止「修 TDZ」时把兜底一起删了）───────────────────
//
// 兜底的价值就是「超时也别让那一格变 0」，删掉它等于退回用户报障的那个版本。
assert.match(block, /withDisplayDeadline\(/, '展示路径必须仍套 withDisplayDeadline');
assert.match(block, /const cached = typeof adapter\?\.listAllModels === 'function'/, '超时必须有同步缓存兜底');
assert.match(block, /if \(Array\.isArray\(cached\)\) \{/, '兜底必须真的把缓存写进 models');

// ── 4) 行为复核：模拟「超时」分支，确认不会再抛 TDZ ──────────────────────────
//
// 用最小复现体跑一遍：把 `adapter` 声明在兜底之后 = 应抛 ReferenceError；
// 声明在前 = 应正常拿到缓存。这条保证上面第 2 节的静态断言不是空转。
{
  const run = (declFirst) => {
    const body = declFirst
      ? 'const adapter = { listAllModels: () => [{ id: "m1" }] }; let models = [];'
        + 'const listed = undefined; if (Array.isArray(listed)) {} else {'
        + 'const cached = typeof adapter?.listAllModels === "function" ? adapter.listAllModels() : undefined;'
        + 'if (Array.isArray(cached)) for (const m of cached) models.push(m.id); } return models;'
      : 'let models = []; const listed = undefined; if (Array.isArray(listed)) {} else {'
        + 'const cached = typeof adapter?.listAllModels === "function" ? adapter.listAllModels() : undefined;'
        + 'if (Array.isArray(cached)) for (const m of cached) models.push(m.id); }'
        + 'const adapter = { listAllModels: () => [{ id: "m1" }] }; return models;';
    // eslint-disable-next-line no-new-func
    return new Function(body)();
  };
  assert.deepEqual(run(true), ['m1'], '声明在前：兜底必须真的把缓存渲染出来（不是变 0）');
  assert.throws(() => run(false), /before initialization/, '声明在后：必须复现 TDZ，证明这条断言有效');
}

console.log('channels-tdz ✓');
