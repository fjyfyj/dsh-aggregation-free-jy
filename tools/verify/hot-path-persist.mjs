// 两处「热路径上的落盘/裁剪」必须按正确口径工作。
//
// ## ① `device-keys.js` 的 `touchDevice` 落盘节流
//
// 此前每个命中设备 key 的请求都走一次 `save()` → `mkdirSync` + `writeFileSync` +
// `renameSync`（**同步 I/O**），而 `touchDevice` 是在网关请求路径上用
// `void ... .catch()` 调的 ⇒ 局域网设备每发一个请求就在**流式响应中途**同步阻塞
// 一次事件循环；并发下两个 `save` 各自写 tmp 再 rename，后到者覆盖先到者。
//
// 判据：① 窗口内第二次 touch **不落盘**；② 两次 touch **内存都必须更新**（`load()` 立刻可见）；
// ③ 新增/删除设备走的 `save()` **不受节流影响**。
//
// ## ② `capability-probe.js` 的 500 条裁剪
//
// 此前是 `Object.entries(rows).slice(-MAX_ROWS)` —— 按**首次探测**的插入顺序截断
// （`rows[key] = row` 对已存在的键不改变位置）。后果：重测过的条目仍排在最早位置，
// 超 500 条时**先被淘汰**，磁盘上留下的反而是更老的条目；同时内存不裁剪，
// `list()` 返回已淘汰条目 ⇒ 重启后「凭空少一批」。
//
// 判据：塞 600 条、把其中早期的一条重测成最新 ⇒ 它必须被保留，最老的必须被淘汰，
// 且内存 `list()` 与磁盘**条数一致**。
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gate-'));
const KEY = 'k'.repeat(40);

try {
  // ── ① device-keys 节流 ───────────────────────────────────────────────────
  const { FileDeviceStore, resetDeviceCache } = await import('../../lib/device-keys.js');
  const dkPath = join(dir, 'device-keys.json');
  resetDeviceCache();
  const store = new FileDeviceStore(dkPath);
  await store.save([{
    id: 'dev1', name: 'dev1', key: KEY, scope: 'lan', enabled: true,
    ip: '1.1.1.1', lastAt: 1, createdAt: 1,
  }]);

  const diskIp = () => JSON.parse(readFileSync(dkPath, 'utf8')).devices[0].ip;

  await store.touchDevice('dev1', '2.2.2.2');
  assert.equal(diskIp(), '2.2.2.2', '① 窗口内第一次 touch 必须落盘');
  assert.equal(store.load()[0].ip, '2.2.2.2', '① 第一次 touch 内存必须更新');

  await store.touchDevice('dev1', '3.3.3.3');
  assert.equal(diskIp(), '2.2.2.2', '① 窗口内第二次 touch 不得落盘（节流生效）');
  assert.equal(store.load()[0].ip, '3.3.3.3', '① 第二次 touch 内存仍必须更新（不能吞掉）');

  // 新增设备走 save()，不受节流影响
  await store.save([
    ...store.load(),
    { id: 'dev2', name: 'dev2', key: 'j'.repeat(40), scope: 'lan', enabled: true, ip: '', lastAt: 0, createdAt: 2 },
  ]);
  assert.equal(JSON.parse(readFileSync(dkPath, 'utf8')).devices.length, 2, '① save() 必须不受 touchDevice 节流影响');

  // ── ② capability-probe 裁剪 ──────────────────────────────────────────────
  const { createCapabilityProbe } = await import('../../lib/capability-probe.js');
  const MAX_ROWS = 500;
  // 先铺 500 条旧记录：p0 最老、p499 最新
  const seeded = {};
  for (let i = 0; i < MAX_ROWS; i += 1) {
    seeded[`prov\u0000m${i}`] = {
      provider: 'prov', model: `m${i}`, testedAt: 1000 + i,
      image: { status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' },
      reasoning: { status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' },
    };
  }
  const { writeFileSync, mkdirSync } = await import('node:fs');
  const probeDir = join(dir, 'home');
  mkdirSync(join(probeDir, 'dsh-aggregation-free-jy'), { recursive: true });
  writeFileSync(join(probeDir, 'dsh-aggregation-free-jy', 'capability-probes.json'),
    JSON.stringify({ schema: 'dsh-aggregation-free-jy/capability-probes/v1', results: seeded }));

  const probe = createCapabilityProbe({ logger: undefined }, probeDir, {
    now: () => 999_999,
    probeImage: async () => ({ status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' }),
    probeReasoning: async () => ({ status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' }),
  });

  // 重测最老的那条（p0），让它变成最新
  await probe.probe([{ provider: 'prov', model: 'm0' }], { force: true });
  // 再塞一条全新的，总量到 501 → 必须淘汰「当前最老」的 m1
  await probe.probe([{ provider: 'prov', model: 'brand-new' }], { force: true });
  probe.flush();

  const onDisk = JSON.parse(readFileSync(join(probeDir, 'dsh-aggregation-free-jy', 'capability-probes.json'), 'utf8')).results;
  const keys = Object.keys(onDisk);
  assert.ok(keys.length <= MAX_ROWS, `② 落盘条数不得超过 ${MAX_ROWS}，实际 ${keys.length}`);
  assert.ok(keys.includes('prov\u0000m0'), '② 被重测成最新的条目必须保留（此前会被当最老淘汰）');
  assert.ok(keys.includes('prov\u0000brand-new'), '② 新探测的条目必须保留');
  assert.ok(!keys.includes('prov\u0000m1'), '② 应淘汰真正最老的条目（m1），而不是重测过的 m0');

  const inMemory = probe.list().length;
  assert.equal(inMemory, keys.length, `② 内存 list() 与磁盘条数必须一致（内存 ${inMemory} / 磁盘 ${keys.length}）`);

  console.log('hot-path-persist: ok');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
