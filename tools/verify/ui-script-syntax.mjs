// zhishu.html 里每个 <script> 块必须能被 new Function 解析。
// ⚠️ 这条防的是我 2027-01-02 亲手造成的一次真实损坏：压注释时把一个多行注释的
//    `/*` 开头删掉，后半截裸在代码里 —— 文件仍「看起来正常」，但 vm 一执行就
//    SyntaxError: Invalid or unexpected token，整页脚本全挂。
//    当时是新加的 UI 闸门偶然抓到的，不该靠运气。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
assert.ok(blocks.length >= 5, `应切出多个 script 块（实际 ${blocks.length}）`);
for (let i = 0; i < blocks.length; i += 1) {
  const code = blocks[i];
  if (code.trim() === '') continue;
  try {
    // eslint-disable-next-line no-new-func
    new Function(code);
  } catch (error) {
    const at = error && error.message ? error.message : String(error);
    assert.fail(`第 ${i + 1} 个 script 块语法错误（整页脚本会全挂）：${at}`);
  }
}
console.log(`ui-script-syntax ✓ zhishu.html 的 ${blocks.length} 个 script 块全部可解析`);
