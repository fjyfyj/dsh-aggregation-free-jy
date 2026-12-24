/**
 * 检查更新 + 一键更新。
 *
 * ## 做法（参考 dsh-xdpool 的 update-check / update-install）
 *
 * - **检查**：匿名请求 GitHub `releases/latest`（8 秒超时），拿 tag 与当前版本比。
 *   结果缓存 10 分钟；`force: true` 强制重查（面板上的按钮不能被缓存糊弄）。
 * - **安装**：定位 profile 目录（package.json 里声明了本插件的那个）→ 备份
 *   `package.json` / `pnpm-lock.yaml` → 把依赖 spec 改成 `github:fjyfyj/dsh-aggregation-free-jy#v<latest>`
 *   → 在 profile 目录跑 `pnpm install --config.auto-install-peers=false --ignore-scripts`
 *   → 失败就把备份写回（不留半更新状态）。
 * - 装完需要**重启 DSH 引擎**才生效（插件无法自己重启宿主进程）。
 *
 * ## 安全约束
 *
 * - 版本号只来自检查结果，**绝不接受调用方传入的版本字符串**；
 * - 只改 profile 的 `package.json` 里本插件那一条依赖，别的依赖一律不碰；
 * - 任何一步失败都回滚，返回 `{ ok: false, error }`。
 */

import { existsSync, readFileSync, writeFileSync, copyFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE = 'dsh-aggregation-free-jy';
const REPO = 'fjyfyj/dsh-aggregation-free-jy';
const GITHUB_LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
const TTL_MS = 10 * 60_000;
const CHECK_TIMEOUT_MS = 8_000;
const INSTALL_TIMEOUT_MS = 240_000;

/**
 * 把 GitHub Release 的 Markdown 正文压成适合弹窗的纯文本简介。
 * 去掉图片、链接地址、HTML 标签、代码围栏符号；保留条目文字。
 */
export function summarizeReleaseBody(body, maxChars = 700) {
    const text = String(body ?? '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/<[^>]+>/g, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/```[a-zA-Z]*\n?/g, '')
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*#{1,4}\s*/, '').replace(/^\s*[-*]\s+/, '· ').trim())
        .filter((line) => line !== '' && !/^-{3,}$/.test(line) && !/^\*+$/.test(line))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    if (text.length <= maxChars) return text;
    return `${text.slice(0, maxChars)}…`;
}


/** 当前版本（package.json 的 version；读不到就 'unknown'）。 */
export function currentVersion() {
    try {
        return JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf-8')).version ?? 'unknown';
    }
    catch {
        return 'unknown';
    }
}

/** 比较两个 semver（只认 X.Y.Z / vX.Y.Z，可带 -pre）。a > b 返回正数。 */
export function compareVersions(a, b) {
    const parse = (raw) => {
        const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(raw ?? '').trim());
        if (m === null) return null;
        return { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? '' };
    };
    const pa = parse(a);
    const pb = parse(b);
    if (pa === null || pb === null) return 0;
    for (let i = 0; i < 3; i += 1) {
        if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] - pb.nums[i];
    }
    if (pa.pre === pb.pre) return 0;
    if (pa.pre === '') return 1;   // 正式版 > 预发布
    if (pb.pre === '') return -1;
    return pa.pre < pb.pre ? -1 : 1;
}

let cache = null;

/**
 * 安装互斥（进程内）。
 *
 * ⚠️ 必须加（2026-12-21 排查）：前端一个按钮只能挡住**同一个页面**的重复点击，
 *   但 RPC 是公开通道 —— 两个页面/两次请求并发进来会各自备份、各自改
 *   `package.json`、各自跑 `pnpm install`，后一次可能把前一次刚写好的 spec 覆盖成
 *   半截状态。这里做成「同一时刻只允许一个安装」。
 */
let installInFlight = null;

/**
 * 查最新版本。
 * @param {{ force?: boolean, fetchImpl?: typeof fetch, now?: () => number }} [options]
 * @returns {Promise<{current: string, latest?: string, newer: boolean, url?: string, checkedAt: string, error?: string}>}
 */
export async function checkForUpdate(options = {}) {
    const now = options.now?.() ?? Date.now();
    if (options.force !== true && cache !== null && now - cache.at < TTL_MS) return cache.status;
    const checkedAt = new Date(now).toISOString();
    const current = currentVersion();
    const doFetch = options.fetchImpl ?? fetch;
    try {
        const response = await doFetch(GITHUB_LATEST, {
            headers: { accept: 'application/vnd.github+json', 'user-agent': `${PACKAGE}/${current}` },
            signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const tag = typeof data?.tag_name === 'string' ? data.tag_name.trim() : '';
        if (tag === '') throw new Error('没有读到最新版本号');
        const latest = tag.replace(/^v/, '');
        // ⚠️ 非 semver 的 tag（如 `nightly-build`）按「不是版本号」处理，不能当最新版
        //    ——否则界面上会出现「发现新版本 nightly-build」这种无从安装的提示。
        if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(latest)) {
            throw new Error(`最新 tag 不是版本号：${tag}`);
        }
        const status = {
            current,
            latest,
            newer: compareVersions(latest, current) > 0,
            url: typeof data?.html_url === 'string' ? data.html_url : `https://github.com/${REPO}/releases/tag/${tag}`,
            /* 新版本简介（2026-12-24 用户要求：更新提醒里要带新版本修改内容的简便介绍） */
            notes: summarizeReleaseBody(data?.body),
            checkedAt,
        };
        cache = { at: now, status };
        return status;
    }
    catch (error) {
        const status = {
            current,
            newer: false,
            checkedAt,
            error: `检查更新失败：${String(error?.message ?? error)}`,
        };
        cache = { at: now - TTL_MS + 60_000, status };   // 失败只缓存 1 分钟
        return status;
    }
}

/**
 * 找 profile 目录：在候选位置里挑 package.json 依赖了本插件的那个。
 * @param {{ env?: NodeJS.ProcessEnv, home?: string, exists?: (p: string) => boolean }} [options]
 */
export function findProfileDir(options = {}) {
    const env = options.env ?? process.env;
    const home = options.home ?? homedir();
    const dshHome = env.DSH_HOME?.trim() || join(home, '.dsh');
    const candidates = [];
    if (env.DSH_PROFILE_DIR) candidates.push(env.DSH_PROFILE_DIR);
    for (const name of ['web', 'desktop']) candidates.push(join(dshHome, 'profiles', name));
    // 兜底：profiles 下任意子目录
    try {
        const root = join(dshHome, 'profiles');
        if (existsSync(root)) {
            for (const entry of readdirSync(root)) candidates.push(join(root, entry));
        }
    }
    catch { /* 列不了就只用候选 */ }
    for (const dir of candidates) {
        const pkgPath = join(dir, 'package.json');
        if (!existsSync(pkgPath)) continue;
        try {
            const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
            if (pkg?.dependencies && Object.hasOwn(pkg.dependencies, PACKAGE)) return dir;
        }
        catch { /* 坏 json 跳过 */ }
    }
    return undefined;
}

/**
 * 清理过期的更新备份，只留最近 `keep` 份。
 *
 * ⚠️ 必须有（2026-12-21 二轮排查）：每次一键更新都会在 profile 目录留一份
 *   `package.json.bak-update-<时间戳>`，从不清理就是**每个版本涨一个文件**。
 *   用户不会去看它们，但目录会一直变脏。
 *
 * ⚠️ 只删**本功能自己产生的**备份（前缀 + 时间戳格式双重匹配），
 *   不碰用户/其它工具留的任何文件。删失败一律忽略（清理不该让更新失败）。
 */
function pruneUpdateBackups(pkgPath, keep = 3) {
    try {
        const dir = dirname(pkgPath);
        const base = `${basename(pkgPath)}.bak-update-`;
        const rows = [];
        for (const name of readdirSync(dir)) {
            if (!name.startsWith(base)) continue;
            const stamp = name.slice(base.length);
            // 只认我们自己写的时间戳形状（ISO 去掉冒号与点）
            if (!/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(stamp)) continue;
            rows.push({ name, stamp });
        }
        rows.sort((a, b) => (a.stamp < b.stamp ? 1 : -1));   // 新的在前
        for (const row of rows.slice(keep)) {
            try { rmSync(join(dir, row.name), { force: true }); } catch { /* 删不掉就算了 */ }
        }
    }
    catch { /* 清理失败不影响更新结果 */ }
}

/** 读 profile package.json 里本插件的 spec（依赖块 + 原始值）。 */
function readSpecs(pkg) {
    const specs = {};
    for (const block of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        const deps = pkg?.[block];
        if (deps && typeof deps === 'object' && Object.hasOwn(deps, PACKAGE)) {
            specs[block] = String(deps[PACKAGE]);
        }
    }
    return specs;
}

function runPnpm(profileDir, options = {}) {
    const timeoutMs = options.timeoutMs ?? INSTALL_TIMEOUT_MS;
    const spawnImpl = options.spawnImpl ?? spawn;
    const command = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
    return new Promise((resolve) => {
        let child;
        try {
            child = spawnImpl(command, ['install', '--config.auto-install-peers=false', '--ignore-scripts'], {
                cwd: profileDir,
                env: options.env ?? process.env,
                stdio: ['ignore', 'pipe', 'pipe'],
                shell: process.platform === 'win32',
            });
        }
        catch (error) {
            resolve({ ok: false, detail: String(error?.message ?? error) });
            return;
        }
        let output = '';
        let done = false;
        const finish = (result) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(result);
        };
        const timer = setTimeout(() => {
            try { child.kill?.('SIGKILL'); } catch { /* 已退出 */ }
            finish({ ok: false, detail: `pnpm 超时（${Math.round(timeoutMs / 1000)} 秒）` });
        }, timeoutMs);
        child.stdout?.on('data', (chunk) => { output += chunk.toString(); });
        child.stderr?.on('data', (chunk) => { output += chunk.toString(); });
        child.on?.('error', (error) => finish({ ok: false, detail: String(error?.message ?? error) }));
        child.on?.('close', (code) => {
            if (code === 0) finish({ ok: true, detail: 'pnpm install ok' });
            else finish({ ok: false, detail: output.slice(-400).trim() || `pnpm exit ${code}` });
        });
    });
}

/**
 * 安装最新版本（版本号来自 checkForUpdate，不接受外部传入）。
 * @param {{ forceCheck?: boolean, fetchImpl?: typeof fetch, profileDir?: string, env?: NodeJS.ProcessEnv, spawnImpl?: typeof spawn, timeoutMs?: number }} [options]
 */
export async function installUpdate(options = {}) {
    if (installInFlight !== null) return installInFlight;
    const task = (async () => runInstall(options))();
    installInFlight = task;
    try {
        return await task;
    }
    finally {
        installInFlight = null;
    }
}

async function runInstall(options) {
    const status = await checkForUpdate({ force: options.forceCheck !== false, fetchImpl: options.fetchImpl });
    if (status.error !== undefined) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: status.error };
    }
    if (!status.newer) {
        return { ok: true, version: status.current, previousVersion: status.current, restartRequired: false };
    }
    const version = status.latest;
    const profileDir = options.profileDir ?? findProfileDir({ env: options.env });
    if (profileDir === undefined) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: '找不到插件所在的 profile 目录，无法自动更新；请手动在 DSH 插件市场里更新' };
    }
    const pkgPath = join(profileDir, 'package.json');
    let original;
    try {
        original = readFileSync(pkgPath, 'utf-8');
    }
    catch (error) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: `读取 profile package.json 失败：${String(error?.message ?? error)}` };
    }
    let pkg;
    try {
        pkg = JSON.parse(original);
    }
    catch (error) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: `profile package.json 不是合法 JSON：${String(error?.message ?? error)}` };
    }
    const previousSpecs = readSpecs(pkg);
    if (Object.keys(previousSpecs).length === 0) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: 'profile 的 package.json 里没有本插件，无法自动更新' };
    }
    // 备份
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = `${pkgPath}.bak-update-${stamp}`;
    try {
        copyFileSync(pkgPath, backupPath);
        const lockPath = join(profileDir, 'pnpm-lock.yaml');
        if (existsSync(lockPath)) copyFileSync(lockPath, `${lockPath}.bak-update-${stamp}`);
        // 只留最近 3 份，避免每更新一次就在用户 profile 里多一个文件
        pruneUpdateBackups(pkgPath, 3);
        pruneUpdateBackups(lockPath, 3);
    }
    catch (error) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: `更新前备份失败，已取消：${String(error?.message ?? error)}` };
    }
    const newSpec = `github:${REPO}#v${version}`;
    for (const block of Object.keys(previousSpecs)) {
        pkg[block][PACKAGE] = newSpec;
    }
    try {
        // ⚠️ 临时名必须**本进程唯一** + 原子 rename：固定 `.tmp` 在两处并发写入时
        //   会互相覆盖（本仓库 2026-11-22 已在 records-ledger / jet-hub-store 踩过）。
        const tmpPath = `${pkgPath}.${process.pid}.${randomUUID()}.tmp`;
        writeFileSync(tmpPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf-8');
        renameSync(tmpPath, pkgPath);
    }
    catch (error) {
        try { writeFileSync(pkgPath, original, 'utf-8'); } catch { /* 回滚失败也如实报 */ }
        return { ok: false, restartRequired: false, previousVersion: status.current, error: `写入 profile package.json 失败：${String(error?.message ?? error)}` };
    }
    const synced = await runPnpm(profileDir, { spawnImpl: options.spawnImpl, env: options.env, timeoutMs: options.timeoutMs });
    if (!synced.ok) {
        try { writeFileSync(pkgPath, original, 'utf-8'); } catch { /* 回滚失败也如实报 */ }
        return {
            ok: false, restartRequired: false, previousVersion: status.current, backupPath,
            error: `安装依赖失败，已回滚，插件和数据都没动：${synced.detail}`,
        };
    }
    return {
        ok: true,
        version,
        previousVersion: status.current,
        restartRequired: true,
        backupPath,
    };
}
