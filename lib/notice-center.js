/**
 * 公告与版本简介中心（2026-12-24 用户要求）。
 *
 * ## 三个功能
 *
 * 1. **更新前提醒附简介**：`update-check.js` 的 `checkForUpdate` 顺带从 GitHub Release
 *    `body` 提取纯文本摘要，前端更新弹窗直接显示。
 * 2. **更新完成后第一次打开弹一次简介**：后端持久化 `lastSeenVersion`；
 *    当前版本 > `lastSeenVersion`（且 `lastSeenVersion` 非空，首次安装不弹）时给出
 *    当前版本的 Release 简介；用户点关闭/打叉后落盘 `lastSeenVersion = current`，
 *    **重启插件、重启 DSH 都不再弹**，直到下次版本号再次变大。
 * 3. **投递公告**：定时读取仓库根目录的 `notice.json`（`id`/`title`/`content`）。
 *    `id` 非空且与本地落盘的 `lastNoticeId` 不同 ⇒ 前端弹出；
 *    用户点打叉/「知道了」后落盘 `lastNoticeId` ⇒ **只弹这一回，重启也不再弹**。
 *
 * ## 为什么不放 localStorage
 *
 * 网页端（8326）与聊天内嵌页是两个不同的源，`localStorage` 互不共享，且清 WebView
 * 缓存会丢。用户明确要求「重启插件、重启 DSH 也不再弹」⇒ 已读状态必须由后端写文件。
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentVersion, compareVersions, summarizeReleaseBody, findProfileDir } from './update-check.js';

const REPO = 'fjyfyj/dsh-aggregation-free-jy';
/** raw 拉取走 jsDelivr 优先（国内手机直连 raw.githubusercontent 经常超时），失败退 GitHub raw。 */
const NOTICE_URLS = [
    `https://cdn.jsdelivr.net/gh/${REPO}@main/notice.json`,
    `https://raw.githubusercontent.com/${REPO}/main/notice.json`,
];
const STATE_FILE = 'notice-state.json';
const FETCH_TIMEOUT_MS = 8_000;
const ANNOUNCE_TTL_MS = 30 * 60_000;
/** 本地今日日期（YYYY-MM-DD，按本地时区）。 */
export function localDayString(now = new Date()) {
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${m}-${d}`;
}

export async function createNoticeCenter(ctx, options = {}) {
    const logger = ctx?.logger;
    const doFetch = options.fetchImpl ?? fetch;
    const nowFn = options.now ?? (() => Date.now());
    let dir = options.dataDir ?? null;
    if (dir === null) {
        const { resolveJetHubHome, stateDirOf } = await import('./jet-hub-store.js');
        const home = resolveJetHubHome(ctx) ?? null;
        dir = home ? stateDirOf(home, logger) : null;
    }
    const statePath = dir ? join(dir, STATE_FILE) : null;
    let memState = { lastSeenVersion: '', lastNotifiedVersion: '', lastNoticeId: '', updateMuteDate: '', updateMuteVersion: '' };
    let announceCache = { at: 0, notice: null };

    function loadState() {
        if (!statePath) return { ...memState };
        try {
            if (!existsSync(statePath)) return { lastNotifiedVersion: '', ...memState };
            const raw = JSON.parse(readFileSync(statePath, 'utf-8'));
            return {
                lastSeenVersion: typeof raw?.lastSeenVersion === 'string' ? raw.lastSeenVersion : '',
                lastNotifiedVersion: typeof raw?.lastNotifiedVersion === 'string' ? raw.lastNotifiedVersion : '',
                lastNoticeId: typeof raw?.lastNoticeId === 'string' ? raw.lastNoticeId : '',
                updateMuteDate: typeof raw?.updateMuteDate === 'string' ? raw.updateMuteDate : '',
                updateMuteVersion: typeof raw?.updateMuteVersion === 'string' ? raw.updateMuteVersion : '',
            };
        }
        catch (error) {
            logger?.warn?.(`[notice] 读取已读状态失败，按空处理: ${String(error?.message ?? error)}`);
            return { ...memState };
        }
    }

    function saveState(patch) {
        const next = { ...loadState(), ...patch };
        memState = next;
        if (!statePath) return next;
        try {
            mkdirSync(dirname(statePath), { recursive: true });
            // 唯一临时名 + 原子 rename：与 combo-store / points-ledger 同一约定，防并发丢写。
            const tmp = `${statePath}.${process.pid}.${randomUUID()}.tmp`;
            writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
            renameSync(tmp, statePath);
        }
        catch (error) {
            logger?.warn?.(`[notice] 写已读状态失败: ${String(error?.message ?? error)}`);
        }
        return next;
    }

    /** 首次运行初始化：把当前版本记为已见（刚装上 2.5.19 的用户不该看到「已更新」）。 */
    /** 从 profile package.json 的依赖 spec 里读出上次安装的版本号（如 `2.5.18.tgz` / `#v2.5.18`）。 */
    function detectInstalledSpecVersion() {
        try {
            if (typeof options.profileSpecVersion === 'string') return options.profileSpecVersion;
            const dir = findProfileDir();
            if (!dir) return '';
            const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));
            const spec = String(pkg?.dependencies?.['dsh-aggregation-free-jy'] ?? '');
            const m = /(?:-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.tgz|#v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?))/.exec(spec);
            return m ? (m[1] ?? m[2]) : '';
        } catch {
            return '';
        }
    }

    function ensureInitialized() {
        const s = loadState();
        if (s.lastSeenVersion === '') {
            const current = currentVersion();
            /* 区分「首次全新安装」和「升级到带通知功能的新版本」：
               若 profile package.json 声明的还是旧版本号（如 2.5.18），说明是刚升级上来的 ⇒ 弹一次更新简介；
               查不到旧版本声明（真正的首次安装）才记为已通知，避免新装用户看到莫名其妙的「已更新」。 */
            const specVer = detectInstalledSpecVersion();
            const upgraded = specVer !== '' && compareVersions(current, specVer) > 0;
            return saveState({ lastSeenVersion: upgraded ? specVer : current, lastNotifiedVersion: upgraded ? specVer : current });
        }
        if (s.lastNotifiedVersion === '' && s.lastSeenVersion !== currentVersion()) {
            /* 老版本升级上来：还没通知过更新简介 ⇒ 把已通知版本留在旧版本上，
               让当前版本触发一次简介弹窗（修复 2026-12-25 报障：升级后第一次打开不弹详情）。 */
            return saveState({ lastNotifiedVersion: s.lastSeenVersion });
        }
        return s;
    }

    async function fetchJson(url) {
        const res = await doFetch(url, {
            headers: { accept: 'application/json', 'user-agent': 'dsh-aggregation-free-jy/notice' },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    }

    /** 校验并归一远程公告：id 必须是非空字符串，否则视为「无公告」。 */
    function normalizeNotice(raw) {
        const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
        const title = typeof raw?.title === 'string' ? raw.title.trim() : '';
        const content = typeof raw?.content === 'string' ? raw.content.trim() : '';
        if (id === '' || (title === '' && content === '')) return null;
        return { id, title: title || '公告', content, publishedAt: String(raw?.publishedAt ?? '') };
    }

    /** 公告缓存持久化文件（重启后仍记得上次拉到的公告，断网重启也不丢）。 */
    function annCachePath() {
        return dir ? join(dir, 'notice-cache.json') : null;
    }
    function notesCachePath() {
        return dir ? join(dir, 'notes-cache.json') : null;
    }

    // 初始化时尝试从落盘缓存恢复上次的公告
    try {
        const cp = annCachePath();
        if (cp && existsSync(cp)) {
            const saved = JSON.parse(readFileSync(cp, 'utf-8'));
            const notice = normalizeNotice(saved?.notice);
            if (notice !== null) announceCache = { at: Number(saved.at) || 0, notice };
        }
    } catch { /* 缓存文件损坏忽略 */ }

    function persistAnnouncementCache() {
        const cp = annCachePath();
        if (!cp) return;
        try {
            mkdirSync(dirname(cp), { recursive: true });
            writeFileSync(cp, JSON.stringify({ at: announceCache.at, notice: announceCache.notice }, null, 2), 'utf-8');
        } catch { /* 写缓存失败不影响主流程 */ }
    }

    /**
     * 拉单个源的公告（带超时与防缓存参数）。
     * 返回 { ok: true, notice: 非空公告或 null } 或 { ok: false }。
     */
    async function fetchOneNoticeSource(url, timeoutMs) {
        const sep = url.includes('?') ? '&' : '?';
        const bust = `${url}${sep}_t=${Date.now()}`;
        try {
            const res = await doFetch(bust, {
                headers: { accept: 'application/json', 'cache-control': 'no-cache', 'pragma': 'no-cache', 'user-agent': 'dsh-aggregation-free-jy/notice' },
                signal: AbortSignal.timeout(timeoutMs),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const raw = await res.json();
            return { ok: true, notice: normalizeNotice(raw) };
        } catch (error) {
            return { ok: false, error: String(error?.message ?? error) };
        }
    }

    /**
     * 拉取远程公告（稳妥双源策略，2026-12-25 针对国内 GitHub 网络波动设计）。
     *
     * 策略：
     * - **jsDelivr（CDN）与 GitHub raw 同时并发发出请求**（避免串行干等 8 秒超时）。
     * - jsDelivr 先返回**非空公告** ⇒ 立即采用（约 0.5~1.5s 出结果，最快体验）；
     * - jsDelivr 返回**空公告 / 失败 / 超时** ⇒ 必须等 GitHub raw 的结果再下结论：
     *   raw 拉到非空公告就用 raw 的（解决 CDN 旧空缓存盖住新公告）；两边都空才算「无公告」。
     * - 全部失败（断网 / 超时）⇒ 用内存或落盘的上次公告缓存，绝不因为网络波动让已读/未读状态乱跳。
     */
    async function fetchAnnouncement(force = false) {
        const now = nowFn();
        if (!force && announceCache.at > 0 && now - announceCache.at < ANNOUNCE_TTL_MS) {
            return announceCache.notice;
        }
        const jsdUrl = NOTICE_URLS.find((u) => u.includes('jsdelivr')) ?? NOTICE_URLS[0];
        const rawUrl = NOTICE_URLS.find((u) => u.includes('raw.githubusercontent')) ?? NOTICE_URLS[1];

        // 并发发起两路请求（jSD 5s 超时，raw 6s 超时）。
        // 两源都等非空结果对比：jsDelivr CDN 缓存可达数小时（2026-12-27 实测改公告后 raw 已新、jSD 仍是 3 天前旧 id），
        // 若旧公告「先返回非空就直接用」会永远盖住新公告、用户永远收不到。
        const jsdP = fetchOneNoticeSource(jsdUrl, 5000);
        const rawP = fetchOneNoticeSource(rawUrl, 6000);

        const jsd = await jsdP;
        /* raw 最多给 1.2s 窗口与 jsDelivr 对比新旧：正常源站 0.3~0.8s 即回，足够拦住 CDN 旧缓存；
           raw 超时挂起（弱网）时绝不让用户干等 5s+，直接用 jsDelivr 结果。 */
        let raw = null;
        if (jsd.ok && jsd.notice !== null) {
            raw = await Promise.race([
                rawP,
                new Promise((resolve) => { setTimeout(() => resolve(null), 1200); }),
            ]);
            rawP.catch(() => {});
        } else {
            raw = await rawP;
        }
        if (jsd.ok && jsd.notice !== null && raw && raw.ok && raw.notice !== null) {
            /* 两边都有公告但 id 不同：优先取 publishedAt 更晚的那份；publishedAt 相同或缺失时，
               raw（源站直出、不经 CDN）更接近最新提交，优先 raw。 */
            const pa = String(jsd.notice.publishedAt ?? '').slice(0, 10);
            const pb = String(raw.notice.publishedAt ?? '').slice(0, 10);
            const chosen = (pb >= pa ? raw.notice : jsd.notice);
            announceCache = { at: now, notice: chosen };
            persistAnnouncementCache();
            return chosen;
        }
        if (jsd.ok && jsd.notice !== null) {
            announceCache = { at: now, notice: jsd.notice };
            persistAnnouncementCache();
            return jsd.notice;
        }

        // jSD 是空公告或失败：用 raw 的结果定夺（上面已 await 过 rawP）
        if (raw.ok && raw.notice !== null) {
            announceCache = { at: now, notice: raw.notice };
            persistAnnouncementCache();
            return raw.notice;
        }
        if (jsd.ok || raw.ok) {
            // 至少一个源明确回答「当前没有公告」，且另一边也没给出非空公告
            announceCache = { at: now, notice: null };
            persistAnnouncementCache();
            return null;
        }
        // 两个源都请求失败（网络波动）：保留上次缓存（内存或落盘），缓存期缩短到 5 分钟后重试
        announceCache = { at: now - ANNOUNCE_TTL_MS + 5 * 60_000, notice: announceCache.notice };
        return announceCache.notice;
    }

    /** 从 CHANGELOG.md 正文里提取某个版本的段落。 */
    function extractChangelogSection(changelogText, version) {
        const lines = String(changelogText ?? '').split(/\r?\n/);
        const target = version.replace(/^v/, '');
        let collecting = false;
        const picked = [];
        for (const line of lines) {
            if (/^##\s+/.test(line)) {
                if (collecting) break;
                collecting = line.includes(target);
                continue;
            }
            if (collecting) picked.push(line);
        }
        return summarizeReleaseBody(picked.join('\n'), 700);
    }

    function readCachedNotes(version) {
        try {
            const cp = notesCachePath();
            if (!cp || !existsSync(cp)) return '';
            const all = JSON.parse(readFileSync(cp, 'utf-8'));
            const v = String(all?.[version] ?? '');
            return v.trim() !== '' ? v : '';
        } catch { return ''; }
    }

    function saveCachedNotes(version, notes) {
        try {
            const cp = notesCachePath();
            if (!cp) return;
            mkdirSync(dirname(cp), { recursive: true });
            let all = {};
            try { if (existsSync(cp)) all = JSON.parse(readFileSync(cp, 'utf-8')); } catch { all = {}; }
            all[version] = notes;
            // 只保留最近 10 个版本，防止文件无限增长
            const keys = Object.keys(all);
            while (keys.length > 10) delete all[keys.shift()];
            writeFileSync(cp, JSON.stringify(all, null, 2), 'utf-8');
        } catch { /* 写缓存失败忽略 */ }
    }

    /** 取指定版本的更新简介：本地 CHANGELOG 优先 → GitHub Release → 远端 CHANGELOG（双源并发）→ 本地历史缓存兜底。 */
    async function fetchVersionNotes(version) {
        const v = String(version ?? '').trim().replace(/^v/, '');
        if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(v)) return '';
        // 1) 本地 CHANGELOG.md（对未发布版本或随包更新版本最快最稳）
        try {
            const localCl = join(dirname(fileURLToPath(import.meta.url)), '..', 'CHANGELOG.md');
            if (existsSync(localCl)) {
                const notes = extractChangelogSection(readFileSync(localCl, 'utf-8'), v);
                if (notes !== '') {
                    saveCachedNotes(v, notes);
                    return notes;
                }
            }
        } catch { /* 忽略 */ }

        // 2) GitHub Release API（api.github.com 国内通常最稳）
        try {
            const data = await fetchJson(`https://api.github.com/repos/${REPO}/releases/tags/v${v}`);
            const notes = summarizeReleaseBody(data?.body);
            if (notes !== '') {
                saveCachedNotes(v, notes);
                return notes;
            }
        } catch (error) {
            logger?.warn?.(`[notice] 拉取 Release 简介失败 v${v}（尝试兜底）: ${String(error?.message ?? error)}`);
        }

        // 3) 远端 CHANGELOG：raw 与 jsDelivr 并发拉，取第一个成功的
        const remoteClUrls = [
            `https://cdn.jsdelivr.net/gh/${REPO}@main/CHANGELOG.md?_t=${Date.now()}`,
            `https://raw.githubusercontent.com/${REPO}/main/CHANGELOG.md?_t=${Date.now()}`,
        ];
        const fetchCl = async (url) => {
            try {
                const res = await doFetch(url, {
                    headers: { accept: 'text/plain', 'user-agent': 'dsh-aggregation-free-jy/notice' },
                    signal: AbortSignal.timeout(5000),
                });
                if (!res.ok) return '';
                return extractChangelogSection(await res.text(), v);
            } catch { return ''; }
        };
        // 并发两个都跑完，优先用非空结果（raw 的结果不被缓存滞后影响）
        const results = await Promise.all(remoteClUrls.map(fetchCl));
        for (const n of results) {
            if (n !== '') {
                saveCachedNotes(v, n);
                return n;
            }
        }

        // 4) 本地历史缓存兜底（网络波动拉不到时，显示上次成功拉到的内容，绝不空白）
        return readCachedNotes(v);
    }

    /**
     * 前端打开面板时调一次：返回此刻应该展示的公告 / 更新后简介 / 更新提醒信息。
     * `updateStatus` 由调用方（index.js）传入 `checkForUpdate` 的结果。
     */
    async function getNotices(updateStatus, { force = false } = {}) {
        const state = ensureInitialized();
        const current = currentVersion();
        /* 更新后只弹一次：当前版本还没弹过更新简介 ⇒ 展示一次。
           首次安装时 ensureInitialized 会把 lastNotifiedVersion 设为 current，新装用户不会弹。
           ⚠️ 必须是「当前版本 > 已通知版本」才弹（2026-12-29 用户报障）：
           只判「不等于」时，若插件目录被 pnpm 按旧 spec 重装回旧版本（版本回退），
           会拿更小的旧版本号反向弹「已更新到 v2.5.23」，同时更新检查又弹「发现新版本 v2.5.25」，
           两个提示同屏错乱。版本回退时绝不弹「已更新」。 */
        const pendingVersion = compareVersions(current, state.lastNotifiedVersion) > 0
            ? { version: current, notes: '' }
            : null;
        // 新公告（未读）
        let pendingAnnouncement = null;
        try {
            const ann = await fetchAnnouncement(force);
            if (ann !== null && ann.id !== state.lastNoticeId) pendingAnnouncement = ann;
        }
        catch { /* 公告拉不到不影响其它弹窗 */ }
        return {
            current,
            update: updateStatus ?? null,
            /* 「今日不再提醒」只对**同一个版本**生效（2026-12-25 用户报障修复）：
               原实现只存日期，导致「今天对 2.5.20 点了不再提醒，后面出 2.5.21 也不弹」。
               现在必须 日期==今天 且 静音版本 == 当前线上最新版本 才不弹；
               旧记录里没有 updateMuteVersion（纯日期静音）不压制新出现的版本提醒。 */
            updateMutedToday: (state.updateMuteDate !== '' && state.updateMuteDate === localDayString()
                && state.updateMuteVersion !== ''
                && typeof updateStatus?.latest === 'string'
                && state.updateMuteVersion === updateStatus.latest),
            pendingVersion,
            pendingAnnouncement,
        };
    }

    /**
     * 弹窗关闭/已读回执（全部落盘）。
     * @param {{kind: string, id?: string, muteToday?: boolean}} body
     */
    function ack(body) {
        const kind = body?.kind;
        const patch = {};
        if (kind === 'version') {
            patch.lastSeenVersion = currentVersion();
            patch.lastNotifiedVersion = currentVersion();
        }
        else if (kind === 'announcement') {
            const id = typeof body?.id === 'string' ? body.id.trim() : '';
            if (id === '') return { ok: false, msg: '缺少公告 id' };
            patch.lastNoticeId = id;
        }
        else if (kind === 'update') {
            if (body?.muteToday === true) {
                patch.updateMuteDate = localDayString();
                /* 记住是对哪个版本点的「今日不再提醒」 */
                patch.updateMuteVersion = typeof body?.version === 'string' && body.version.trim() !== ''
                    ? body.version.trim() : '';
            } else {
                patch.updateMuteDate = '';
                patch.updateMuteVersion = '';
            }
        }
        else {
            return { ok: false, msg: '未知的 kind' };
        }
        saveState(patch);
        return { ok: true };
    }

    return { getNotices, ack, fetchAnnouncement, fetchVersionNotes, _statePath: statePath };
}
