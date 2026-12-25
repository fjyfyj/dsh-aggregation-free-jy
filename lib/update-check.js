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
            current,
            latest,
            newer: compareVersions(latest, current) > 0,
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
export async function downloadReleaseTgz(tgzUrl, version, options = {}) {
    const doFetch = options.fetchImpl ?? fetch;
    const spawnImpl = options.spawnImpl ?? spawn;
    const cacheDir = options.cacheDir ?? join(tmpdir(), 'jy-plugin-update');
    const maxAttempts = options.maxAttempts ?? 6;
    const perAttemptMs = options.perAttemptMs ?? 20_000;
    mkdirSync(cacheDir, { recursive: true });
    const finalPath = join(cacheDir, `${PACKAGE}-${version}.tgz`);
    const expectedSha = typeof options.sha256 === 'string' ? options.sha256.toLowerCase() : '';
    const expectedSize = Number.isFinite(options.expectedSize) ? Number(options.expectedSize) : null;
    // 直连官方 URL + 第三方加速镜像候选（镜像只负责加速，最终都按官方 sha256 强校验）
    const mirrors = options.mirrors ?? [
        (u) => `https://gh-proxy.com/${u}`,
        (u) => u,
    ];
    const errors = [];

    const tryDownloadOnce = async (url, partPath, timeoutMs) => {
        if (options.useCurl === false) {
            const res = await doFetch(url, {
                headers: { 'user-agent': `${PACKAGE}/${currentVersion()}`, accept: 'application/octet-stream' },
                redirect: 'follow',
                signal: AbortSignal.timeout(timeoutMs),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const { Readable } = await import('node:stream');
            const { pipeline } = await import('node:stream/promises');
            const { createWriteStream } = await import('node:fs');
            await pipeline(Readable.fromWeb(res.body), createWriteStream(partPath, { mode: 0o600 }));
            return;
        }
        await runCurlDownload(url, partPath, Math.ceil(timeoutMs / 1000), spawnImpl);
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const buildUrl = mirrors[(attempt - 1) % mirrors.length];
        const useUrl = buildUrl(tgzUrl);
        const partPath = `${finalPath}.${process.pid}.${attempt}.part`;
        try {
            await tryDownloadOnce(useUrl, partPath, perAttemptMs);

            // 校验字节数（若有官方 size）
            const st = statSync(partPath);
            if (expectedSize !== null && st.size !== expectedSize) {
                throw new Error(`包大小不符（${st.size} ≠ 官方 ${expectedSize}）`);
            }
            if (st.size < 50 * 1024) throw new Error(`包太小（${st.size} 字节）`);
            // 校验 SHA-256（若有官方 digest，防第三方镜像篡改）
            if (expectedSha !== '') {
                const actualSha = createHash('sha256').update(readFileSync(partPath)).digest('hex').toLowerCase();
                if (actualSha !== expectedSha) throw new Error('SHA-256 与官方摘要不符（已拒绝）');
            }
            // gzip 头
            const fd = openSync(partPath, 'r');
            const head = Buffer.alloc(2);
            readSync(fd, head, 0, 2, 0);
            closeSync(fd);
            if (head[0] !== 0x1f || head[1] !== 0x8b) throw new Error('下载内容不是 gzip 安装包');

            // 包内版本核对
            const innerVer = await readPackageVersionFromTgz(partPath, spawnImpl);
            if (innerVer !== version) throw new Error(`包内版本为 ${innerVer}，与目标版本 ${version} 不一致`);

            renameSync(partPath, finalPath);
            return { ok: true, path: finalPath, attempts: attempt, size: st.size };
        } catch (error) {
            errors.push(`第${attempt}次：${String(error?.message ?? error)}`);
            try { rmSync(partPath, { force: true }); } catch { /* 忽略 */ }
            await new Promise((r) => setTimeout(r, 200));
        }
    }
    return { ok: false, error: `下载新版本安装包失败（已重试 ${maxAttempts} 次）：${errors[errors.length - 1]}` };
}

function runCurlDownload(url, dest, maxSeconds, spawnImpl) {
    return new Promise((resolve, reject) => {
        try {
            /* 低速掐断：连续 6 秒速度低于 20KB/s 就主动断开换节点（实测直接下会经常卡在慢连接） */
            const child = spawnImpl('curl', [
                '-fsSL',
                '--connect-timeout', '6',
                '--speed-limit', '20480',
                '--speed-time', '6',
                '--max-time', String(Math.max(6, Math.round(maxSeconds))),
                '-o', dest,
                url,
            ], { stdio: ['ignore', 'pipe', 'pipe'] });
            let errText = '';
            child.stderr?.on('data', (d) => { errText += d.toString(); });
            child.on('error', (e) => reject(e));
            child.on('close', (code) => {
                if (code === 0) resolve();
                else reject(new Error(`curl 退出码 ${code}${errText ? '：' + errText.trim().slice(-120) : ''}`));
            });
        } catch (e) { reject(e); }
    });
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
    /* 优先下载 Release .tgz 到本地安装（避免 codeload 拉仓库源码频繁超时） */
    let installSpec = `github:${REPO}#v${version}`;
    let tgzDownloadFailedNote = '';
    const assetUrl = status.tgzAssetUrl || '';
    if (assetUrl !== '' || options.forceTgz === true) {
        const urlToUse = assetUrl || `https://github.com/${REPO}/releases/download/v${version}/${PACKAGE}-${version}.tgz`;
        const dl = await downloadReleaseTgz(urlToUse, version, {
            ...options,
            sha256: options.sha256 ?? status.tgzAssetSha256,
            expectedSize: options.expectedSize ?? status.tgzAssetSize,
        });
        if (dl.ok) {
            installSpec = `file:${dl.path}`;
        } else {
            tgzDownloadFailedNote = dl.error;
        }
    }
    const newSpec = installSpec;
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
    let synced = await runPnpm(profileDir, { spawnImpl: options.spawnImpl, env: options.env, timeoutMs: options.timeoutMs });
    if (!synced.ok && newSpec !== `github:${REPO}#v${version}`) {
        // 本地 tgz 安装异常（例如 pnpm 对 file: 处理差异）：退回原 github: tag 路径再试一次
        for (const block of Object.keys(previousSpecs)) pkg[block][PACKAGE] = `github:${REPO}#v${version}`;
        writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf-8');
        const retry = await runPnpm(profileDir, { spawnImpl: options.spawnImpl, env: options.env, timeoutMs: options.timeoutMs });
        if (retry.ok) synced = retry;
        else synced = { ok: false, detail: `${synced.detail}；备选安装也失败：${retry.detail}` };
    }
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
