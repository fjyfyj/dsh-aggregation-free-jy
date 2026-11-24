#!/usr/bin/env node
/**
 * JY First! 诊断命令（`dsh-aggregation-free-jy doctor`）。
 *
 * 设计来自 dsh-xdpool 的 `doctor`：**把「插件到底看到了什么」一次打印出来**，
 * 而不是让用户/维护者在聊天里猜。
 *
 * ## 三条硬约束
 *
 * 1. **只用 node 内置模块，且不 import 本插件的任何 host 侧代码**。
 *    `lib/index.js` 依赖 `@deepseek-ai/cordis`、`dsh-credentials` 等宿主包，
 *    在宿主的 node_modules 之外根本 import 不进来 —— 一个跑不起来的诊断命令
 *    比没有诊断命令更糟（用户会以为「插件坏了」）。
 * 2. **不打印任何凭据值**。凭据库只统计 key 名与条数；值一律不落屏，也不进 `--json`。
 *    这是可以贴到聊天里的报告（把路径当成隐私自己再筛一遍）。
 * 3. **不写任何文件**。纯只读。
 *
 * 用法：
 *   node lib/doctor.js          文本报告
 *   node lib/doctor.js --json   机器可读
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = resolve(HERE, '..');

/** `$DSH_HOME` → `~/.dsh`。与插件 `resolveJetHubHome` 同序（不含 profileContext，那是运行时态）。 */
function dshHome() {
  const env = process.env.DSH_HOME;
  if (typeof env === 'string' && env.trim().length > 0) return env.trim();
  return join(homedir(), '.dsh');
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
}

function statOf(path) {
  try {
    const info = statSync(path);
    return { bytes: info.size, mtime: info.mtime.toISOString() };
  } catch {
    return undefined;
  }
}

/** 插件自身身份：包名、版本、宿主引擎约束。 */
function pluginInfo() {
  const pkg = readJson(join(PKG_ROOT, 'package.json')) ?? {};
  return {
    name: pkg.name ?? '(unknown)',
    version: pkg.version ?? '(unknown)',
    engines: pkg.engines ?? {},
    bin: pkg.bin ?? {},
    path: PKG_ROOT,
  };
}

/**
 * 凭据引用按渠道分组。
 *
 * ⚠️ 只读 `refs:` 段的**键名**，不解析值 —— 凭据库的值里是 access token，
 * 打印它们等于把账号送给屏幕截图。
 *
 * 判据取「键名去掉后缀」：`QODERCN_ACCOUNT_0CBE1415` → `QODERCN`，
 * `QODER_ACCESS_TOKEN` → `QODER`，`CUSTOM_FOO_API_KEY` → `CUSTOM_FOO`。
 * 这个规则的唯一要求是**键名仍沿用 `<渠道>_<种类>` 约定**；不沿用的键
 * 会原样落到「其它」里，不会丢。
 */
function credentialRefs(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return { exists: false, byChannel: {}, total: 0, unknown: [] };
  }
  const at = text.indexOf('\nrefs:');
  const section = at === -1 ? '' : text.slice(at + 1);
  const byChannel = {};
  const unknown = [];
  let total = 0;
  for (const line of section.split('\n')) {
    if (!line.startsWith('  ') || line.startsWith('   ')) continue;
    const key = line.slice(2, line.indexOf(':') === -1 ? undefined : line.indexOf(':')).trim();
    if (key.length === 0) continue;
    total += 1;
    const match = /^([A-Z0-9]+)_(ACCOUNT|ACCESS_TOKEN|API_KEY|ANON|TOKEN)/.exec(key);
    if (match === null) {
      unknown.push(key);
      continue;
    }
    byChannel[match[1]] = (byChannel[match[1]] ?? 0) + 1;
  }
  return { exists: true, byChannel, total, unknown };
}

/** `~/.dsh/jet-hub/` 下的状态文档清单（只报文件名、大小、修改时间）。 */
function stateFiles(home) {
  const dir = join(home, 'jet-hub');
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return { dir, exists: false, files: [] };
  }
  const files = [];
  for (const name of names.sort()) {
    const info = statOf(join(dir, name));
    if (info === undefined) continue;
    files.push({ name, bytes: info.bytes, mtime: info.mtime });
  }
  return { dir, exists: true, files };
}

/**
 * 网关探活。
 *
 * ⚠️ **只在配了设备密钥时才发请求**：`/v1/models` 需要 `X-Device-Key`，
 * 没有密钥时打过去只会得到 401，那份「失败」是噪音而不是结论。
 * 密钥只用于请求头，**不打印**（`--json` 里也只有「有没有」）。
 */
async function probeGateway(home) {
  const keyPath = join(home, 'openai-gateway', 'api-key');
  let key;
  try {
    key = readFileSync(keyPath, 'utf8').trim();
  } catch {
    return { keyPath, hasKey: false, ok: false, detail: 'api-key 文件不存在，跳过探活' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch('http://127.0.0.1:8326/v1/models', {
      headers: { 'x-device-key': key },
      signal: controller.signal,
    });
    return { keyPath, hasKey: true, ok: response.ok, status: response.status };
  } catch (error) {
    return { keyPath, hasKey: true, ok: false, detail: String(error?.message ?? error) };
  } finally {
    clearTimeout(timer);
  }
}

/** 组合一份报告。各段独立 best-effort：一段失败不影响其它段。 */
export async function buildReport() {
  const home = dshHome();
  return {
    at: new Date().toISOString(),
    platform: process.platform,
    node: process.version,
    homes: {
      dsh: home,
      dshFromEnv: typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim().length > 0,
      exists: existsSync(home),
    },
    plugin: pluginInfo(),
    credentials: { path: join(home, '.credentials.yaml'), ...credentialRefs(join(home, '.credentials.yaml')) },
    state: stateFiles(home),
    gateway: await probeGateway(home),
  };
}

/** 文本渲染。刻意短：手机上滚一屏能看完。 */
export function formatReport(report) {
  const lines = [];
  const push = (text = '') => lines.push(text);
  push(`JY First! 诊断  ${report.at}`);
  push(`插件     ${report.plugin.name}@${report.plugin.version}`);
  push(`位置     ${report.plugin.path}`);
  push(`宿主约束 engines.node = ${report.plugin.engines?.node ?? '(未声明)'} / engines.dsh = ${report.plugin.engines?.dsh ?? '(未声明)'}`);
  push(`Node     ${report.node}  platform=${report.platform}`);
  push();
  push(`DSH_HOME ${report.homes.dsh}${report.homes.exists ? '' : '  ⚠️ 不存在'}${report.homes.dshFromEnv ? '  (来自 DSH_HOME)' : '  (默认 ~/.dsh)'}`);
  push();

  const cred = report.credentials;
  if (!cred.exists) {
    push(`凭据库   ⚠️ 未找到 ${cred.path}`);
  } else {
    push(`凭据库   ${cred.path}  共 ${cred.total} 条引用`);
    const channels = Object.keys(cred.byChannel).sort();
    for (const channel of channels) {
      push(`         ${channel.padEnd(18)} ${String(cred.byChannel[channel]).padStart(3)} 个账号/密钥`);
    }
    if (cred.unknown.length > 0) push(`         其它键名 ${cred.unknown.length} 个: ${cred.unknown.join(' ')}`);
  }
  push();

  const state = report.state;
  if (!state.exists) {
    push(`状态目录 ⚠️ 未找到 ${state.dir}`);
  } else {
    push(`状态目录 ${state.dir}`);
    for (const file of state.files) {
      push(`         ${file.name.padEnd(30)} ${String(file.bytes).padStart(8)} B  ${file.mtime}`);
    }
  }
  push();

  const gw = report.gateway;
  if (!gw.hasKey) {
    push(`本地网关 跳过：${gw.detail}`);
  } else if (gw.ok) {
    push(`本地网关 127.0.0.1:8326 正常 (HTTP ${gw.status})`);
  } else {
    push(`本地网关 ⚠️ 探活失败：${gw.status === undefined ? gw.detail : `HTTP ${gw.status}`}`);
  }
  push();
  push('提示：本报告不含任何凭据值，可整份贴出；路径与文件名请自行判断是否公开。');
  return lines.join('\n');
}

const invokedDirectly = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const report = await buildReport();
  if (process.argv.includes('--json')) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else process.stdout.write(`${formatReport(report)}\n`);
}
