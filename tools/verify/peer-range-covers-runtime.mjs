// 用户 2026-12-14 报障：
//   「远端 K80 至尊的引擎已经升级成 V0.3.0-rc.1 了，我那个插件在那个手机上显示不支持运行。」
//
// ## 机制（读的是 DSH 自己的产物，不是猜测）
//
// `@deepseek-ai/dsh-app-boot` 在**加载插件代码之前**做兼容判定：
//
//   `evaluatePluginCompatibility(manifest, exemptions, runtimeVersion)`
//     → `unmetRequirements()`：`engines.dsh` 优先；否则**逐个检查**
//       `@deepseek-ai/dsh` 与 `@deepseek-ai/dsh-*` 的 peer 范围
//     → 任一不满足 ⇒ 整包跳过，启动日志打印
//       `skipping profile bundle "…": … is incompatible with dsh <runtime>`
//
// 也就是说：**peer 范围少列一个运行时版本，插件就在那个版本上整包不加载**，
// 表现是「不支持运行」，没有任何运行期错误。
//
// ## 本闸门查什么
//
// 1. `engines.dsh` 存在吗？—— 实现在 `unmetRequirements` 里是**独裁**的：
//    写了 `engines.dsh` 就**只看它**，peers 全部被忽略。所以：
//    - 写了：它必须覆盖 `SUPPORTED_RUNTIMES`；
//    - 没写：**每一条** `@deepseek-ai/dsh*` peer 都必须覆盖 `SUPPORTED_RUNTIMES`。
// 2. `peerDependencies` 与 `devDependencies` 里的 dsh 系列范围**必须逐字一致**。
//    两边写岔了，本地 typecheck 与宿主兼容判定就会各看各的。
//
// `SUPPORTED_RUNTIMES` 是**声明**：我们声称支持哪些 DSH 运行时版本。加一个新运行时
// （比如下一次 0.4.x）就必须同时改这里和 manifest —— 漏改会让本闸门红，
// 而不是等到用户装机时报「不支持运行」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import semver from '/opt/dsh/node_modules/semver/index.js';

const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

/**
 * 声称支持的 DSH 运行时版本。
 *
 * ⚠️ 每一项都必须是**真实核对过 API** 的版本：不能为了「让它装上」就加进来。
 * 0.3.0-rc.1 的核对方式见 CHANGELOG 2.4.8 段（公开 d.ts 逐符号 + 运行时导出）。
 */
const SUPPORTED_RUNTIMES = [
    '0.1.2-rc.1',
    '0.1.7-rc.2',
    '0.2.0-rc.1',
    '0.2.1-rc.2',
    '0.2.2-rc.1',
    '0.3.0-rc.1',
];

/**
 * 未来版本必须**明确**支持，不能被范围「顺便」带进来。
 *
 * ⚠️ 只列**同系列之后的下一个 line**（`0.3.1` 之前会红，是因为
 * `^0.3.0-rc.1` 按 semver 本来就把 `0.3.1` 算在内 —— 那是这条范围自身的承诺，
 * 不是漏改；真正需要拦的是「跨到没核对过的 `0.4.x`」）。
 */
const UNSUPPORTED_RUNTIMES = ['0.4.0'];

const dshPeerNames = (deps) => Object.keys(deps ?? {})
    .filter((name) => name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'));

const peers = manifest.peerDependencies ?? {};
const devs = manifest.devDependencies ?? {};

// —— 1. 兼容判定的实际输入 ——
const enginesDsh = manifest.engines?.dsh;
const decision = enginesDsh === undefined
    ? { kind: 'peers', ranges: Object.fromEntries(dshPeerNames(peers).map((name) => [name, peers[name]])) }
    : { kind: 'engines.dsh', ranges: { 'engines.dsh': enginesDsh } };

assert.ok(
    Object.keys(decision.ranges).length > 0,
    'manifest 既没有 engines.dsh 也没有任何 @deepseek-ai/dsh* peer ⇒ 宿主无法判定兼容，不能声称支持',
);

for (const runtime of SUPPORTED_RUNTIMES) {
    const unmet = Object.entries(decision.ranges)
        .filter(([, range]) => semver.satisfies(runtime, range) === false)
        .map(([name, range]) => `${name} ${range}`);
    assert.deepEqual(
        unmet,
        [],
        `声明的支持版本 ${runtime} 落在兼容判定之外（判定依据：${decision.kind}）⇒ 宿主会整包跳过该插件。未满足：${unmet.join(' | ')}`,
    );
}

for (const runtime of UNSUPPORTED_RUNTIMES) {
    const unmet = Object.entries(decision.ranges)
        .filter(([, range]) => semver.satisfies(runtime, range) === false)
        .map(([name]) => name);
    assert.ok(
        unmet.length > 0,
        `未核对过的运行时 ${runtime} 被 peer 范围「顺便」覆盖了 ⇒ 用户会在没验证过的版本上装上这个插件。请先核对 API 再把它加进 SUPPORTED_RUNTIMES`,
    );
}

// —— 2. peers 与 devDeps 的 dsh 范围必须逐字一致 ——
if (decision.kind === 'peers') {
    for (const name of dshPeerNames(peers)) {
        assert.ok(
            Object.hasOwn(devs, name),
            `peer ${name} 在 devDependencies 里没有对应项 ⇒ 本地 typecheck 会解析到另一版 API`,
        );
        assert.equal(
            devs[name],
            peers[name],
            `peer 与 dev 的 ${name} 范围不一致（host 用 peer 判定兼容，tsc 用 dev 判定类型）`,
        );
    }
}

// —— 3. 同一语义只许有一份范围串（7 处：peer 3 / dev 3 / 兼容判定 1） ——
// 范围串写岔一处不会被上面两条抓住（都覆盖 SUPPORTED_RUNTIMES 时），但会让下一个
// 改版本的人漏改 —— 所以按「同名字段同范围」强制收敛。
for (const name of dshPeerNames(peers)) {
    const seen = new Set([peers[name], devs[name]].filter((value) => value !== undefined));
    assert.equal(seen.size, 1, `${name} 在不同区块里出现了 ${seen.size} 种范围串：${[...seen].join(' / ')}`);
}

console.log(`peer-range-covers-runtime: ok（${decision.kind}，支持 ${SUPPORTED_RUNTIMES.length} 个运行时，拒绝 ${UNSUPPORTED_RUNTIMES.length} 个未核对版本）`);
