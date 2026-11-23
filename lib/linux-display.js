/**
 * **Linux / 容器环境的虚拟显示器**（Android proot 上的 Chromium 需要它）。
 *
 * ## 为什么需要
 *
 * 本插件的浏览器登录（Marvis / 超级麦吉 / 百智）与 ZCode 的 captcha 都要求
 * **headful** Chromium —— `chromium-session.js` 的注释写明 `--headless=new`
 * 实测一律 `F001`（没有真实渲染帧）。而 headful 需要一个 X 显示器。
 *
 * 手机上的 proot Ubuntu 里**通常没有**（引擎进程也没有 `DISPLAY`），于是
 * Chromium 直接报 `Missing X server or $DISPLAY` —— 用户看到的就是
 * 「找不到可用的浏览器 / 起不来」（2026-11-21 实测）。
 *
 * ## 做法
 *
 * 只做两件小事，**不改变任何非 Linux 平台的行为**：
 * 1. 已经有可用的 `DISPLAY`（且 socket 在）→ 原样返回，什么都不做；
 * 2. 没有 → 找一个空闲的显示号，起一个 `Xvfb`，把 `DISPLAY` 交回去。
 *
 * ⚠️ **只起一次**（进程内单例）：每个 spawn 起一个 Xvfb 会在一轮登录里泄漏十几个进程，
 *    正是 `chromium-session.js` 头注释里那类「进程树泄漏」故障。
 * ⚠️ 起不来就**如实返回 undefined**，让 Chromium 自己报原来的错 ——
 *    绝不假装成功（那样用户会看到「浏览器起来了」但拿不到授权码）。
 *
 * @module lib/linux-display.js
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { connect } from 'node:net';

const DEFAULT_DISPLAY = ':99';
/** 进程内单例：`null` = 还没试过；`undefined` = 试过但不可用。 */
let cached;

/**
 * 该显示号是否真的有一个 X 服务器在跑。
 *
 * ⚠️ **不能只看 socket 文件存不存在**（真实缺陷，2026-11-21 实测）：
 * Xvfb 被杀之后 `/tmp/.X11-unix/X99` 这个**文件会留下来**。只判存在会得到一个
 * 「看起来可用、实际连不上」的 DISPLAY ⇒ Chromium 报
 * `Missing X server or $DISPLAY` 并以 code=1 退出，而日志里显示的是
 * 「虚拟显示器就绪」。⇒ 必须**真的连一下**这个 unix socket。
 */
function displayAlive(display) {
  const num = String(display).replace(/^:/, '').split('.')[0];
  if (!/^\d+$/.test(num)) return Promise.resolve(false);
  const path = `/tmp/.X11-unix/X${num}`;
  if (!existsSync(path)) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const done = (alive) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* 已关 */ }
      resolve(alive);
    };
    const socket = connect(path);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    setTimeout(() => done(false), 600).unref?.();
  });
}

/** 起一个 Xvfb；成功返回 display 字符串，失败返回 undefined。 */
function startXvfb(display) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn('Xvfb', [display, '-screen', '0', '1280x900x24', '-nolisten', 'tcp'], {
        stdio: 'ignore',
        detached: true,
      });
    }
    catch {
      resolve(undefined);
      return;
    }
    child.on('error', () => resolve(undefined));
    // Xvfb 不会自己退；socket 出现即视为就绪（最多等 4 秒，够慢机器启动）。
    let waited = 0;
    const tick = setInterval(() => {
      waited += 200;
      void displayAlive(display).then((alive) => {
        if (alive) {
          clearInterval(tick);
          child.unref();
          resolve(display);
          return;
        }
        if (waited >= 4000) {
          clearInterval(tick);
          try { child.kill('SIGTERM'); } catch { /* 已经死了 */ }
          resolve(undefined);
        }
      });
    }, 200);
    tick.unref?.();
  });
}

/**
 * 拿到一个可用的 `DISPLAY`：已有的优先，没有就起虚拟显示器。
 *
 * @returns {Promise<string|undefined>} 可用时是 `':N'`；不可用是 `undefined`
 */
export async function ensureVirtualDisplay() {
  if (process.platform !== 'linux') return undefined;
  if (cached !== undefined) return cached;
  const current = typeof process.env.DISPLAY === 'string' ? process.env.DISPLAY : '';
  if (current !== '' && await displayAlive(current)) {
    cached = current;
    return cached;
  }
  if (await displayAlive(DEFAULT_DISPLAY)) {
    cached = DEFAULT_DISPLAY;
    return cached;
  }
  const started = await startXvfb(DEFAULT_DISPLAY);
  cached = started;
  if (started === undefined) {
    // eslint-disable-next-line no-console
    console.warn?.('[fjy] 虚拟显示器不可用（Xvfb 没起来）：浏览器类登录会报 Missing X server');
  }
  return cached;
}

/**
 * **spawn 前调用**：确认缓存的显示器还活着；死了就清缓存重新起。
 *
 * ⚠️ 为什么需要：Xvfb 可能被外部杀掉（容器回收、用户清理进程），而 `cached`
 * 还记着那个已经死掉的 `:99`。不重新探一次，浏览器会一直以 code=1 退出，
 * 而日志永远写着「虚拟显示器就绪」。
 */
export async function refreshVirtualDisplay() {
  if (process.platform !== 'linux') return undefined;
  if (typeof cached === 'string' && cached !== '' && await displayAlive(cached)) return cached;
  cached = undefined;
  return ensureVirtualDisplay();
}

/**
 * 给子进程准备环境变量：在 Linux 上补一个 `DISPLAY`。
 *
 * ⚠️ 同步返回：`spawn` 的调用点不能 await（它在构造函数里）。
 *    所以这里只读单例缓存 —— 装配层在插件启动时已经 await 过一次
 *    `ensureVirtualDisplay()`，缓存里通常已经有值。
 */
export function childEnvWithDisplay(base = process.env) {
  if (process.platform !== 'linux') return base;
  const display = typeof cached === 'string' && cached !== '' ? cached : (base.DISPLAY ?? '');
  if (display === '' || display === base.DISPLAY) return base;
  return { ...base, DISPLAY: display };
}

/** 测试/排障用：清掉单例（生产路径不会调）。 */
export function resetVirtualDisplayForTests() {
  cached = undefined;
}