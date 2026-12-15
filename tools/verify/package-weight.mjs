// 发布包的体积与内容白名单（2026-12-10 用户报障：「1.9.3 为什么忽然加了这么多内存」）。
//
// 用户说的「内存」是**插件包体积**：1.9.2 = 4.31MB → 1.9.3 = 4.91MB（+597KB）。
// 原因不是 1.9.3 的功能（它只加了 9.6KB 的 `call-log.js`），而是
// **从 1.9.3 起用手敲 tar 打包，把 `tools/` 整个塞了进去**（105 个校验脚本，解压 2.2MB），
// 而 `package.json` 的 `files` 白名单本来就不含 `tools` —— 手动 tar 绕过了白名单。
//
// 这条闸门守两件事：
//   1. `tools/` 不进包（相对仓库，装进用户机器只是白占空间，`lib/` 里零引用）；
//   2. 包体积不失控（超过阈值直接红，逼人先解释再看）。
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = new URL('../../', import.meta.url);
const repo = new URL(root).pathname.replace(/\/$/, '');
const repoDir = repo.replace(/\/tools\/?$/, '');
const projDir = repoDir.endsWith('dsh-providers-jy') ? repoDir : join(repoDir, 'dsh-providers-jy');

// ① 打包脚本必须存在，且显式排除 tools
{
    const packPath = join(projDir, 'tools', 'pack.sh');
    assert.ok(existsSync(packPath), '必须有 tools/pack.sh（统一打包入口，防止手敲 tar 绕过白名单）');
    const sh = readFileSync(packPath, 'utf8');
    assert.match(sh, /--exclude='tools'/, 'pack.sh 必须显式排除 tools');
    assert.match(sh, /--exclude='node_modules'/, 'pack.sh 必须排除 node_modules');
}

// ② package.json 的 files 白名单不许把 tools 写进去
{
    const pkg = JSON.parse(readFileSync(join(projDir, 'package.json'), 'utf8'));
    const files = Array.isArray(pkg.files) ? pkg.files : [];
    assert.ok(!files.some((f) => String(f).startsWith('tools')),
        'package.json 的 files 不该包含 tools（那是开发脚本，安装后不加载）');
}

// ③ 真打一次，断言体积与内容（不落盘到用户目录，打进临时文件后立即删除）
{
    const out = join('/tmp', `pkg-weight-probe-${process.pid}.tgz`);
    execFileSync('bash', [join(projDir, 'tools', 'pack.sh'), '/tmp'], { stdio: 'ignore' });
    const produced = join('/tmp', `dsh-aggregation-free-jy-${JSON.parse(readFileSync(join(projDir, 'package.json'), 'utf8')).version}.tgz`);
    assert.ok(existsSync(produced), `打包脚本没产出 ${produced}`);
    const size = statSync(produced).size;
    try { if (existsSync(out)) { /* noop */ } } catch { /* ignore */ }

    /* 阈值：2.1.1 实测 4.37MB。给 10% 余量；超过就说明有东西被误打进去了。 */
    assert.ok(size < 4.9 * 1024 * 1024,
        `包体积 ${(size / 1024 / 1024).toFixed(2)}MB 超过 4.9MB —— 检查是否有目录被误打进包`);

    /* 内容：不许出现 package/tools/ */
    const list = execFileSync('tar', ['tzf', produced], { encoding: 'utf8' });
    assert.ok(!list.split('\n').some((l) => l.startsWith('package/tools/')),
        '包内不许有 tools/ —— 105 个校验脚本会让包大 600KB');
    assert.ok(list.split('\n').some((l) => l.startsWith('package/lib/index.js')),
        '包内必须有 lib/index.js');

    /* 清理探针产物（不留垃圾） */
    try { execFileSync('rm', ['-f', produced]); } catch { /* ignore */ }
}

console.log('✓ 包体积：tools 不进包 / 白名单不含 tools / 实测 <4.9MB');
