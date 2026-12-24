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
import { currentVersion, compareVersions, summarizeReleaseBody } from './update-check.js';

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
    let memState = { lastSeenVersion: '', lastNoticeId: '', updateMuteDate: '' };
    let announceCache = { at: 0, notice: null };

    function loadState() {
        if (!statePath) return { ...memState };
        try {
            if (!existsSync(statePath)) return { ...memState };
            const raw = JSON.parse(readFileSync(statePath, 'utf-8'));
            return {
                lastSeenVersion: typeof raw?.lastSeenVersion === 'string' ? raw.lastSeenVersion : '',
                lastNoticeId: typeof raw?.lastNoticeId === 'string' ? raw.lastNoticeId : '',
                updateMuteDate: typeof raw?.updateMuteDate === 'string' ? raw.updateMuteDate : '',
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
    function ensureInitialized() {
        const s = loadState();
        if (s.lastSeenVersion === '') {
            return saveState({ lastSeenVersion: currentVersion() });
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

    /** 拉取远程公告（带 30 分钟缓存；force=true 强拉）。 */
    async function fetchAnnouncement(force = false) {
        const now = nowFn();
        if (!force && announceCache.at > 0 && now - announceCache.at < ANNOUNCE_TTL_MS) {
            return announceCache.notice;
        }
        for (const url of NOTICE_URLS) {
            try {
                const raw = await fetchJson(url);
                const notice = normalizeNotice(raw);
                announceCache = { at: now, notice };
                return notice;
            }
            catch (error) {
                logger?.warn?.(`[notice] 拉取公告失败 ${url}: ${String(error?.message ?? error)}`);
            }
        }
        // 全部失败：保留旧缓存（若有），并把时间往后拨 5 分钟避免每次打开都重试两轮。
        announceCache = { at: now - ANNOUNCE_TTL_MS + 5 * 60_000, notice: announceCache.notice };
        return announceCache.notice;
    }

    /** 取指定版本的 Release 简介（优先按 tag 拉，失败返回空串，不阻断弹窗）。 */
    async function fetchVersionNotes(version) {
        const v = String(version ?? '').trim().replace(/^v/, '');
        if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(v)) return '';
        try {
            const data = await fetchJson(`https://api.github.com/repos/${REPO}/releases/tags/v${v}`);
            return summarizeReleaseBody(data?.body, 700);
        }
        catch (error) {
            logger?.warn?.(`[notice] 拉取版本简介失败 v${v}: ${String(error?.message ?? error)}`);
            return '';
        }
    }

    /**
     * 前端打开面板时调一次：返回此刻应该展示的公告 / 更新后简介 / 更新提醒信息。
     * `updateStatus` 由调用方（index.js）传入 `checkForUpdate` 的结果。
     */
    async function getNotices(updateStatus, { force = false } = {}) {
        const state = ensureInitialized();
        const current = currentVersion();
        // 更新后只弹一次：当前版本高于已见版本 ⇒ 有「已更新简介」待展示
        const pendingVersion = compareVersions(current, state.lastSeenVersion) > 0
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
            updateMutedToday: state.updateMuteDate === localDayString(),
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
        }
        else if (kind === 'announcement') {
            const id = typeof body?.id === 'string' ? body.id.trim() : '';
            if (id === '') return { ok: false, msg: '缺少公告 id' };
            patch.lastNoticeId = id;
        }
        else if (kind === 'update') {
            patch.updateMuteDate = body?.muteToday === true ? localDayString() : '';
        }
        else {
            return { ok: false, msg: '未知的 kind' };
        }
        saveState(patch);
        return { ok: true };
    }

    return { getNotices, ack, fetchAnnouncement, fetchVersionNotes, _statePath: statePath };
}
