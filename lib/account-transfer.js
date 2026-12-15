import { randomUUID, randomBytes, createCipheriv, createDecipheriv, scryptSync } from 'node:crypto';
import { mkdir, writeFile, rename, unlink, link, readFile, stat, copyFile, realpath } from 'node:fs/promises';
import { dirname, basename, join, resolve, sep } from 'node:path';
import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { accountIdentityKey, assertBackupPayload, exportBackup } from './backup.js';
import { providerOfAccountRef, sanitizeAccounts } from './jet-hub-store.js';
import { qoderWebRefName } from './qoder-web-usage.js';

export const TRANSFER_MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_ROOTS = ['/sdcard', '/root/手机存储', '/storage/emulated/0'];
async function checkRealPath(path, parent = false) {
    let real;
    try { real = await realpath(parent ? dirname(path) : path); }
    catch (error) { if (error?.code === 'ENOENT') return; throw error; }
    const final = parent ? join(real, basename(path)) : real;
    if (!ALLOWED_ROOTS.some((root) => final === root || final.startsWith(root + sep)))
        throw new Error('路径指向了允许目录之外，已拒绝访问');
}

export function safeTransferPath(input) {
    const value = String(input ?? '').trim();
    if (value === '') throw new Error('请填写导出路径');
    if (!value.startsWith('/')) throw new Error('请填写绝对路径，例如 /sdcard/Download/DSH-Go/accounts.json');
    const path = resolve(value);
    if (!ALLOWED_ROOTS.some((root) => path === root || path.startsWith(root + sep)))
        throw new Error('为保护数据，只允许导出到 /sdcard 或 /root/手机存储');
    return path;
}

async function identities(accounts, credentials) {
    const map = new Map();
    for (const entry of accounts) {
        try {
            const raw = await credentials.resolve(credentialRef(entry.credentialRef));
            const key = raw ? accountIdentityKey(entry.provider, raw.value) : undefined;
            if (key) map.set(entry.id, key);
        } catch { /* 单条读不到不阻断其余账号 */ }
    }
    return map;
}

function accountView(entry, existingIds, existingIdentities, creds) {
    const identity = existingIdentities.get(entry.id) ?? (creds[entry.credentialRef]
        ? accountIdentityKey(entry.provider, creds[entry.credentialRef]) : undefined);
    const byId = existingIds.has(entry.id) && (identity === undefined || !existingIdentities.has(entry.id) || existingIdentities.get(entry.id) === identity);
    const byIdentity = identity !== undefined && new Set(existingIdentities.values()).has(identity);
    return {
        id: entry.id, provider: entry.provider, nickname: entry.nickname,
        enabled: entry.enabled !== false, hasCredential: typeof creds[entry.credentialRef] === 'string',
        expired: typeof entry.expiresAt === 'number' && entry.expiresAt > 0 && entry.expiresAt <= Date.now(),
        conflict: byId || byIdentity,
    };
}

export async function transferInventory(pool, credentials) {
    const state = pool.getStateSnapshot();
    return Promise.all(state.accounts.map(async (entry) => {
        let hasCredential = false;
        try { hasCredential = (await credentials.resolve(credentialRef(entry.credentialRef))) !== undefined; } catch { /* 缺失 */ }
        return { id: entry.id, provider: entry.provider, nickname: entry.nickname,
            enabled: entry.enabled !== false, hasCredential, conflict: false,
            expired: typeof entry.expiresAt === 'number' && entry.expiresAt > 0 && entry.expiresAt <= Date.now() };
    }));
}

function encryptPayload(payload, password) {
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = scryptSync(password, salt, 32);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
    return { encryption: 'aes-256-gcm-scrypt', salt: salt.toString('base64'), iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'), data: body.toString('base64') };
}

function decryptPayload(raw, password) {
    if (typeof password !== 'string' || password.length < 6) throw new Error('密码至少 6 位');
    if (raw.encryption !== 'aes-256-gcm-scrypt') throw new Error('不支持的加密格式');
    const decipher = createDecipheriv('aes-256-gcm', scryptSync(password, Buffer.from(raw.salt, 'base64'), 32), Buffer.from(raw.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(raw.data, 'base64')), decipher.final()]).toString('utf8'));
}

export async function exportTransfer(pool, credentials, options = {}) {
    if (options.password !== undefined && options.password !== '' && String(options.password).length < 6)
        throw new Error('加密密码至少 6 位');
    const requested = Array.isArray(options.accountIds)
        ? options.accountIds.filter((id) => typeof id === 'string' && id) : [];
    if (new Set(requested).size === 0) throw new Error('请至少勾选一个账号');
    const result = await exportBackup(pool, credentials, { accountIds: requested });
    const payload = {
        ...result.payload,
        kind: 'account-transfer',
        accounts: result.payload.accounts.map(({ modelRateLimits, panelReason, ...entry }) => ({ ...entry })),
        disabledModels: {}, permanentLocks: {}, loomyPermanentLocked: false,
    };
    // qoder/qodercn 网页领取记录挂在账号凭据的派生 ref 上，换机时也要跟着走。
    const sidecars = {};
    for (const entry of payload.accounts) {
        if (entry.provider !== 'qoder' && entry.provider !== 'qodercn') continue;
        try {
            const raw = await credentials.resolve(credentialRef(qoderWebRefName(entry.credentialRef)));
            if (raw) sidecars[entry.credentialRef] = raw.value;
        } catch { /* 没有网页凭据不是错误 */ }
    }
    payload.sidecars = sidecars;
    const path = safeTransferPath(options.path || '/sdcard/Download/DSH-Go/accounts.json');
    const overwrite = options.overwrite === true;
    await mkdir(dirname(path), { recursive: true });
    await checkRealPath(path, true);
    const temp = `${path}.${process.pid}.${randomUUID()}.tmp`;
    const content = JSON.stringify(options.password ? encryptPayload(payload, options.password) : payload, null, 2);
    try {
        await writeFile(temp, content, { mode: 0o600, flag: 'wx' });
        if (overwrite) await rename(temp, path);
        else {
            // /sdcard（FUSE）不允许 hardlink ⇒ 用 COPYFILE_EXCL：目标存在即拒绝。
            await copyFile(temp, path, 1); // COPYFILE_EXCL
            await unlink(temp);
        }
    }
    finally {
        // 失败时不留敏感临时文件。
        await unlink(temp).catch(() => {});
    }
    return { path, accounts: payload.accounts.length, warnings: result.warnings };
}

export async function readTransferFile(input) {
    const path = safeTransferPath(input);
    await checkRealPath(path);
    const info = await stat(path);
    if (!info.isFile() || info.size > TRANSFER_MAX_BYTES) throw new Error('请选择 8 MiB 以内的账号包文件');
    try { return JSON.parse(await readFile(path, 'utf8')); }
    catch (error) { throw new Error('账号包不是有效 JSON：' + String(error?.message ?? error)); }
}

/**
 * 界面里从系统文件管理器挑到的账号包文本 → 对象。
 *
 * ## 为什么需要这条入口（2026-12-05）
 *
 * 导入界面原来只有「账号包路径」输入框：手机上得先知道文件落在 /sdcard 哪个目录，
 * 还得手打完整路径。改成点按钮从文件管理器挑文件后，WebView 只给出文件**内容**，
 * 拿不到宿主路径（`content://` URI 也映射不回 `/sdcard` 挂载点），
 * 所以内容必须能绕过 `safeTransferPath` 直接进来。
 *
 * ## ⚠️ 大小上限与路径入口不同
 *
 * 路径入口读的是本机文件，8 MiB 没问题；内容入口要多过一次 UI 网关，
 * 而网关对 `/dsh/*` 的请求体上限是 `MAX_UI_BODY_BYTES = 1e6`
 * （见 `openai-gateway/server.js`）。这里取 384 KiB：就算正文全是需要转义的字符，
 * `JSON.stringify` 后翻倍也才 768 KiB，仍低于 1 MB；又足够装下几百个账号凭据。
 * 超了不静默截断，直接让用户改用手填路径。
 */
export const TRANSFER_CONTENT_MAX_BYTES = 384 * 1024;

export function parseTransferContent(content) {
    const text = typeof content === 'string' ? content : '';
    if (text.trim() === '')
        throw new Error('请先选择账号包文件');
    if (Buffer.byteLength(text, 'utf8') > TRANSFER_CONTENT_MAX_BYTES)
        throw new Error('账号包超过 384 KiB，无法直接上传；请先用「路径」方式导入');
    try { return JSON.parse(text); }
    catch (error) { throw new Error('账号包不是有效 JSON：' + String(error?.message ?? error)); }
}

/** 导入入口统一读法：优先用界面选中的文件内容，没选文件才退回手填路径。 */
export async function readTransferInput(options) {
    if (typeof options?.content === 'string' && options.content.trim() !== '')
        return parseTransferContent(options.content);
    return await readTransferFile(options?.path);
}

export async function previewTransfer(pool, credentials, raw, password) {
    if (raw?.encryption) raw = decryptPayload(raw, password);
    assertBackupPayload(raw);
    if (!Array.isArray(raw.accounts) || raw.accounts.length === 0) throw new Error('账号包里没有账号');
    const accounts = sanitizeAccounts(raw.accounts);
    const state = pool.getStateSnapshot();
    const existingIdentities = await identities(state.accounts, credentials);
    const ids = new Set(state.accounts.map((a) => a.id));
    return {
        exportedAt: raw.exportedAt,
        accounts: accounts.map((entry) => accountView(entry, ids, existingIdentities, raw.credentials)),
    };
}

export async function importTransfer(pool, credentials, raw, options = {}) {
    if (raw?.encryption) raw = decryptPayload(raw, options.password);
    assertBackupPayload(raw);
    if (options.confirmed !== true) throw new Error('请先预览并确认导入');
    const selected = new Set(Array.isArray(options.accountIds) ? options.accountIds : []);
    const policy = options.conflictPolicy === 'overwrite' ? 'overwrite' : 'skip';
    if (selected.size === 0) throw new Error('请至少勾选一个账号');
    const candidates = sanitizeAccounts(raw.accounts).filter((entry) => selected.has(entry.id));
    if (candidates.length === 0) throw new Error('选中的账号不在账号包中');
    const current = pool.readAccounts().map((entry) => ({ ...entry }));
    const before = pool.readAccounts().map((entry) => ({ ...entry }));
    const existingIdentities = await identities(current, credentials);
    const refOwners = new Map(current.map((a) => [a.credentialRef, a.id]));
    const accepted = [], skipped = [], replacedRefs = [], writtenRefs = [];
    for (const entry of candidates) {
        const rawCredential = raw.credentials?.[entry.credentialRef];
        if (typeof rawCredential !== 'string') {
            skipped.push({ id: entry.id, reason: '缺少凭据' }); continue;
        }
        try { JSON.parse(rawCredential); }
        catch { skipped.push({ id: entry.id, reason: '凭据不是有效 JSON' }); continue; }
        const refProvider = providerOfAccountRef(entry.credentialRef);
        if (refProvider !== undefined && refProvider !== entry.provider) {
            skipped.push({ id: entry.id, reason: '凭据与渠道不匹配' }); continue;
        }
        const identity = accountIdentityKey(entry.provider, raw.credentials[entry.credentialRef]);
        const sameId = current.find((a) => a.id === entry.id && a.provider === entry.provider && (!identity || !existingIdentities.has(a.id) || existingIdentities.get(a.id) === identity));
        const sameIdentity = identity ? current.find((a) => existingIdentities.get(a.id) === identity) : undefined;
        const existing = sameIdentity ?? sameId;
        if (existing) {
            if (policy === 'skip') { skipped.push({ id: entry.id, reason: '账号已存在' }); continue; }
            const old = current.findIndex((a) => a.id === existing.id);
            current[old] = { ...entry, id: existing.id };
            if (!refOwners.has(entry.credentialRef)) refOwners.set(entry.credentialRef, existing.id);
            replacedRefs.push(existing.credentialRef);
            if (entry.provider === 'qoder' || entry.provider === 'qodercn') replacedRefs.push(qoderWebRefName(existing.credentialRef));
            accepted.push(current[old]);
            existingIdentities.set(existing.id, identity);
            continue;
        }
        const next = { ...entry, id: `${entry.provider}-${randomUUID()}` };
        current.push(next);
        if (identity) existingIdentities.set(next.id, identity);
        accepted.push(next);
    }
    let credentialsWritten = 0;
    try {
    for (const entry of accepted) {
        const rawRef = sanitizeAccounts([entry])[0].credentialRef;
        // 总是写新 ref，绝不复用来源手机的 ref，也不覆盖本机任何现有凭据。
        const ref = `${entry.provider.toUpperCase()}_ACCOUNT_${randomUUID().replaceAll('-', '')}`;
        if (refOwners.has(ref)) throw new Error('凭据引用冲突，请重试');
        await credentials.set(credentialRef(ref), raw.credentials[rawRef]);
        entry.credentialRef = ref;
        refOwners.set(ref, entry.id);
        credentialsWritten++;
        writtenRefs.push(ref);
        if (entry.provider === 'qoder' || entry.provider === 'qodercn') {
            const oldRaw = raw.sidecars?.[rawRef];
            if (typeof oldRaw === 'string') {
                const webRef = qoderWebRefName(ref);
                await credentials.set(credentialRef(webRef), oldRaw);
                writtenRefs.push(webRef);
            }
        }
    }
    } catch (error) {
        for (const ref of writtenRefs) await credentials.unset(credentialRef(ref)).catch(() => {});
        await pool.writeAccounts(before).catch(() => {});
        throw error;
    }
    if (accepted.length > 0) {
        try { await pool.writeAccounts(current); }
        catch (error) {
            // writeAccounts 先改进程内 cache 再落盘；落盘失败时也要把内存恢复成改前，
            // 否则界面看着导入成功、实际账号指向已被回滚删掉的凭据。
            await pool.writeAccounts(before).catch(() => {});
            for (const ref of writtenRefs) await credentials.unset(credentialRef(ref)).catch(() => {});
            throw error;
        }
        for (const entry of accepted) pool.notifyAccountAdded(entry);
        // 覆盖成功后，旧 ref 不再被任何账号引用才删除，避免留下可用凭据。
        for (const oldRef of new Set(replacedRefs)) {
            if (!current.some((a) => a.credentialRef === oldRef))
                await credentials.unset(credentialRef(oldRef)).catch(() => {});
        }
    }
    return {
        accountsImported: accepted.length, credentialsWritten,
        accountsSkipped: skipped, conflictPolicy: policy,
        accounts: accepted.map((a) => ({ id: a.id, provider: a.provider, nickname: a.nickname })),
    };
}
