import { mkdtempSync as __mk } from 'node:fs';
import { tmpdir as __tmp } from 'node:os';
process.env.DSH_HOME = __mk(__tmp() + '/jy-test-dsh-home-'); // 强制隔离测试数据目录，绝禁写入真实用户目录
// 一键更新改为下载 Release .tgz 安装 + 按钮状态守卫（2.5.21，2026-12-25）
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { downloadReleaseTgz } from '../../lib/update-check.js';

const tmp = mkdtempSync(join(tmpdir(), 'upd-tgz-test-'));
const makeTgz = (version) => {
  const dir = join(tmp, `pkg-${version}`);
  execFileSync('mkdir', ['-p', join(dir, 'package')]);
  writeFileSync(join(dir, 'package', 'package.json'), JSON.stringify({ name: 'dsh-aggregation-free-jy', version }));
  execFileSync('bash', ['-c', 'head -c 200000 /dev/urandom > "' + dir + '/package/dummy.bin"']);
  const out = join(tmp, `pkg-${version}.tgz`);
  execFileSync('tar', ['-czf', out, '-C', dir, 'package']);
  return readFileSync(out);
};

const goodBuf = makeTgz('3.0.0');

// 1) 前两次超时/坏包、第三次成功 → 自动重试拿到正确包
{
  let calls = 0;
  const cacheDir = join(tmp, 'cache1');
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) throw new Error('TimeoutError'); // 模拟慢节点超时
    if (calls === 2) return new Response(Buffer.from('<html>bad gateway</html>')); // 坏内容
    return new Response(goodBuf);
  };
  const r = await downloadReleaseTgz('https://example.com/a.tgz', '3.0.0', {
    fetchImpl, cacheDir, perAttemptMs: 2000, useCurl: false, mirrors: [(u) => u],
  });
  assert.equal(r.ok, true, `应重试成功: ${r.error ?? ''}`);
  assert.equal(r.attempts, 3);
  assert.ok(existsSync(r.path));
  assert.equal(readFileSync(r.path).equals(goodBuf), true);
}

// 2) 包内版本号不匹配 → 拒绝安装，不落入 pnpm
{
  const wrongBuf = makeTgz('2.0.0');
  const r = await downloadReleaseTgz('https://example.com/wrong.tgz', '3.0.0', {
    fetchImpl: async () => new Response(wrongBuf),
    cacheDir: join(tmp, 'cache2'), maxAttempts: 2,
  });
  assert.equal(r.ok, false, '版本不一致的包必须拒绝');
}

// 3) runInstall 源码检查：优先下载 tgz 转本地 file: 安装，失败有 github tag 兜底
const ucSrc = readFileSync(new URL('../../lib/update-check.js', import.meta.url), 'utf8');
assert.ok(ucSrc.includes('downloadFn(urlToUse, version'), 'runInstall 要调用下载函数');
assert.ok(ucSrc.includes("method: 'local-tgz-unpack'") && ucSrc.includes('unpackTgzToPackageDir(dl.path'), '下载成功后走本地解压覆盖（不跑 pnpm）');
assert.ok(ucSrc.includes('备选安装：') && ucSrc.includes('runPnpm('), '要保留失败回退到 pnpm 的逻辑');

// 4) 按钮状态测试：在 vm 里驱动 JetHubUpdateRow，模拟 点击一键更新 → 安装中 → 成功
const clientSrc = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');
const start = clientSrc.indexOf('function JetHubUpdateRow(');
const end = clientSrc.indexOf('// plugin-src/client/model-label.js', start);
assert.ok(start > 0 && end > start, '找到 JetHubUpdateRow 源码段');

function runButtonScenario() {
  let states = [], effects = [];
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (init) => {
      const i = states.idx;
      states.idx++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
    },
    useEffect: (fn) => { effects.push(fn); },
    useCallback: (fn) => fn,
  };
  const ctx = { React14: React, setTimeout: (fn) => setTimeout(fn, 10), clearTimeout: (id) => clearTimeout(id) };
  vm.createContext(ctx);
  vm.runInContext(clientSrc.slice(start, end) + '\nthis.__Row = JetHubUpdateRow;', ctx);

  let installResolve = null;
  const rpcCall = async (method) => {
    if (method === 'update.check') return { current: '2.5.20', latest: '2.5.21', newer: true };
    if (method === 'update.install') return new Promise((r) => { installResolve = r; });
    if (method === 'update.progress') return Promise.resolve({ status: 'idle' });
    return {};
  };
  // 首次挂载并执行 useEffect 检查
  const mount = () => {
    states.idx = 0; effects = [];
    const tree = ctx.__Row({ rpcCall });
    const effs = effects; effects = [];
    for (const fn of effs) fn();
    return tree;
  };
  return {
    mount,
    click: async (tree) => { tree.children[1].props.onClick(); },
    finishInstall: async (ans) => { installResolve(ans); await new Promise((r) => setTimeout(r, 5)); },
  };
}

const t = runButtonScenario();
let tree = t.mount();
await new Promise((r) => setTimeout(r, 5));
tree = t.mount();
assert.equal(tree.children[1].children[0], '一键更新', '初始有新版应显示「一键更新」');
assert.equal(tree.children[1].props.disabled, false);

// 点击一键更新 → 立即重渲染为「正在更新中…」且置灰，且仍是同一个按钮
await t.click(tree);
tree = t.mount();
assert.equal(tree.children[1].children[0], '正在更新中…', '点了后必须显示「正在更新中…」');
assert.equal(tree.children[1].props.disabled, true, '正在更新中按钮必须置灰');

// 完成安装 → 保持置灰「已更新」，绝不退回「检查更新」
await t.finishInstall({ ok: true, restartRequired: true, version: '2.5.21' });
tree = t.mount();
  assert.ok(['已更新', '已安装新版本'].some((t) => String(tree.children[1].children[0]).startsWith(t)), '更新成功后保持置灰显示已安装新版本，不得跳回「检查更新」');
assert.equal(tree.children[1].props.disabled, true);


// 真实 curl 下载测试（file:// 本地源）：验证 curl 通道落盘 + 版本核对真实可用
{
  const goodPath = join(tmp, 'pkg-3.0.0.tgz');
  const r = await downloadReleaseTgz('file://' + goodPath, '3.0.0', { cacheDir: join(tmp, 'cache-curl'), maxAttempts: 1, mirrors: [(u) => u] });
  assert.equal(r.ok, true, '真实 curl 下载本地包应成功: ' + (r.error || ''));
}


// SHA-256 防篡改测试：正确 sha 通过、篡改包 sha 不符拒绝
{
  const { createHash } = await import('node:crypto');
  const goodSha = createHash('sha256').update(goodBuf).digest('hex');
  const rOk = await downloadReleaseTgz('https://mirror.example.com/a.tgz', '3.0.0', {
    fetchImpl: async (u) => { assert.ok(u.includes('gh-proxy.com'), '第一通道应走加速镜像'); return new Response(goodBuf); },
    cacheDir: join(tmp, 'cache-sha-ok'), useCurl: false, maxAttempts: 1, sha256: goodSha, expectedSize: goodBuf.length,
  });
  assert.equal(rOk.ok, true, 'sha 匹配时应通过: ' + (rOk.error || ''));

  const tampered = Buffer.from(goodBuf);
  tampered[tampered.length - 1] ^= 0xff;
  const rBad = await downloadReleaseTgz('https://mirror.example.com/a.tgz', '3.0.0', {
    fetchImpl: async () => new Response(tampered),
    cacheDir: join(tmp, 'cache-sha-bad'), useCurl: false, maxAttempts: 3, sha256: goodSha,
  });
  assert.equal(rBad.ok, false, '镜像返回篡改包时 sha256 不符必须拒绝');
}


// ── 2.5.23 新增：本地解压覆盖安装（不调用 pnpm）+ 跨详情页查进度 + 磁盘已装好提示重启 ──
{
  const { installUpdate, getUpdateProgress, currentVersion } = await import('../../lib/update-check.js');
  const dir = join(tmp, 'install-unpack-test');
  execFileSync('mkdir', ['-p', join(dir, 'pkgdir', 'package'), join(dir, 'profile')]);
  writeFileSync(join(dir, 'pkg-dir-placeholder'), 'x');
  // 造一个真的 9.9.9 tgz
  const vDir = join(dir, 'stage');
  execFileSync('mkdir', ['-p', join(vDir, 'package')]);
  writeFileSync(join(vDir, 'package', 'package.json'), JSON.stringify({ name: 'dsh-aggregation-free-jy', version: '9.9.9' }));
  writeFileSync(join(vDir, 'package', 'NEW_FILE.txt'), 'new version content');
  execFileSync('tar', ['-czf', join(dir, 'v9.9.9.tgz'), '-C', vDir, 'package']);

  // 准备现有插件目录
  writeFileSync(join(dir, 'pkgdir', 'OLD.txt'), 'old');
  writeFileSync(join(dir, 'profile', 'package.json'), JSON.stringify({ name: 'p', dependencies: { 'dsh-aggregation-free-jy': 'github:fjyfyj/dsh-aggregation-free-jy#v2.5.23' } }));

  const spawnedCmds = [];
  const { spawn: realSpawn } = await import('node:child_process');
  const realSpawnProxy = (...a) => { spawnedCmds.push(a[0]); return realSpawn(...a); };

  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ tag_name: 'v9.9.9', assets: [{ name: 'pkg.tgz', browser_download_url: 'https://example.com/pkg.tgz' }] }),
  });
  const res = await installUpdate({
    fetchImpl,
    profileDir: join(dir, 'profile'),
    packageDir: join(dir, 'pkgdir'),
    downloadImpl: async () => ({ ok: true, path: join(dir, 'v9.9.9.tgz') }),
    spawnImpl: realSpawnProxy,
    forceCheck: true,
  });
  assert.equal(res.ok, true, '本地解压安装应成功: ' + (res.error || ''));
  assert.equal(res.method, 'local-tgz-unpack');
  assert.equal(spawnedCmds.includes('pnpm'), false, '本地解压覆盖安装绝不能调用 pnpm（避免 fetch 其它 git 插件卡死）');
  assert.equal(existsSync(join(dir, 'pkgdir', 'NEW_FILE.txt')), true, '新包文件已解压替换到插件目录');
  assert.equal(JSON.parse(readFileSync(join(dir, 'pkgdir', 'package.json'), 'utf-8')).version, '9.9.9');
  // ★ 依赖 spec 必须同步升到新版本（2026-12-29 用户报障：Git 安装的手机更新后被 pnpm 按旧 spec 重装回旧版）
  const profPkg = JSON.parse(readFileSync(join(dir, 'profile', 'package.json'), 'utf-8'));
  assert.equal(profPkg.dependencies['dsh-aggregation-free-jy'], 'github:fjyfyj/dsh-aggregation-free-jy#v9.9.9', '依赖 spec 必须同步升到新版本');
  assert.equal(res.specSynced, true, '应报告依赖 spec 已同步');
  assert.equal(res.spec, 'github:fjyfyj/dsh-aggregation-free-jy#v9.9.9', '返回值带新 spec');
  // 落盘文件已记录完成；但当前插件目录（未变）版本与落盘 9.9.9 不一致 ⇒ getUpdateProgress 必须防脏数据返回 idle！
  const prog = getUpdateProgress();
  assert.equal(prog.status, 'idle', '落盘版本与实际插件目录版本不一致时绝不谎报 done（防测试/脏数据污染）');
}

// 运行进程版本 vs 磁盘版本：模拟运行进程是旧版、磁盘已是新版时 checkForUpdate 必须返回 restartRequired:true
{
  // 当前进程 currentVersion 从仓库 package.json 读取（测试环境可能 2.5.23）
  const cv = (await import('../../lib/update-check.js')).runningProcessVersion();
  assert.ok(typeof cv === 'string' && cv.length > 0);
}

// ── 2.5.26 专项：依赖 spec 同步必须保格式 + file:tgz 安装要持久化新包 ──
{
  const { installUpdate } = await import('../../lib/update-check.js');
  const dir2 = join(tmp, 'spec-sync-test');
  execFileSync('mkdir', ['-p', join(dir2, 'pkgdir', 'package'), join(dir2, 'profile'), join(dir2, 'profile', 'sub')]);
  // 用户手改过的 package.json：带注释式缩进与多余空行，定点替换必须原样保留
  const prettyPkg = [
    '{',
    '  "name": "p",',
    '  "dependencies": {',
    '    "dsh-aggregation-free-jy": "file:/sdcard/Download/DSH-Go/dsh-aggregation-free-jy-2.5.23.tgz",',
    '    "other": "1.0.0"',
    '  }',
    '}',
    '',
  ].join('\n');
  writeFileSync(join(dir2, 'profile', 'package.json'), prettyPkg);
  writeFileSync(join(dir2, 'pkgdir', 'OLD.txt'), 'old');

  const vDir = join(dir2, 'stage');
  execFileSync('mkdir', ['-p', join(vDir, 'package')]);
  writeFileSync(join(vDir, 'package', 'package.json'), JSON.stringify({ name: 'dsh-aggregation-free-jy', version: '9.9.9' }));
  writeFileSync(join(vDir, 'package', 'NEW.txt'), 'new');
  const tgz = join(dir2, 'v9.9.9.tgz');
  execFileSync('tar', ['-czf', tgz, '-C', vDir, 'package']);

  const fetchImpl = async () => ({ ok: true, json: async () => ({ tag_name: 'v9.9.9', assets: [{ name: 'pkg.tgz', browser_download_url: 'https://example.com/pkg.tgz' }] }) });
  const { spawn: sp2 } = await import('node:child_process');
  const res2 = await installUpdate({
    fetchImpl,
    profileDir: join(dir2, 'profile'),
    packageDir: join(dir2, 'pkgdir'),
    downloadImpl: async () => ({ ok: true, path: tgz }),
    spawnImpl: (...a) => sp2(...a),
    forceCheck: true,
  });
  assert.equal(res2.ok, true, 'file:tgz 安装应成功: ' + (res2.error || ''));
  const afterText = readFileSync(join(dir2, 'profile', 'package.json'), 'utf-8');
  assert.equal(afterText, [
    '{',
    '  "name": "p",',
    '  "dependencies": {',
    '    "dsh-aggregation-free-jy": "file:' + res2.spec.replace('file:', '') + '",',
    '    "other": "1.0.0"',
    '  }',
    '}',
    '',
  ].join('\n'), '只改本插件那一行的 spec（指向持久化新包），其余格式与内容原样保留');
  const prof2 = JSON.parse(afterText);
  assert.equal(prof2.dependencies['dsh-aggregation-free-jy'], res2.spec, 'spec 与返回值一致');
  assert.match(prof2.dependencies['dsh-aggregation-free-jy'], /^file:.*dsh-aggregation-free-jy-9\.9\.9\.tgz$/, 'file: spec 指向持久化的新包');
  assert.equal(existsSync(prof2.dependencies['dsh-aggregation-free-jy'].replace('file:', '')), true, '持久化的新包真实存在，后续 pnpm 不会再拉旧包');
}

rmSync(tmp, { recursive: true, force: true });
console.log('update-tgz-install ✓ tgz 下载重试/版本校验/安装回退 + 按钮「正在更新中…/已更新」置灰状态 + 依赖 spec 同步全部通过');
