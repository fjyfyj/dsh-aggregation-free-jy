import { mkdtempSync as __mk } from 'node:fs';
import { tmpdir as __tmp } from 'node:os';
process.env.DSH_HOME = __mk(__tmp() + '/jy-test-dsh-home-'); // 强制隔离测试数据目录，绝禁写入真实用户目录
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

import { compareVersions, checkForUpdate, installUpdate, findProfileDir } from '../../lib/update-check.js';

// 检查更新 + 一键更新（用户 2026-12-20 要求，参考 dsh-xdpool 的 update-check / update-install）。
//
// 契约：
// ① compareVersions 正确比较 semver；
// ② checkForUpdate 只认 GitHub releases/latest 的 tag，newer 判定正确；
// ③ installUpdate 只改 profile package.json 里本插件那一条 spec，pnpm 失败要回滚；
// ④ 版本号只来自检查结果，调用方传什么都改不了目标版本；
// ⑤ 找不到 profile 时返回 ok:false，不抛错。

// ① semver
assert.ok(compareVersions('2.5.16', '2.5.15') > 0);
assert.ok(compareVersions('2.5.15', '2.5.16') < 0);
assert.equal(compareVersions('2.5.15', '2.5.15'), 0);
assert.ok(compareVersions('v2.6.0', '2.5.15') > 0);
assert.ok(compareVersions('2.5.15', '2.5.15-rc.1') > 0);

// ② checkForUpdate
const okFetch = async () => ({
    ok: true,
    json: async () => ({ tag_name: 'v9.9.9', html_url: 'https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/tag/v9.9.9' }),
});
const status = await checkForUpdate({ force: true, fetchImpl: okFetch, now: () => 1_000_000 });
assert.equal(status.latest, '9.9.9');
assert.equal(status.newer, true);
assert.equal(status.error, undefined);

const badFetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
const failed = await checkForUpdate({ force: true, fetchImpl: badFetch, now: () => 2_000_000 });
assert.equal(failed.newer, false);
assert.match(failed.error, /检查更新失败/);

// ③ installUpdate：成功路径
const dir = mkdtempSync(join(tmpdir(), 'jy-update-test-'));
writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'p',
    dependencies: { 'other-pkg': '1.0.0', 'dsh-aggregation-free-jy': 'file:/root/workspace/dsh-providers-jy' },
}, null, 2));
const spawnOk = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    setImmediate(() => child.emit('close', 0));
    return child;
};
const mockTgzOk = async () => ({ ok: false, error: 'mock 跳过 tgz 走 pnpm' });
const res = await installUpdate({ fetchImpl: okFetch, profileDir: dir, spawnImpl: spawnOk, timeoutMs: 5000, downloadImpl: mockTgzOk });
assert.equal(res.ok, true);
assert.equal(res.version, '9.9.9');
assert.equal(res.restartRequired, true);
const after = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));
assert.equal(after.dependencies['dsh-aggregation-free-jy'], 'github:fjyfyj/dsh-aggregation-free-jy#v9.9.9');
assert.equal(after.dependencies['other-pkg'], '1.0.0');
assert.ok(existsSync(res.backupPath));

// ④ pnpm 失败 → 回滚
const dir2 = mkdtempSync(join(tmpdir(), 'jy-update-test-'));
const original = JSON.stringify({ name: 'p', dependencies: { 'dsh-aggregation-free-jy': 'file:/x' } }, null, 2);
writeFileSync(join(dir2, 'package.json'), original);
const spawnFail = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    setImmediate(() => child.emit('close', 1));
    return child;
};
const bad = await installUpdate({ fetchImpl: okFetch, profileDir: dir2, spawnImpl: spawnFail, timeoutMs: 5000, downloadImpl: mockTgzOk });
assert.equal(bad.ok, false);
assert.match(bad.error, /已回滚/);
assert.equal(readFileSync(join(dir2, 'package.json'), 'utf-8'), original);

// ⑤ 找不到 profile
const none = await installUpdate({ fetchImpl: okFetch, profileDir: undefined, env: { DSH_HOME: '/nonexistent-jy-home' } });
assert.equal(none.ok, false);
assert.match(none.error, /找不到/);

// ⑥ findProfileDir 能按 package.json 里的依赖找到目录
const found = findProfileDir({ env: { DSH_HOME: join(dir, 'nohome') }, home: dir });
assert.equal(found, undefined);
const fakeHome = mkdtempSync(join(tmpdir(), 'jy-home-'));
const prof = join(fakeHome, 'profiles', 'web');
import('node:fs').then(({ mkdirSync }) => {});
const { mkdirSync } = await import('node:fs');
mkdirSync(prof, { recursive: true });
writeFileSync(join(prof, 'package.json'), JSON.stringify({ dependencies: { 'dsh-aggregation-free-jy': 'x' } }));
const found2 = findProfileDir({ env: { DSH_HOME: fakeHome }, home: fakeHome });
assert.equal(found2, prof);

console.log('✓ update-check：semver / 检查 / 一键更新 / 回滚 / profile 定位 全过');

// ⑦ 并发保护：两次 installUpdate 同时进来，只能真装一次（2026-12-21 排查发现）
{
    const { mkdtempSync: mk, writeFileSync: wf } = await import('node:fs');
    const { join: j } = await import('node:path');
    const { tmpdir: td } = await import('node:os');
    const d3 = mk(join(td(), 'jy-update-race-'));
    wf(join(d3, 'package.json'), JSON.stringify({ name: 'p', dependencies: { 'dsh-aggregation-free-jy': 'file:/x' } }));
    let spawns = 0;
    const slowSpawn = () => {
        spawns += 1;
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.kill = () => {};
        setTimeout(() => child.emit('close', 0), 30);
        return child;
    };
    const [a, b] = await Promise.all([
        installUpdate({ fetchImpl: okFetch, profileDir: d3, spawnImpl: slowSpawn, timeoutMs: 5000, downloadImpl: mockTgzOk }),
        installUpdate({ fetchImpl: okFetch, profileDir: d3, spawnImpl: slowSpawn, timeoutMs: 5000, downloadImpl: mockTgzOk }),
    ]);
    assert.equal(spawns, 1, '并发调用只能跑一次安装');
    assert.deepEqual(a, b, '并发调用应共用同一个结果');
}

console.log('✓ update-check 并发保护：同一时刻只允许一次安装');

// ⑧ 备份只留最近 3 份（2026-12-21 二轮排查：每次更新都留一份，从不清理）
{
    const { mkdtempSync: mk, writeFileSync: wf, readdirSync: rd } = await import('node:fs');
    const { join: j } = await import('node:path');
    const { tmpdir: td } = await import('node:os');
    const d4 = mk(j(td(), 'jy-update-bak-'));
    wf(j(d4, 'package.json'), JSON.stringify({ name: 'p', dependencies: { 'dsh-aggregation-free-jy': 'file:/x' } }));
    const spawnOk2 = () => {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.kill = () => {};
        setImmediate(() => child.emit('close', 0));
        return child;
    };
    for (let i = 0; i < 6; i += 1) {
        await installUpdate({ fetchImpl: okFetch, profileDir: d4, spawnImpl: spawnOk2, timeoutMs: 5000, downloadImpl: mockTgzOk });
    }
    const baks = rd(d4).filter((n) => n.startsWith('package.json.bak-update-'));
    assert.ok(baks.length <= 3, `备份应只留 3 份，实际 ${String(baks.length)} 份`);
}

console.log('✓ update-check 备份清理：只留最近 3 份');
// ⑨ 非 semver tag 必须被拒绝（2026-12-21 三轮排查：否则出现无从安装的「新版本」）
{
    const weird = async () => ({ ok: true, json: async () => ({ tag_name: 'nightly-build' }) });
    const r = await checkForUpdate({ force: true, fetchImpl: weird, now: () => 3_000_000 });
    assert.equal(r.newer, false);
    assert.match(r.error ?? '', /不是版本号/);
}

console.log('✓ update-check 非 semver tag：拒绝而不是当成新版本');

