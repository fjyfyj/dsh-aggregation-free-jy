// 统一命名（2026-12-17 用户要求）的四条判据：
//
// ① 数据目录从 `jet-hub` 改名为 `dsh-aggregation-free-jy`；
// ② **首次启动自动迁移**：旧目录存在、新目录不存在时把旧目录**复制**过去
//    （不删旧数据、原子 rename、幂等）—— 用户最怕「改了名就不认之前的数据」；
// ③ schema 前缀统一为 `dsh-aggregation-free-jy/*`，而旧前缀的文件**仍能读**
//    （`capability-probes.json` 是唯一校验 schema 的 store，其它都宽松读）；
// ④ Fiber 名 `export const name` 与包名一致（原来叫 `codearts-auth`）。
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stateDirOf, DATA_DIR_NAME, LEGACY_DATA_DIR_NAME, STATE_DIR_ENV } from '../../lib/jet-hub-store.js';
import { name as pluginName } from '../../lib/index.js';

// ── 判据 ①：常量 ──────────────────────────────────────────────────────────
{
    assert.equal(DATA_DIR_NAME, 'dsh-aggregation-free-jy', '数据目录名必须是包名');
    assert.equal(LEGACY_DATA_DIR_NAME, 'jet-hub', '旧目录名保留用于迁移');
    assert.equal(STATE_DIR_ENV, 'DSH_AGGREGATION_FREE_JY_STATE_DIR', '新环境变量名');
    assert.equal(pluginName, 'dsh-aggregation-free-jy', 'Cordis fiber 名必须与包名一致');
}

// ── 判据 ②：迁移行为（真跑 stateDirOf）─────────────────────────────────────
{
    const home = mkdtempSync(join(tmpdir(), 'rename-mig-'));
    try {
        const oldDir = join(home, 'jet-hub');
        mkdirSync(oldDir, { recursive: true });
        writeFileSync(join(oldDir, 'state.json'), JSON.stringify({ accounts: [{ id: 'a1' }] }));
        writeFileSync(join(oldDir, 'combos.json'), JSON.stringify({ combos: [{ id: 'combo:x' }] }));
        const dir = stateDirOf(home);
        assert.equal(dir, join(home, 'dsh-aggregation-free-jy'), '解析到新目录');
        assert.ok(existsSync(join(dir, 'state.json')), '旧 state.json 必须被复制到新目录');
        assert.ok(existsSync(join(dir, 'combos.json')), '旧 combos.json 必须被复制到新目录');
        assert.deepEqual(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')), { accounts: [{ id: 'a1' }] },
            '复制后的内容必须与原来一致');
        assert.ok(existsSync(join(oldDir, 'state.json')), '旧目录必须保留（可回滚，不能删用户数据）');
        assert.ok(existsSync(join(dir, '.migrated-from-jet-hub.json')), '迁移标记文件');
        assert.equal(readdirSync(home).filter((f) => f.includes('migrating')).length, 0,
            '迁移用临时目录必须清理（不能留半截）');
        assert.equal(stateDirOf(home), dir, '幂等：第二次调用返回同一个目录');
    }
    finally {
        rmSync(home, { recursive: true, force: true });
    }

    // 新目录已存在 ⇒ 不覆盖、不重复迁移（用户改过的新数据不能被旧数据盖回）
    const home2 = mkdtempSync(join(tmpdir(), 'rename-keep-'));
    try {
        mkdirSync(join(home2, 'jet-hub'), { recursive: true });
        mkdirSync(join(home2, 'dsh-aggregation-free-jy'), { recursive: true });
        writeFileSync(join(home2, 'jet-hub', 'state.json'), '{"from":"old"}');
        writeFileSync(join(home2, 'dsh-aggregation-free-jy', 'state.json'), '{"from":"new"}');
        stateDirOf(home2);
        assert.equal(readFileSync(join(home2, 'dsh-aggregation-free-jy', 'state.json'), 'utf8'), '{"from":"new"}',
            '新目录已存在时不得被旧数据覆盖');
    }
    finally {
        rmSync(home2, { recursive: true, force: true });
    }

    // 全新安装（两个目录都不存在）⇒ 返回新目录路径，不报错
    const home3 = mkdtempSync(join(tmpdir(), 'rename-fresh-'));
    try {
        assert.equal(stateDirOf(home3), join(home3, 'dsh-aggregation-free-jy'));
    }
    finally {
        rmSync(home3, { recursive: true, force: true });
    }
}

// ── 判据 ③：schema 前缀统一 + 旧文件能读 ─────────────────────────────────────
{
    const { createCapabilityProbe } = await import('../../lib/capability-probe.js');
    const home = mkdtempSync(join(tmpdir(), 'rename-schema-'));
    try {
        mkdirSync(join(home, 'dsh-aggregation-free-jy'), { recursive: true });
        // 用**旧 schema** 写一份能力探测文件 ⇒ 新代码仍要能读出来
        const oldProbe = {
            schema: 'dsh-providers-fjy/capability-probes/v1',
            results: {
                'loomy\u0000m1': {
                    provider: 'loomy', model: 'm1', testedAt: 1000,
                    image: { status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' },
                    reasoning: { status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' },
                },
            },
        };
        writeFileSync(join(home, 'dsh-aggregation-free-jy', 'capability-probes.json'), JSON.stringify(oldProbe));
        const probe = createCapabilityProbe({ logger: { warn() {}, info() {} } }, home, {
            now: () => 5000,
            probeImage: async () => ({ status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' }),
            probeReasoning: async () => ({ status: false, detail: 'x', evidence: '', adjustable: false, requestedEffort: 'high' }),
        });
        assert.equal(probe.list().length, 1, '旧 schema 前缀的能力探测文件必须仍能读出来（改名不丢数据）');

        // 触发一次新探测 + flush ⇒ 写出来的必须是新前缀
        await probe.probe([{ provider: 'loomy', model: 'newone' }], { force: true });
        probe.flush();
        const after = JSON.parse(readFileSync(join(home, 'dsh-aggregation-free-jy', 'capability-probes.json'), 'utf8'));
        assert.match(after.schema, /^dsh-aggregation-free-jy\//, '新写出的 schema 用统一前缀');
    }
    finally {
        rmSync(home, { recursive: true, force: true });
    }

    // 备份格式：新格式可导出，旧格式可导入
    const types = readFileSync(new URL('../../lib/types.js', import.meta.url), 'utf8');
    assert.match(types, /BACKUP_FORMAT = 'dsh-aggregation-free-jy\/backup'/, '备份格式用统一前缀');
    assert.match(types, /LEGACY_BACKUP_FORMATS/, '旧备份格式仍需接受');
}

// ── 判据 ④：源码里不得再有旧目录的直接拼接（除迁移/兼容代码）─────────────
{
    const src = readFileSync(new URL('../../lib/jet-hub-store.js', import.meta.url), 'utf8');
    assert.match(src, /cpSync\(/, '迁移必须真的复制文件');
    assert.match(src, /renameSync\(staging, next\)/, '迁移必须原子完成（tmp + rename）');
    const oldPrefixes = readFileSync(new URL('../../lib/capability-probe.js', import.meta.url), 'utf8');
    assert.ok(oldPrefixes.includes("'dsh-providers-fjy/capability-probes/v1'"),
        'capability-probe 必须显式兼容旧 schema 前缀');
}

console.log('naming-unification: ok');
