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
assert.ok(ucSrc.includes('await downloadReleaseTgz(urlToUse, version'), 'runInstall 要调用 downloadReleaseTgz');
assert.ok(ucSrc.includes('`file:${dl.path}`'), '下载成功后依赖改为本地 file: tgz');
assert.ok(ucSrc.includes('备选安装也失败'), '要保留失败回退逻辑');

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
  const ctx = { React14: React };
  vm.createContext(ctx);
  vm.runInContext(clientSrc.slice(start, end) + '\nthis.__Row = JetHubUpdateRow;', ctx);

  let installResolve = null;
  const rpcCall = async (method) => {
    if (method === 'update.check') return { current: '2.5.20', latest: '2.5.21', newer: true };
    if (method === 'update.install') return new Promise((r) => { installResolve = r; });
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
assert.equal(tree.children[1].children[0], '已更新', '更新成功后保持置灰的「已更新」，不得跳回「检查更新」');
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
    cacheDir: join(tmp, 'cache-sha-ok'), useCurl: false, sha256: goodSha, expectedSize: goodBuf.length,
  });
  assert.equal(rOk.ok, true, 'sha 匹配时应通过');

  const tampered = Buffer.from(goodBuf);
  tampered[tampered.length - 1] ^= 0xff;
  const rBad = await downloadReleaseTgz('https://mirror.example.com/a.tgz', '3.0.0', {
    fetchImpl: async () => new Response(tampered),
    cacheDir: join(tmp, 'cache-sha-bad'), useCurl: false, maxAttempts: 3, sha256: goodSha,
  });
  assert.equal(rBad.ok, false, '镜像返回篡改包时 sha256 不符必须拒绝');
}

rmSync(tmp, { recursive: true, force: true });
console.log('update-tgz-install ✓ tgz 下载重试/版本校验/安装回退 + 按钮「正在更新中…/已更新」置灰状态全部通过');
