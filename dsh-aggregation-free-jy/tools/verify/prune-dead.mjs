// 按可达性结果删掉客户端 bundle 里的死声明（默认写到 .pruned.js，不动原文件）。
// 只删「整条语句里所有被声明的名字都不可达」的语句，并连带吞掉紧邻其上的注释/空行。
// 用法：node tools/verify/prune-dead.mjs [--dry] [--out=路径] [bundle]
import fs from 'node:fs';
import { analyze } from './reachability.mjs';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const outArg = args.find((a) => a.startsWith('--out='));
const file = args.find((a) => !a.startsWith('--')) ?? '/root/workspace/dsh-providers-jy/lib/client/jet-hub.js';
const out = outArg !== undefined ? outArg.slice(6) : file.replace(/\.js$/, '.pruned.js');

const r = await analyze(file);
const lines = r.lines;
const statements = [...r.decls.entries()].reduce((acc, [name, d]) => {
  const hit = acc.find((x) => x.start === d.start && x.end === d.end);
  if (hit !== undefined) hit.names.push(name);
  else acc.push({ start: d.start, end: d.end, names: [name], line: d.line, kind: d.kind });
  return acc;
}, []);

const toDelete = [];
const skipped = [];
for (const stmt of statements) {
  const dead = stmt.names.filter((n) => r.deadNames.has(n));
  if (dead.length === 0) continue;
  if (dead.length === stmt.names.length) toDelete.push({ startLine: stmt.line, endLine: stmt.line + r.decls.get(stmt.names[0]).lines - 1, names: stmt.names });
  else skipped.push({ line: stmt.line, dead, kept: stmt.names.filter((n) => !r.deadNames.has(n)) });
}
toDelete.sort((a, b) => a.startLine - b.startLine);

const isCommentOrBlank = (text) => /^\s*(\/\/|\/\*|\*|\*\/)/.test(text) || text.trim() === '';
const removed = new Set();
for (const item of toDelete) {
  let s = item.startLine;
  while (s - 1 >= 1 && isCommentOrBlank(lines[s - 2]) && !removed.has(s - 1)) s -= 1;
  item.startLine = s;
  for (let ln = s; ln <= item.endLine; ln += 1) removed.add(ln);
}
const kept = lines.filter((_, i) => !removed.has(i + 1));

console.log('文件:', file);
console.log('待删语句:', toDelete.length, '| 删除行数:', removed.size, '|', lines.length, '行 →', kept.length, '行（-' + ((removed.size * 100) / lines.length).toFixed(1) + '%）');
if (skipped.length > 0) console.log('⚠ 与活代码共用语句、跳过', skipped.length, '处:', JSON.stringify(skipped.slice(0, 5)));
if (dry) {
  for (const item of toDelete.slice(0, 10)) console.log(`  行 ${item.startLine}-${item.endLine}  ${item.names.join(', ')}`);
  process.exit(0);
}
fs.writeFileSync(out, kept.join('\n'));
console.log('已写出:', out);
