// 客户端 bundle 死代码报告（只读）。
// 用法：node tools/verify/dead-code.mjs [bundle] [--list] [--names=a,b] [--edges=name]
import { analyze } from './reachability.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--')) ?? '/root/workspace/dsh-providers-jy/lib/client/jet-hub.js';
const r = await analyze(file);
const deadLines = [...r.deadNames].reduce((sum, n) => sum + r.decls.get(n).lines, 0);
const total = r.lines.length;

console.log('文件:', r.file);
console.log('总行数:', total, '| 顶层声明:', r.decls.size, '| 根:', r.roots.size, '| 可达:', r.reachable.size, '| 不可达:', r.deadNames.size);
console.log('不可达声明合计', deadLines, '行（占全文 ' + ((deadLines * 100) / total).toFixed(1) + '%）');

for (const a of args) {
  if (a.startsWith('--names=')) {
    for (const n of a.slice(8).split(',').map((x) => x.trim()).filter(Boolean)) {
      if (!r.decls.has(n)) { console.log(n.padEnd(30), '未找到（可能不是顶层声明）'); continue; }
      const d = r.decls.get(n);
      console.log(n.padEnd(30), r.reachable.has(n) ? '可达  ' : '不可达', '| 行', d.line, '|', d.lines, '行 | 出边', r.edges.get(n)?.size ?? 0);
    }
  }
  if (a.startsWith('--edges=')) {
    const n = a.slice(8);
    console.log('出边', n, '->', [...(r.edges.get(n) ?? [])].sort().join(', '));
  }
}
if (args.includes('--list')) {
  console.log('根:', [...r.roots].join(', '));
  console.log('--- 不可达明细（按起始行）---');
  for (const name of [...r.deadNames].sort((a, b) => r.decls.get(a).line - r.decls.get(b).line)) {
    const d = r.decls.get(name);
    console.log(String(d.line).padStart(6), String(d.lines).padStart(5) + '行', String(d.kind).padEnd(8), name);
  }
}
