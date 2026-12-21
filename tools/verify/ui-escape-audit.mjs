// UI 转义审计（2026-12-21 三轮排查）：外部输入拼进 HTML / onclick 必须转义。
//
// ## 背景
//
// 这份页面里大量用 `innerHTML = '<div>' + 变量 + '</div>'` 拼字符串，而相当一部分变量
// 来自**外部**：上游渠道的模型 ID、用户在渠道侧起的昵称、上游报错文案。
// 实测修过三处未转义（账号回执昵称、模型清单、链路成员 onclick），都属真注入面。
//
// ## 这条闸门守什么
//
// 只查**能静态判定**的两类高危模式，不追求覆盖全部动态拼接（那要做真正的解析器）：
//
// ① `innerHTML` 里直接拼 `x.name` / `x.nickname` / `x.msg` 这类明确外部字段；
// ② `onclick="…' + 变量 + '…"`（JS 字符串上下文里直接拼变量，HTML 转义管不住）。
//
// ⚠️ 白名单式的闸门有天然上限：它挡的是**这次的三种写法**，不是所有注入。
//    真正的兜底是「新写拼接时默认先想这条数据从哪来」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const FILE = new URL('../../lib/ui/zhishu.html', import.meta.url).pathname;
const html = readFileSync(FILE, 'utf-8');
const lines = html.split('\n');

const problems = [];

// ① innerHTML 里直接拼明确的外部字段
const EXTERNAL_FIELDS = /\+\s*[a-zA-Z_$][\w$]*\.(name|nickname|msg|message|reason|detail|title)\s*\+/u;
for (let i = 0; i < lines.length; i += 1) {
  const line = lines[i] ?? '';
  if (!/innerHTML/u.test(line)) continue;
  if (/__esc|JSON\.stringify/u.test(line)) continue;
  if (EXTERNAL_FIELDS.test(line)) problems.push(`L${String(i + 1)} innerHTML 拼外部字段未转义: ${line.trim().slice(0, 110)}`);
}

// ② onclick 的 JS 字符串上下文里直接拼变量
for (let i = 0; i < lines.length; i += 1) {
  const line = lines[i] ?? '';
  if (!/onclick="/u.test(line)) continue;
  if (/__esc|JSON\.stringify/u.test(line)) continue;
  // `'…'+ var +'…'` 或 `\'+var+\'`
  if (/onclick="[^"]*'\+[^+]*\+\s*[a-zA-Z_$][\w$.]*\s*\+/u.test(line) || /onclick="[^"]*\\'\+[^+]*\+\s*[a-zA-Z_$]/u.test(line)) {
    problems.push(`L${String(i + 1)} onclick 拼变量未走 JSON.stringify: ${line.trim().slice(0, 110)}`);
  }
}

assert.deepEqual(problems, [], `UI 里仍有未转义的外部输入拼接：\n  ${problems.join('\n  ')}`);

// ③ 转义函数必须真的能拦住注入（不只是存在）
const escDef = html.match(/window\.__esc = window\.__esc \|\| function[\s\S]*?\n\};/u);
assert.ok(escDef !== null, '找不到 window.__esc 定义');
const make = new Function('window', `${escDef[0]}; return window.__esc;`);
const esc = make({});
const danger = `<img src=x onerror=alert(1)>"'`;
const out = esc(danger);
assert.ok(!out.includes('<'), '__esc 没有转义 <');
assert.ok(!out.includes('"'), '__esc 没有转义双引号');
assert.ok(!out.includes("'"), '__esc 没有转义单引号');

console.log('✓ UI 转义审计：无未转义的外部输入拼接，__esc 可拦住注入');
