// 派发准备阶段的看门狗：默认值 / 环境变量覆盖 / 超时必抛 TIMEOUT / 不制造 unhandledRejection。
// 守 2026-12-05 用户报障：某轮整 674 秒零 chunk，最后只能手动中止 —— 准备阶段原先没有超时。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AGGREGATE_PREPARE_TIMEOUT_MS, aggregatePrepareTimeoutMs, withPrepareDeadline,
} from '../../lib/aggregate-adapter.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1) 默认 45 秒；环境变量覆盖；非法值回默认
assert.equal(AGGREGATE_PREPARE_TIMEOUT_MS, 45_000);
delete process.env.DSH_AGGREGATE_PREPARE_TIMEOUT_MS;
assert.equal(aggregatePrepareTimeoutMs(), 45_000);
process.env.DSH_AGGREGATE_PREPARE_TIMEOUT_MS = '5000';
assert.equal(aggregatePrepareTimeoutMs(), 5_000);
for (const bad of ['0', '-1', 'abc', '']) {
  process.env.DSH_AGGREGATE_PREPARE_TIMEOUT_MS = bad;
  assert.equal(aggregatePrepareTimeoutMs(), 45_000, `非法值 ${JSON.stringify(bad)} 必须回默认`);
}
delete process.env.DSH_AGGREGATE_PREPARE_TIMEOUT_MS;
// 45 秒必须比首字预算（默认 20 秒）长，否则会抢在「等第一个字」之前就报错
assert.ok(AGGREGATE_PREPARE_TIMEOUT_MS > 20_000, '看门狗不能比首字预算更短');

// 2) 正常完成：原样返回，不被期限影响
assert.equal(await withPrepareDeadline(Promise.resolve('ok'), 1_000, '目录读取', 'x'), 'ok');
assert.equal(await withPrepareDeadline(sleep(5).then(() => 42), 1_000, '目录读取', 'x'), 42);

// 3) 挂死 ⇒ 抛 TIMEOUT，且文案指明阶段与模型（用户能据此判断不是模型没回答）
const pending = new Promise(() => {});
const t0 = Date.now();
await assert.rejects(
  () => withPrepareDeadline(pending, 30, '目录读取（ensureCatalog）', 'combo:demo'),
  (error) => {
    assert.equal(error.code, 'TIMEOUT');
    assert.match(error.message, /目录读取（ensureCatalog）/);
    assert.match(error.message, /combo:demo/);
    assert.match(error.message, /45|0 秒/, '要说明等了多久');
    return true;
  },
);
assert.ok(Date.now() - t0 >= 25, '期限没到不该提前报错');

// 4) 底层 promise 在超时后才失败：不许变成 unhandledRejection
let unhandled = 0;
const onUnhandled = () => { unhandled += 1; };
process.on('unhandledRejection', onUnhandled);
await assert.rejects(() => withPrepareDeadline(sleep(60).then(() => { throw new Error('late'); }), 20, '候选排序', 'x'));
await sleep(80);
process.off('unhandledRejection', onUnhandled);
assert.equal(unhandled, 0, '超时放弃等待后，底层的迟到失败必须被吃掉，不能冒到进程级');

// 5) 三道准备步骤必须真的接上看门狗（否则本文件测的只是辅助函数，主路径照样能挂死）
const src = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
for (const call of ['ensureCatalog(signal)', 'resolveModel(AGGREGATE_PROVIDER, model, signal)', 'candidatesFor(model, signal)']) {
  assert.ok(src.includes(`withPrepareDeadline(this.${call}`), `准备步骤 ${call} 必须包在 withPrepareDeadline 里`);
}
assert.ok(!/await this\.ensureCatalog\(signal\);/.test(src), 'ensureCatalog 不许再裸 await');
console.log('prepare-watchdog ✓');