/**
 * 一次性账号迁移脚本：把 OFM 的账号迁进 fjy（dsh-providers-fjy）的账号体系。
 *
 * ## 跑之前必须做的事
 *
 * 1. **完整备份 OFM**（代码 + 数据目录），回滚就靠它；
 * 2. 确认 fjy 已装好、旧 hub 已停。
 *
 * ## 本脚本做三件事
 *
 * 1. channel-pack/state.json 的账号条目 → jet-hub/state.json（合并，channel-pack 为准）；
 * 2. 肖恩 toter 账号（OFM toter-accounts.json）→ .credentials.yaml + jet-hub 账号条目；
 * 3. 小力孩 xlh 账号（OFM xlh-accounts.json）→ .credentials.yaml + jet-hub 账号条目。
 *
 * ## 用法
 *
 * ```bash
 * node lib/migrate-ofm-accounts.js
 * ```
 *
 * 只读 OFM 数据，写入前先备份目标文件到同目录 `.bak-迁移前-时间戳`。
 *
 * @module lib/migrate-ofm-accounts.js
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DSH_HOME = process.env.DSH_HOME ?? join(process.env.HOME ?? '/root', '.dsh');
// 2026-12-17 统一命名：优先新目录，旧目录存在时读旧的（迁移脚本只读，不写死）。
const NEW_STATE = join(DSH_HOME, 'dsh-aggregation-free-jy', 'state.json');
const LEGACY_STATE = join(DSH_HOME, 'jet-hub', 'state.json');
const JET_HUB_STATE = existsSync(NEW_STATE) ? NEW_STATE : LEGACY_STATE;
const CHANNEL_PACK_STATE = join(DSH_HOME, 'channel-pack', 'state.json');
const CREDENTIALS_YAML = join(DSH_HOME, '.credentials.yaml');
const OFM_DIR = join(DSH_HOME, 'our-free-model');
const TOTER_ACCOUNTS = join(OFM_DIR, 'toter-accounts.json');
const XLH_ACCOUNTS = join(OFM_DIR, 'xlh-accounts.json');

/** 生成 8 字符小写 hex id（与 hub 的 shortId() 同格式）。 */
function shortId() {
  return randomBytes(4).toString('hex');
}
/** 时间戳字符串。 */
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
/** 备份一个文件（如果存在）。**复制**而非改名：迁移脚本可能反复读写同一文件。
 * 同一文件只备份一次（以第一次的时间戳为准）。 */
const backedUp = new Set();
function backup(file) {
  if (backedUp.has(file)) return;
  backedUp.add(file);
  if (!existsSync(file)) return;
  const bak = `${file}.bak-迁移前-${stamp()}`;
  writeFileSync(bak, readFileSync(file));
  console.log(`已备份: ${file} -> ${bak}`);
}
/** 读 JSON（宽松）。 */
function readJson(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, 'utf-8'));
  }
  catch (error) {
    console.error(`读取 ${file} 失败: ${String(error?.message ?? error)}`);
    return fallback;
  }
}

/** 用肖恩的账号密码登录，拿 apiKey/apiBaseUrl（失败回 undefined，不抛错）。 */
async function fetchToterCredential(username, password) {
  try {
    const ua = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';
    const loginRes = await fetch('https://go.toter.me/api/auth/login', {
      method: 'POST',
      headers: { 'user-agent': ua, accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
      redirect: 'error',
    });
    if (loginRes.status !== 200) return undefined;
    const loginJson = await loginRes.json().catch(() => null);
    if (loginJson?.success !== true) return undefined;
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    const cookie = setCookie.split(';')[0];
    const meRes = await fetch('https://go.toter.me/api/auth/me', {
      headers: { 'user-agent': ua, accept: 'application/json', cookie },
      redirect: 'error',
    });
    if (meRes.status !== 200) return undefined;
    const meJson = await meRes.json().catch(() => null);
    const data = meJson?.data ?? {};
    const apiKey = typeof data.apiKey === 'string' ? data.apiKey : '';
    const apiBaseUrl = typeof data.apiBaseUrl === 'string' ? data.apiBaseUrl.slice(0, 120) : '';
    if (apiKey === '' || apiBaseUrl === '') return undefined;
    return { apiKey, apiBaseUrl };
  }
  catch {
    return undefined;
  }
}

async function main() {
  console.log('=== OFM → fjy 账号迁移 ===');

  // ── 1. channel-pack 账号 → jet-hub ──
  const cpState = readJson(CHANNEL_PACK_STATE);
  const jhState = readJson(JET_HUB_STATE, { accounts: [] });
  if (cpState !== null && Array.isArray(cpState.accounts)) {
    const existing = new Set((jhState.accounts ?? []).map((a) => a.credentialRef));
    const migrated = [];
    for (const acc of cpState.accounts) {
      if (existing.has(acc.credentialRef)) continue;
      migrated.push(acc);
      existing.add(acc.credentialRef);
    }
    if (migrated.length > 0) {
      backup(JET_HUB_STATE);
      const next = { ...jhState, accounts: [...(jhState.accounts ?? []), ...migrated] };
      mkdirSync(join(JET_HUB_STATE, '..'), { recursive: true });
      writeFileSync(JET_HUB_STATE, JSON.stringify(next, null, 2), 'utf-8');
      console.log(`✓ channel-pack → jet-hub：迁移 ${migrated.length} 个账号`);
    }
    else {
      console.log('· channel-pack 账号已在 jet-hub 或无需迁移');
    }
  }
  else {
    console.log('· channel-pack/state.json 不可用，跳过');
  }

  // ── 2. 肖恩 toter 账号 ──
  const toterRows = readJson(TOTER_ACCOUNTS, []);
  const toterList = Array.isArray(toterRows) ? toterRows : (toterRows?.accounts ?? []);
  for (const row of toterList) {
    const username = String(row?.username ?? '').trim();
    const password = String(row?.password ?? '');
    if (username === '' || password === '') continue;
    // 尝试登录拿 apiKey/apiBaseUrl（迁移后账号直接可用）；失败则留空，fjy 续期自愈。
    const fetched = await fetchToterCredential(username, password);
    const credential = {
      username,
      password,
      apiKey: fetched?.apiKey ?? '',
      apiBaseUrl: fetched?.apiBaseUrl ?? '',
    };
    const suffix = shortId().toUpperCase();
    const refName = `TOTER_ACCOUNT_${suffix}`;
    const accountId = `toter-${shortId()}`;
    appendCredential(refName, credential);
    appendAccount(accountId, 'toter', username, refName);
    console.log(`✓ 肖恩账号 ${username} → ${refName}（apiKey: ${credential.apiKey === '' ? '未取到，fjy 续期时自愈' : '已取回'}）`);
  }

  // ── 3. 小力孩 xlh 账号 ──
  const xlhRows = readJson(XLH_ACCOUNTS, []);
  const xlhList = Array.isArray(xlhRows) ? xlhRows : (xlhRows?.accounts ?? []);
  for (const row of xlhList) {
    const username = String(row?.username ?? '').trim();
    const password = String(row?.password ?? '');
    if (username === '' || password === '') continue;
    const credential = {
      username,
      password,
      apiKey: String(row?.apiKey ?? ''),
    };
    const suffix = shortId().toUpperCase();
    const refName = `XLH_ACCOUNT_${suffix}`;
    const accountId = `xlh-${shortId()}`;
    appendCredential(refName, credential);
    appendAccount(accountId, 'xlh', username, refName);
    console.log(`✓ 小力孩账号 ${username} → ${refName}（apiKey: ${credential.apiKey === '' ? '无，需粘贴' : '已迁移'}）`);
  }

  console.log('=== 完成。请重启插件后检查账号列表 ===');
}

/** 追加一行凭据到 .credentials.yaml 的 refs 段。 */
function appendCredential(refName, credential) {
  backup(CREDENTIALS_YAML);
  const lines = readFileSync(CREDENTIALS_YAML, 'utf-8').split(/\r?\n/);
  // 去掉末尾空行，追加
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  const value = JSON.stringify(credential);
  lines.push(`  ${refName}: '${value.replace(/'/g, "''")}'`);
  lines.push('');
  writeFileSync(CREDENTIALS_YAML, lines.join('\n'), 'utf-8');
}

/** 追加账号条目到 jet-hub/state.json。 */
function appendAccount(id, provider, nickname, credentialRef) {
  const state = readJson(JET_HUB_STATE, { accounts: [] });
  if (state.accounts.some((a) => a.credentialRef === credentialRef)) return;
  state.accounts.push({
    id,
    provider,
    nickname,
    enabled: true,
    credentialRef,
    refreshable: true,
    createdAt: Date.now(),
  });
  mkdirSync(join(JET_HUB_STATE, '..'), { recursive: true });
  writeFileSync(JET_HUB_STATE, JSON.stringify(state, null, 2), 'utf-8');
}

/**
 * ⚠️⚠️ **只在本文件被当脚本直接运行时才执行迁移**（2026-12-21 三轮排查实锤缺陷）。
 *
 * 原实现是裸调 `main()` ⇒ **任何人 `import` 这个文件就会立刻改真实用户数据**。
 * 实测过：一次「import 全部 lib 模块做冒烟检查」的回归脚本，直接给当前账号池
 * 写进了 12 个迁移账号，并改写了 `.credentials.yaml`（靠它自己留的备份才恢复回来）。
 *
 * 这类「import 即产生破坏性副作用」的模块在 Node 里属高危：工具、测试、未来的
 * 批量加载器都可能在无意间触发它，而后果是不可逆的用户数据变更。
 * ⇒ 加 main 守卫：只有 `node lib/migrate-ofm-accounts.js` 才会跑。
 */
const invokedDirectly = (() => {
  try {
    return typeof process.argv[1] === 'string'
      && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
  }
  catch {
    return false;
  }
})();

if (invokedDirectly) {
  main().catch((error) => {
    console.error(`迁移失败：${String(error?.message ?? error)}`);
    process.exit(1);
  });
}
