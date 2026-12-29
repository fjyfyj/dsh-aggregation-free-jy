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

import { existsSync, readFileSync, writeFileSync, copyFileSync, readdirSync, renameSync, rmSync, mkdirSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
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
export function summarizeReleaseBody(body, maxChars = 900) {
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
    /* 按完整行（条目/句子）边界截断，绝不从一句话中间拦腰切断（2026-12-26 用户报障「往下截断到一半」） */
    const slice = text.slice(0, maxChars);
    const lastNl = slice.lastIndexOf('\n');
    const keep = lastNl > Math.floor(maxChars * 0.5) ? slice.slice(0, lastNl) : slice.replace(/[^。！？.!?]*$/, '');
    return `${keep.trimEnd()}\n（篇幅较长，完整说明见 GitHub Release）`;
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

/**
 * 进程启动那一刻加载的代码版本（进程生命周期内固定不变）。
 * 为什么不能只用 currentVersion()：一键更新直接改磁盘 package.json 后，currentVersion() 立刻变成新版，
 * 于是「磁盘已装好、但内存里跑的还是旧代码，需要重启」这个状态会被误判成「已是最新版本、无需重启」
 *（2026-12-26 用户实测报障：另一台手机文件已经装好、界面却一直卡「正在更新中」或不给重启提示）。
 */
const RUNNING_VERSION_AT_BOOT = currentVersion();
export function runningProcessVersion() {
    return RUNNING_VERSION_AT_BOOT;
}
export function diskPackageVersion() {
    return currentVersion();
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
        /* 优先使用 Release 附件 .tgz（走 GitHub 下载 CDN，比 pnpm 拉仓库源码包 codeload 稳定得多）。
           找不到附件时留空，安装阶段退回仓库 tag 安装。 */
        const assets = Array.isArray(data?.assets) ? data.assets : [];
        const tgzAsset = assets.find((a) => typeof a?.browser_download_url === 'string'
            && typeof a?.name === 'string' && a.name.endsWith('.tgz'));
        const tgzAssetId = tgzAsset ? tgzAsset.id : undefined;
        const tgzAssetSize = tgzAsset && Number.isFinite(Number(tgzAsset.size)) ? Number(tgzAsset.size) : undefined;
        const tgzAssetSha256 = typeof tgzAsset?.digest === 'string' && tgzAsset.digest.startsWith('sha256:')
            ? tgzAsset.digest.slice('sha256:'.length).toLowerCase() : '';
        const status = {
            current: RUNNING_VERSION_AT_BOOT,
            latest,
            newer: compareVersions(latest, diskPackageVersion()) > 0,
            restartRequired: compareVersions(diskPackageVersion(), RUNNING_VERSION_AT_BOOT) > 0,
            diskVersion: diskPackageVersion(),
            tgzAssetUrl: tgzAsset?.browser_download_url ?? '',
            tgzAssetId,
            tgzAssetSize,
            tgzAssetSha256,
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
/** 更新进度落盘文件（放在数据目录，退出详情页再进来也能查到正在更新）。 */
function updateStatusFile() {
    const home = process.env.DSH_HOME || join(homedir(), '.dsh');
    return join(home, 'dsh-aggregation-free-jy', 'update-progress.json');
}
/** 更新后持久化的安装包位置（同一数据目录下的 updates/ 子目录）。 */
function durableTgzPath(version) {
    const home = process.env.DSH_HOME || join(homedir(), '.dsh');
    return join(home, 'dsh-aggregation-free-jy', 'updates', `${PACKAGE}-${version}.tgz`);
}
/** 正则转义（用于把 spec 原文安全地拼进正则）。 */
function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
/**
 * 计算本插件依赖 spec 应改成的新值。
 *
 * ⚠️ 必须改 spec（2026-12-29 用户报障：Git 仓库安装的手机偶发「更新后跳回旧版、又重弹更新提示」）。
 * 原实现本地解压覆盖后**故意不动 spec**，但 profile 里那条依赖仍写着旧版本（如 `github:...#v2.5.23`）；
 * 此后任何一次 `pnpm install`（重启 DSH、更新其它插件、lockfile 协调）都会按旧 spec 把插件目录
 * 重装回旧版本 —— 看起来就是「跳到旧版本」。spec 与目录不一致是根因。
 *
 * - `github:<repo>#vX` → 升到新 tag；
 * - `file:*.tgz` → 指向持久化到数据目录的新安装包（保留 file 语义，不要求联网拉 git）；
 * - 其它形式（`link:` / 纯版本号 / 未知）→ 统一写成 `github:<repo>#v<新版本>`，与 pnpm 兜底路径一致。
 * 返回 `null` 表示「原 spec 已无法识别，保持不动」。
 */
function nextSpecFor(oldSpec, version, durableTgz) {
    const s = String(oldSpec ?? '').trim();
    if (s === '') return null;
    if (/^github:[^#]+#/.test(s)) return `github:${REPO}#v${version}`;
    if (/^file:.*\.tgz$/i.test(s)) return durableTgz ? `file:${durableTgz}` : null;
    if (/^(link|portal|npm):/i.test(s) || /^\d+\.\d+\.\d+/.test(s)) return `github:${REPO}#v${version}`;
    return null;
}
/**
 * 把 profile `package.json` 里本插件的依赖 spec 更新到新版本。
 *
 * 只做**定点替换**：按 `"<PACKAGE>": "<旧spec>"` 的字面量替换成新值，其余内容与缩进格式原样保留，
 * 绝不整体重排用户的 package.json（重排会制造与用户手改内容的无谓 diff）。
 * 替换后重新 `JSON.parse` 校验，坏结果一律放弃并返回失败（绝不留下半改状态）。
 */
function syncProfileSpec(pkgPath, previousSpecs, version, durableTgz) {
    try {
        const text = readFileSync(pkgPath, 'utf-8');
        let next = text;
        let changed = false;
        for (const oldSpec of Object.values(previousSpecs)) {
            const target = nextSpecFor(oldSpec, version, durableTgz);
            if (target === null || target === oldSpec) continue;
            const needle = `"${PACKAGE}"\\s*:\\s*"${escapeRegExp(JSON.stringify(String(oldSpec)).slice(1, -1))}"`;
            const re = new RegExp(needle, 'g');
            if (!re.test(next)) continue;
            next = next.replace(re, `"${PACKAGE}": ${JSON.stringify(target)}`);
            changed = true;
        }
        if (!changed) return { ok: true, changed: false, spec: '' };
        JSON.parse(next);   // 必须仍是合法 JSON，否则放弃
        writeFileSync(pkgPath, next, 'utf-8');
        return { ok: true, changed: true, spec: nextSpecFor(Object.values(previousSpecs)[0], version, durableTgz) ?? '' };
    }
    catch (e) {
        return { ok: false, changed: false, spec: '', error: String(e?.message ?? e) };
    }
}
function writeUpdateProgress(patch) {
    try {
        const p = updateStatusFile();
        mkdirSync(dirname(p), { recursive: true });
        const cur = existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : {};
        const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
        const tmp = `${p}.${process.pid}.${randomUUID()}.tmp`;
        writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
        renameSync(tmp, p);
    } catch { /* 状态文件写失败不影响安装 */ }
}

/**
 * 查询当前一键更新状态（供详情页卡片每次打开时查询，退出重进也能恢复「正在更新中」）。
 * 若进程刚重启过，残留的 in_progress 超过 10 分钟则视为中断标记清除。
 */
export function getUpdateProgress() {
    if (installInFlight !== null) return { status: 'installing', ...readProgressSafe() };
    const saved = readProgressSafe();
    if (saved?.status === 'installing') {
        const ts = Date.parse(saved.updatedAt ?? '') || 0;
        if (Date.now() - ts > 10 * 60_000) return { status: 'idle' };
        return { status: 'installing', ...saved };
    }
    /* 防脏数据保护（2026-12-26 真实报障：测试遗留 v9.9.9 落盘状态导致界面误报「已安装 v9.9.9」）：
       只有「落盘结果里的版本号 == 磁盘 package.json 实际版本号」且「磁盘版本 > 当前运行进程版本」
       才认可是「已装好待重启」；否则一律回 idle，绝不盲信落盘的 result.version 向用户谎报版本。 */
    if (saved?.status === 'done') {
        const diskVer = currentVersion();
        const claimed = saved?.result?.version;
        const stillPendingRestart = claimed === diskVer && compareVersions(diskVer, RUNNING_VERSION_AT_BOOT) > 0;
        return stillPendingRestart ? saved : { status: 'idle' };
    }
    if (saved?.status === 'error') return saved;
    return { status: 'idle' };
}
function readProgressSafe() {
    try {
        const p = updateStatusFile();
        return existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : null;
    } catch { return null; }
}

export async function installUpdate(options = {}) {
    if (installInFlight !== null) {
        writeUpdateProgress({ status: 'installing' });
        return installInFlight;
    }
    writeUpdateProgress({ status: 'installing', step: '检查更新中…' });
    const task = (async () => runInstall(options))().then((res) => {
        writeUpdateProgress({ status: res.ok ? 'done' : 'error', result: res, error: res.error ?? null });
        return res;
    }, (err) => {
        writeUpdateProgress({ status: 'error', error: String(err?.message ?? err) });
        throw err;
    });
    installInFlight = task;
    try {
        return await task;
    }
    finally {
        installInFlight = null;
    }
}


/**
 * 从 Release 下载 .tgz 安装包到本地（带「慢节点自动重试」）。
 *
 * 为什么需要它（2026-12-25 实测）：
 * - 原一键更新走 `github:仓库#tag` → pnpm 去 `codeload.github.com` 拉整个仓库源码压缩包，
 *   本机实测 3 次全在 15 秒超时断流。
 * - 改下 Release `.tgz`（`releases/download/...`）：实测抽到好 CDN 节点 **1.3 秒下完 4.7MB**，
 *   抽到慢节点要 80+ 秒。⇒ 设置「单次下载最长 20 秒」，卡住或超时就断开换连接重试（最多 4 次），
 *   高概率在第 1~2 次就撞上快节点秒下完成。
 * - 下载后必须校验：文件非空、是 gzip 包（头两字节 0x1f 0x8b），再用 tar 读 package.json
 *   核对版本号必须与目标 `version` 完全一致，防止下到半截 HTML 或错版本包。
 */
/**
 * 从 Release 下载 .tgz 安装包到本地（多镜像并发竞速 + 官方 SHA-256 强校验）。
 *
 * 2026-12-26 实测重构：
 * - 旧版「逐镜像串行重试 + 20KB/s 低速掐断」在网络抖动时把所有镜像挨个掐死，6 次全失败退回慢速 github 源码。
 * - 新策略：多个加速镜像与官方直连**同时并发下载**（并发数 4），每路宽限 45 秒、只做温和的失速保护
 *   （连续 10 秒低于 8KB/s 才掐断，避免正常慢速包被误杀）；任意一路先完整下完且通过官方 sha256 / 版本号校验
 *   就立即胜出，其余路终止。
 */
export async function downloadReleaseTgz(tgzUrl, version, options = {}) {
    const spawnImpl = options.spawnImpl ?? spawn;
    const cacheDir = options.cacheDir ?? join(tmpdir(), 'jy-plugin-update');
    mkdirSync(cacheDir, { recursive: true });
    const finalPath = join(cacheDir, `${PACKAGE}-${version}.tgz`);
    const expectedSha = typeof options.sha256 === 'string' ? options.sha256.toLowerCase() : '';
    const expectedSize = Number.isFinite(options.expectedSize) ? Number(options.expectedSize) : null;
    const maxSeconds = Math.max(6, Math.round((options.perAttemptMs ?? 45_000) / 1000));
    const mirrors = options.mirrors ?? [
        (u) => `https://gh-proxy.com/${u}`,
        (u) => `https://ghfast.top/${u}`,
        (u) => u,
        (u) => `https://gh-proxy.net/${u}`,
    ];
    const urls = [...new Set(mirrors.map((fn) => fn(tgzUrl)))];

    // 单元测试的 mock fetch 通道（options.useCurl === false 时兼容原测试方式）
    if (options.useCurl === false) {
        const doFetch = options.fetchImpl ?? fetch;
        const totalTries = options.maxAttempts ?? 4;
        const mockUrls = urls;
        let lastErr = '';
        for (let i = 0; i < totalTries; i += 1) {
            const partPath = `${finalPath}.${process.pid}.${i}.part`;
            try {
                const res = await doFetch(mockUrls[i % mockUrls.length], { signal: AbortSignal.timeout(maxSeconds * 1000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                writeFileSync(partPath, Buffer.from(await res.arrayBuffer()));
                const ok = await verifyTgz(partPath, version, expectedSha, expectedSize, spawnImpl);
                if (ok.ok) {
                    renameSync(partPath, finalPath);
                    return { ok: true, path: finalPath, attempts: i + 1, size: statSync(finalPath).size };
                }
                throw new Error(ok.error);
            } catch (e) {
                lastErr = String(e?.message ?? e);
                try { rmSync(partPath, { force: true }); } catch { /* 忽略 */ }
            }
        }
        return { ok: false, error: `下载失败（mock 通道全部尝试失败：${lastErr}）` };
    }

    // 并发竞速：每路下到独立临时文件，最先通过完整校验者胜出
    return new Promise((resolve) => {
        let settled = false;
        const children = new Set();
        const tempFiles = new Set();
        let remaining = urls.length;
        const errList = [];

        const cleanupOthers = (winnerChild) => {
            for (const c of children) {
                if (c !== winnerChild) { try { c.kill('SIGKILL'); } catch { /* 忽略 */ } }
            }
            for (const f of tempFiles) { try { rmSync(f, { force: true }); } catch { /* 忽略 */ } }
        };

        urls.forEach((url, idx) => {
            const partPath = `${finalPath}.${process.pid}.race${idx}.part`;
            tempFiles.add(partPath);
            const child = runCurlDownloadChild(url, partPath, maxSeconds, spawnImpl);
            children.add(child.proc);
            child.done.then(async (res) => {
                if (settled) return;
                if (res.ok) {
                    const v = await verifyTgz(partPath, version, expectedSha, expectedSize, spawnImpl);
                    if (v.ok) {
                        settled = true;
                        try { renameSync(partPath, finalPath); } catch { /* 忽略 */ }
                        tempFiles.delete(partPath);
                        cleanupOthers(child.proc);
                        resolve({ ok: true, path: finalPath, attempts: 1, size: statSync(finalPath).size });
                        return;
                    }
                    errList.push(`${url}：${v.error}`);
                } else {
                    errList.push(`${url}：${res.error}`);
                }
            }).catch((e) => { if (!settled) errList.push(String(e?.message ?? e)); })
            .finally(() => {
                remaining -= 1;
                try { rmSync(partPath, { force: true }); } catch { /* 忽略 */ }
                if (!settled && remaining === 0) {
                    resolve({ ok: false, error: `多镜像并发下载均失败：${errList.slice(0, 2).join('；')}` });
                }
            });
        });
    });
}

async function verifyTgz(partPath, version, expectedSha, expectedSize, spawnImpl) {
    try {
        const st = statSync(partPath);
        if (expectedSize !== null && st.size !== expectedSize) return { ok: false, error: `包大小不符（${st.size} ≠ ${expectedSize}）` };
        if (st.size < 50 * 1024) return { ok: false, error: `包太小（${st.size} 字节）` };
        if (expectedSha !== '') {
            const actualSha = createHash('sha256').update(readFileSync(partPath)).digest('hex').toLowerCase();
            if (actualSha !== expectedSha) return { ok: false, error: 'SHA-256 与官方摘要不符' };
        }
        const fd = openSync(partPath, 'r');
        const head = Buffer.alloc(2);
        readSync(fd, head, 0, 2, 0);
        closeSync(fd);
        if (head[0] !== 0x1f || head[1] !== 0x8b) return { ok: false, error: '不是 gzip 包' };
        const innerVer = await readPackageVersionFromTgz(partPath, spawnImpl);
        if (innerVer !== version) return { ok: false, error: `包内版本 ${innerVer} ≠ ${version}` };
        return { ok: true };
    } catch (e) {
        return { ok: false, error: String(e?.message ?? e) };
    }
}

function runCurlDownloadChild(url, dest, maxSeconds, spawnImpl) {
    let proc;
    const done = new Promise((resolve) => {
        try {
            /* 温和失速保护：连续 10 秒 < 8KB/s 才掐断；总上限 maxSeconds 秒 */
            proc = spawnImpl('curl', [
                '-fsSL', '--connect-timeout', '8',
                '--speed-limit', '8192', '--speed-time', '10',
                '--max-time', String(maxSeconds),
                '-o', dest, url,
            ], { stdio: ['ignore', 'pipe', 'pipe'] });
            proc.on('error', (e) => resolve({ ok: false, error: String(e?.message ?? e) }));
            proc.on('close', (code) => resolve(code === 0 ? { ok: true } : { ok: false, error: `curl 退出码 ${code}` }));
        } catch (e) { resolve({ ok: false, error: String(e?.message ?? e) }); }
    });
    return { proc: proc ?? { kill() {} }, done };
}

function readPackageVersionFromTgz(tgzPath, spawnImpl) {
    return new Promise((resolve) => {
        try {
            const child = spawnImpl('tar', ['-xzOf', tgzPath, 'package/package.json'], { stdio: ['ignore', 'pipe', 'pipe'] });
            let out = '';
            child.stdout?.on('data', (d) => { out += d.toString(); });
            child.on('error', () => resolve(null));
            child.on('close', (code) => {
                if (code !== 0) return resolve(null);
                try { resolve(JSON.parse(out)?.version ?? null); } catch { resolve(null); }
            });
        } catch { resolve(null); }
    });
}

async function runInstall(options) {
    const status = await checkForUpdate({ force: options.forceCheck !== false, fetchImpl: options.fetchImpl });
    if (status.error !== undefined) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: status.error };
    }
    if (!status.newer) {
        // 磁盘已经是目标（或更新）版本，只是进程还没重启：明确告诉界面「已装好，需重启」
        const needsRestart = compareVersions(diskPackageVersion(), RUNNING_VERSION_AT_BOOT) > 0;
        return {
            ok: true,
            version: diskPackageVersion(),
            previousVersion: RUNNING_VERSION_AT_BOOT,
            restartRequired: needsRestart,
            alreadyInstalled: true,
        };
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
        JSON.parse(original);
    } catch (e) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: `读取 profile package.json 失败：${String(e?.message ?? e)}` };
    }
    const previousSpecs = readSpecs(JSON.parse(original));
    if (Object.keys(previousSpecs).length === 0) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: 'profile 的 package.json 里没有本插件，无法自动更新' };
    }
    // 备份 package.json / lock（只留最近 3 份）
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = `${pkgPath}.bak-update-${stamp}`;
    try {
        copyFileSync(pkgPath, backupPath);
        const lockPath = join(profileDir, 'pnpm-lock.yaml');
        if (existsSync(lockPath)) { copyFileSync(lockPath, `${lockPath}.bak-update-${stamp}`); pruneUpdateBackups(lockPath, 3); }
        pruneUpdateBackups(pkgPath, 3);
    } catch (e) {
        return { ok: false, restartRequired: false, previousVersion: status.current, error: `更新前备份失败，已取消：${String(e?.message ?? e)}` };
    }

    writeUpdateProgress({ status: 'installing', targetVersion: version, step: '正在下载安装包…' });
    const assetUrl = status.tgzAssetUrl || '';
    const urlToUse = assetUrl || `https://github.com/${REPO}/releases/download/v${version}/${PACKAGE}-${version}.tgz`;
    const downloadFn = options.downloadImpl ?? downloadReleaseTgz;
    const dl = await downloadFn(urlToUse, version, {
        ...options,
        sha256: options.sha256 ?? status.tgzAssetSha256,
        expectedSize: options.expectedSize ?? status.tgzAssetSize,
    });

    if (dl.ok) {
        writeUpdateProgress({ status: 'installing', targetVersion: version, step: '正在解压安装（不运行 pnpm，不动其它插件）…' });
        // ★ 本地解压直接替换已安装目录：绝不运行 pnpm install（pnpm 会去 fetch 其它 git 依赖卡死）
        const pkgDir = options.packageDir ?? join(dirname(fileURLToPath(import.meta.url)), '..');
        const unpack = await unpackTgzToPackageDir(dl.path, pkgDir, options.spawnImpl ?? spawn);
        if (unpack.ok) {
            // ★ 同步 profile 依赖 spec 到新版本（真实缺陷，2026-12-29 用户报障）。
            // 原实现「保持 spec 不动」会让此后任何一次 pnpm install 按旧 spec 把目录重装回旧版本，
            // 表现为「更新后跳回旧版、又重弹更新提示」。
            const needsDurable = Object.values(previousSpecs).some((s) => /^file:.*\.tgz$/i.test(String(s ?? '')));
            let durableTgz = '';
            if (needsDurable) {
                durableTgz = durableTgzPath(version);
                try {
                    mkdirSync(dirname(durableTgz), { recursive: true });
                    copyFileSync(dl.path, durableTgz);   // 持久化新包，供 file: spec 长期引用
                } catch { durableTgz = ''; }
            }
            const sync = syncProfileSpec(pkgPath, previousSpecs, version, durableTgz);
            return {
                ok: true, version, previousVersion: status.current, restartRequired: true, backupPath,
                method: 'local-tgz-unpack',
                specSynced: sync.ok && sync.changed,
                specSyncError: sync.ok ? '' : (sync.error ?? '更新后未能同步依赖 spec，下次 pnpm 安装可能回退'),
                spec: sync.spec,
            };
        }
        // 解压失败：回滚目录并走原 pnpm 兜底
        if (unpack.restored !== true) await unpackTgzToPackageDir(dl.path, pkgDir, options.spawnImpl ?? spawn);
    }

    // ── 兜底：只有下载或本地解压失败时才走 pnpm（加 --prefer-offline 减少其它依赖联网）──
    writeUpdateProgress({ status: 'installing', targetVersion: version, step: '备选方式安装中…' });
    const pkg = JSON.parse(original);
    for (const block of Object.keys(previousSpecs)) pkg[block][PACKAGE] = `github:${REPO}#v${version}`;
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf-8');
    const synced = await runPnpm(profileDir, { spawnImpl: options.spawnImpl, env: options.env, timeoutMs: options.timeoutMs });
    if (!synced.ok) {
        writeFileSync(pkgPath, original, 'utf-8');
        return {
            ok: false, restartRequired: false, previousVersion: status.current, backupPath,
            error: `更新失败，已回滚（已恢复原版本）（原下载问题：${dl.error ?? '解压失败'}；备选安装：${synced.detail}）`,
        };
    }
    return { ok: true, version, previousVersion: status.current, restartRequired: true, backupPath };
}

/** 把校验通过的 .tgz 解压到临时目录，原子替换当前插件目录（失败自动恢复原目录）。 */
function unpackTgzToPackageDir(tgzPath, targetPkgDir, spawnImpl) {
    return new Promise((resolve) => {
        const parent = dirname(targetPkgDir);
        const staging = `${targetPkgDir}.new-${process.pid}-${randomUUID().slice(0, 8)}`;
        const backup = `${targetPkgDir}.old-${process.pid}-${randomUUID().slice(0, 8)}`;
        mkdirSync(staging, { recursive: true });
        const child = spawnImpl('tar', ['-xzf', tgzPath, '-C', staging, '--strip-components=1'], { stdio: ['ignore', 'pipe', 'pipe'] });
        let err = '';
        child.stderr?.on('data', (d) => { err += d.toString(); });
        child.on('error', (e) => { try { rmSync(staging, { recursive: true, force: true }); } catch {} resolve({ ok: false, error: String(e) }); });
        child.on('close', (code) => {
            if (code !== 0 || !existsSync(join(staging, 'package.json'))) {
                try { rmSync(staging, { recursive: true, force: true }); } catch {}
                return resolve({ ok: false, error: `解压失败: ${err.slice(0, 120)}` });
            }
            let movedOld = false;
            try {
                renameSync(targetPkgDir, backup);
                movedOld = true;
                renameSync(staging, targetPkgDir);
                rmSync(backup, { recursive: true, force: true });
                return resolve({ ok: true });
            } catch (e) {
                try { if (movedOld && !existsSync(targetPkgDir)) renameSync(backup, targetPkgDir); } catch {}
                try { rmSync(staging, { recursive: true, force: true }); } catch {}
                return resolve({ ok: false, restored: true, error: String(e?.message ?? e) });
            }
        });
    });
}
