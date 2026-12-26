import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join as joinPath } from 'node:path';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadOrCreateApiKey } from './auth.js';
import { gatewayHttpUrl, isLoopbackHost, resolveGatewayConfig } from './config.js';
import { markGatewayChannel, markGatewayDevice } from './channel.js';
import { chatMaxTokens, toGenerateOptions, OpenAiGatewayError, parseModelRoute, normalizeReasoningEffort, normalizeMaxTokens } from './messages.js';
import { applyGatewayContextWindows, collectGatewayCatalogSnapshot, toGatewayModelIds, toOpenAiModels } from './models.js';
import { effortResolutions } from './effort-view.js';
import { CANONICAL_REASONING_EFFORTS } from '../reasoning-ladder.js';
import { findCaseInsensitiveSuggestion, looksLikeMissingModel } from './model-errors.js';
import { collectResponsesResult, responsesMaxOutputTokens, responsesReasoningEffort, toResponsesGenerateOptions, toResponsesSse, } from './responses.js';
import { collectOpenAiCompletion, failureToOpenAiError, toOpenAiSse } from './stream.js';
/**
 * 请求体上限。
 *
 * ⚠️ **必须容得下自家图片声明所能产生的请求体**（Issue IKKUBJ）。原先的 16 MiB
 * 与图片声明自相矛盾：那里允许一条消息带大量图片（**原始**字节），而 JSON 里图片以
 * base64 承载、膨胀 4/3 ⇒ 光图片就超出上限。结果是「单张图片 20 MiB」这句声明在
 * 真实链路上**永不可达** —— 实测连 12 MiB 的图片都已在读到 body 这一步被拒。
 *
 * ## ⚠️⚠️ 从 300 MiB 降到 80 MiB（2026-12-16）
 *
 * 300 MiB 是为了容下 `DEFAULT_IMAGE_LIMITS.maxMessageImageBytes = 200 MiB` 反推出来的。
 * 但那套数值**在手机上是不可用的**：`readJson` 的峰值内存是请求体的 2~3 倍
 * （`Buffer.concat` 一份 + `toString('utf8')` 的 UTF-16 字符串一份 + 解析后的对象一份），
 * 300 MiB 的 body ⇒ 峰值 0.9~1.2 GB，足以把 DSH 进程直接 OOM 掉。
 * 而 `size > limit` 是**边读边判**的，所以上限本身就是内存峰值的硬约束 ——
 * 降低它才是真正的修法，不是加一层次级检查。
 *
 * 现在：`maxMessageImageBytes = 48 MiB` ⇒ base64 形态 64 MiB + 16 MiB 余量给文本与
 * tools。两者**必须同时改**（一条纯算术关系：`BODY_LIMIT ≥ maxMessageImageBytes × 4/3 + 余量`），
 * 守卫见 `tools/verify/gateway-body-budget.mjs`。
 */
export const BODY_LIMIT = 80 * 1024 * 1024;
/**
 * `close()` 等待在途连接自行收尾的宽限窗口。
 *
 * ⚠️ 存在的理由（Issue #11 的根因）：`server.close()` 的回调**只在所有 socket
 * 都关掉之后**才触发，而 `controller.abort()` 只是让业务逻辑停止，**不会主动
 * 断连**。在途的 SSE 响应即使已经被 `end()`，对应的 socket 仍可能停在 keep-alive
 * 状态，要等 `keepAliveTimeout`（本网关设的是 120s）才被内核回收。
 *
 * 实测：翻「允许局域网访问」触发换绑时 `close()` 挂了 **121 秒**（= 120s + 1s），
 * 这期间网关已停、`running` 已是 `undefined`、且**一行日志都没有** —— 用户看到的
 * 就是「网关静默消失」，下游全部 connection refused。
 *
 * 取值：足够让刚被 abort 的流把已缓冲的帧刷给客户端（避免连接重置），又短到
 * 用户感知不到延迟。超时后由 `closeAllConnections()` 强制断开。
 *
 * ⚠️ **光有这个窗口不够**（2026-10-26 审计实测）：窗口期内若只是干等，它
 * **结构性 100% 失效** —— `= 0` 与 `= 250` 的客户端输出逐字节相同，每一次都
 * 走到强制断开。必须配合 {@link CLOSE_IDLE_POLL_MS} 的轮询才能真正「救下」
 * 正常收尾的连接。
 */
export const CLOSE_GRACE_MS = 250;
/**
 * 宽限期内**轮询 `closeIdleConnections()`** 的间隔。
 *
 * ⚠️⚠️ 存在的理由（2026-10-26 审计打穿「宽限窗口」的实现）：
 *
 * `server.close()` 在返回前会**自己**调一次 `closeIdleConnections()`，但那一刻
 * 响应通常还在写（`response.end()` 发生在 `close()` 之后几毫秒）⇒ socket 不算
 * idle ⇒ **那一次调用无效**。此后上一版代码再也不调，只能干等到
 * {@link CLOSE_GRACE_MS} 超时 ⇒ 每一次带在途连接的 close 都强制断开。
 *
 * 实测证据（审计 V1/V2）：`CLOSE_GRACE_MS = 0` 与 `= 250` 两种配置下，客户端
 * 收到的**字节数逐字节相同**（4979527B）、`err = null`、`ended = true`
 * ⇒ 250ms 是**纯延迟**，注释里「绝大多数情况在这里就完事」「避免连接重置」
 * 两句都不成立。
 *
 * 加上轮询后（审计 V3 实证）：每 20ms 扫一次 ⇒ 流一收尾 socket 立刻被回收
 * ⇒ `close()` 回调 **1ms** 就触发，**根本走不到强制断开**。
 *
 * 取值 20ms：远小于宽限窗口（250ms）⇒ 窗口内能扫 12 次，足够覆盖「流收尾 →
 * socket 变 idle」的任意时刻；又不会让定时器本身成为可测的 CPU 开销。
 */
export const CLOSE_IDLE_POLL_MS = 20;
/**
 * **换绑/热重载**时给在途请求的排水窗口（毫秒）。
 *
 * ⚠️ 存在的理由（Gitee issue IKQODR 缺陷 2）：原先 `close()` 第一行就
 * `controller.abort()`，250ms 宽限只够把已缓冲的帧刷出去，**不够任何一轮真实
 * 请求跑完**。实测：一轮 6 帧（每帧 100ms）的流，换绑时只收到 **3 帧**就被砍断，
 * 内容半截。
 *
 * 换绑与「用户主动关网关」是**两种不同语义**：
 * - 用户关网关：「我要它现在就停」⇒ 立刻中断是预期行为（`drainActiveMs: 0`）；
 * - 换绑/热重载：**用户没想中断任何请求**，只是改了监听地址 ⇒ 应当让在途请求
 *   跑完。而且因为端口已经交给新实例（`detachListen()`），让旧实例多活一会儿
 *   **没有任何用户可见成本** —— 它防的只是「一个已无人在读的请求永久占住实例」。
 *
 * 取值 10 分钟：外部 agent 一轮含多次工具调用、跑几十分钟很正常。这个值只决定
 * 「什么时候放弃等待并 abort」，不阻塞任何用户可见路径（新实例已接管）。
 */
export const CLOSE_DRAIN_ACTIVE_MS = 10 * 60 * 1000;
/**
 * 强制断开之后，等底层确认关闭的**上限**。
 *
 * ⚠️ 存在的理由（对抗审计发现的 P1）：`close()` 对外承诺「一定在有限时间内
 * 返回」，而「强制断开后等回调」那一步若没有上限，一旦底层不触发回调
 * （被 patch 的 server、异常 socket 状态、或 fallback 到 `closeIdleConnections`
 * 时它对在途 socket 无效），`close()` 就**永不返回**。
 *
 * 后果比原 bug 更糟：`close()` 的调用方是收敛队列 ⇒ 队列永久卡死 ⇒ **用户再也
 * 打不开网关，且没有自愈路径**（`disposeGatewayRuntime` 只挂在插件卸载上）。
 * 原 bug 至少 120s 后自愈。
 *
 * 取值 1000ms：强制断开是同步生效的，正常情况下回调在同一轮事件循环内就触发
 * （实测整个 close 是 266ms）；1 秒足够吸收调度抖动，又短到用户无感。
 */
export const CLOSE_DRAIN_MS = 1000;
const defaultLogger = {
    info: (message) => console.info(message),
    warn: (message) => console.warn(message),
    error: (message) => console.error(message),
};
function jsonResponse(response, status, value) {
    if (response.headersSent)
        return;
    const body = JSON.stringify(value);
    response.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
    });
    response.end(body);
}
function readJson(request, signal, limit) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let tooLarge = false;
        const abort = () => reject(new OpenAiGatewayError('request was aborted', 499, 'aborted', 'aborted'));
        signal.addEventListener('abort', abort, { once: true });
        /**
         * ⚠️ **声明了 `content-length` 就先判一次**（2026-12-16）。
         *
         * 下面的 `size > limit` 是边读边判的，已经能保证内存不超上限；但客户端若明确
         * 声明了一个超大 body，我们没必要先把连接读起来再回 413 —— 直接拒更快、也不占用
         * 那段时间的缓冲区。**没有 `content-length`（chunked）时照旧走边读边判**，
         * 不能在这里改成「一律要求 content-length」：那会拒掉合法的分块请求。
         */
        {
            const declared = Number(request.headers['content-length']);
            if (Number.isFinite(declared) && declared > limit) {
                reject(new OpenAiGatewayError(`request body is too large: limit is ${limit} bytes`, 413, 'invalid_request_error', 'request_too_large'));
                return;
            }
        }
        request.on('data', (chunk) => {
            // ⚠️ 判超限后**排空但不累积，且绝不销毁 socket**（Issue IKKUBJ）。
            //
            // 这里原先在 reject 之后销毁请求：socket 当场死掉，而这条 413 要等
            // `withRequest` 的 catch 才写出，于是**永远发不出去** —— 客户端只看到连接
            // 重置（RST）。后果远不止「一次请求失败」：Codex 这类每轮回传全量历史的
            // 客户端，历史一旦越过上限就再也回不去，而它的自动压缩只看 token 不看字节，
            // 于是永不触发，会话永久不可用。把「请求过大」伪装成「网络故障」会让排查
            // 方向彻底跑偏（该 issue 报告的实际排查耗时以小时计）。
            //
            // `'data'` 监听器本身就使流处于 flowing 模式 ⇒ 超限后剩下的数据会被读走并
            // 丢弃，客户端不会因背压卡在写入里（这正是那条 413 能送达的前提）。
            if (tooLarge)
                return;
            const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += data.length;
            if (size > limit) {
                tooLarge = true;
                reject(new OpenAiGatewayError(`request body is too large: limit is ${limit} bytes`, 413, 'invalid_request_error', 'request_too_large'));
                return;
            }
            chunks.push(data);
        });
        request.on('error', reject);
        request.on('end', () => {
            signal.removeEventListener('abort', abort);
            try {
                const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                if (!value || typeof value !== 'object' || Array.isArray(value))
                    throw new Error('body must be an object');
                resolve(value);
            }
            catch {
                reject(new OpenAiGatewayError('request body must be valid JSON'));
            }
        });
    });
}
/**
 * 账号中枢数据接口：把一个 REST 路径映射到 uiBridge 的方法。
 *
 * uiBridge 由装配层注入（见 index.js），提供本地数据；这里只做路由与 JSON 外壳。
 */
async function handleUiRequest(subPath, request, response, bridge) {
    const [rawPath, qs] = subPath.split('?');
    const query = new URLSearchParams(qs ?? '');
    const method = request.method ?? 'GET';
    const sendJson = (body) => {
        response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
        response.end(JSON.stringify(body));
    };
    /**
     * 读 `/dsh/*` 的 JSON 请求体。
     *
     * ⚠️ 2026-11-22 修「超限后 Promise **永久挂起**」（缺陷 S3），做法照抄
     * 本文件 {@link readJson}（它已为同一类问题写过长注释）：
     *
     * ① **绝不 `request.destroy()`**：不带 error 的 destroy 只发 `close`，
     *    **不发 `end` 也不发 `error`** ⇒ 这个 Promise 永远不 settle，每次超限
     *    都漏一个 pending 请求、客户端连一个响应都收不到。改为「排空但丢弃，
     *    不销毁 socket」，并在超限时 reject 一条 `OpenAiGatewayError`（413）——
     *    调用方（17 处 `await readBody()`）于是**立刻收尾**并把 413 送达，而不是
     *    等永不到来的 `end`。`'data'` 监听器本身就使流处于 flowing 模式，
     *    剩余数据会被读走并丢弃，客户端不会卡在背压里（这是 413 能送达的前提）。
     * ② 判超限从 `raw.length`（UTF-16 码元数）改成**字节数**（`Buffer.length`）：
     *    原口径下中文/emoji 会把 1e6 的上限放大 3–4 倍，且与 `readJson` 的
     *    字节口径不一致 —— 同一个上限在两个入口给出两种结论。
     * ③ 改成累积 Buffer、最后一次性解码：原先逐块 `raw += chunk` 走的是
     *    Buffer→string 的**逐块** toString，多字节字符正好跨块时会被截成替换
     *    字符（U+FFFD），JSON 解析随之失败并静默退化成 `{}`。
     *
     * GET 不带 body 时仍 resolve `{}`（`chunks` 为空）—— 既有调用点的行为不变。
     */
    // `/dsh/*` 的请求体上限（字节）。提成常量只为让超限文案与判据不会各写一份。
    const MAX_UI_BODY_BYTES = 1e6;
    const readBody = () => new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let tooLarge = false;
        /**
         * ⚠️ 2026-11-22（缺陷 S3 补）：`settled` 守卫保证「end / error / close /
         * 超限 reject」四个出口**只 settle 一次**。少了它，'close' 会在正常请求上
         * 紧跟 'end' 再 settle 一次（脏但无害），更糟的是超限之后 'close' 会把这个
         * **已 reject 的** Promise 再 resolve 成 `{}` —— 「请求体过大」被洗成
         * 「没带 body」，调用方就继续按空 body 改配置去了。
         */
        let settled = false;
        const finish = (value) => { if (settled) return; settled = true; resolve(value); };
        const fail = (error) => { if (settled) return; settled = true; reject(error); };
        request.on('data', (chunk) => {
            if (tooLarge)
                return;
            const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += data.length;
            if (size > MAX_UI_BODY_BYTES) {
                tooLarge = true;
                // 立刻 reject（不等 `end`）：超限结论此刻就确定了，越早收尾，
                // 这条 413 越可能赶在客户端写满之前送达。
                fail(new OpenAiGatewayError(`request body is too large: limit is ${MAX_UI_BODY_BYTES} bytes`, 413, 'invalid_request_error', 'request_too_large'));
                return;
            }
            chunks.push(data);
        });
        request.on('end', () => {
            if (tooLarge)
                return;
            try {
                finish(chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8')));
            }
            catch {
                finish({});
            }
        });
        // 连接级错误仍按「没有 body」处理（改写前的行为），只有**超限**才 reject。
        request.on('error', () => finish({}));
        /**
         * ⚠️ 2026-11-22（与 S3 同一类缺口）：客户端**中途断开**（关页面、断网、
         * 取消请求）时，Node 可能只发 `close`，既没有 `end` 也没有 `error` ——
         * 这个 Promise 于是又会永久挂起，症状与 S3 完全一致（漏一个 async 栈帧，
         * 调用方永远等不到结果）。挂 `close` 兜底，按**空 body** 收尾，与上面的
         * 'error' 分支同口径（调用方拿到 `{}`，当作「没带 body」继续）。
         *
         * ⚠️ 必须先判 `request.complete`：Node ≥16 里消息收全时**也会发 `close`**，
         * 而且它与 `end` 的先后次序不作保证。若此时抢在 `end` 前 resolve，就会把
         * **已经收齐的 body** 丢掉、静默退化成 `{}`（例如 PATCH /settings 变成空
         * 载荷）。`complete === true` 说明数据已收全、`end` 必到，交给 'end' 解析。
         */
        request.on('close', () => {
            if (settled || request.complete)
                return;
            finish({});
        });
    });
    // GET /channels
    if (rawPath === '/channels' && method === 'GET') {
        sendJson({ channels: await bridge.channels() });
        return;
    }
    // GET /update/check → 检查插件是否有新版本（复用 update-check 缓存）。
    // 支持 ?force=1 强制重查（手动点「重新检查」时用）。
    if (rawPath === '/update/check' && method === 'GET') {
        if (typeof bridge.updateCheck !== 'function') {
            sendJson({ newer: false, error: '这个插件版本没有更新检查接口' });
            return;
        }
        const force = query.get('force') === '1';
        sendJson(await bridge.updateCheck({ force }));
        return;
    }
    // GET /notices → 当前应弹的公告与更新后简介；POST /notices/ack → 落盘已读/静音状态。
    // 状态存在后端 notice-state.json 而非 localStorage：重启插件 / 重启 DSH 都不会重弹。
    if (rawPath === '/notices' && method === 'GET') {
        if (typeof bridge.notices !== 'function') {
            sendJson({ pendingVersion: null, pendingAnnouncement: null, update: null, updateMutedToday: false });
            return;
        }
        sendJson(await bridge.notices({ force: query.get('force') === '1' }));
        return;
    }
    if (rawPath === '/notices/version-notes' && method === 'GET') {
        if (typeof bridge.noticeVersionNotes !== 'function') { sendJson({ notes: '' }); return; }
        sendJson(await bridge.noticeVersionNotes(query.get('version') ?? ''));
        return;
    }
    if (rawPath === '/notices/ack' && method === 'POST') {
        if (typeof bridge.ackNotice !== 'function') {
            sendJson({ ok: false, msg: '这个插件版本没有公告回执接口' });
            return;
        }
        sendJson(await bridge.ackNotice(await readBody()));
        return;
    }
    // GET /channels/skeleton → 跳过上游目录加载的轻量渠道骨架（秒开用）。
    // 老版本 bridge 没有 skeleton 能力时退回完整 channels，保证向后兼容。
    if (rawPath === '/channels/skeleton' && method === 'GET') {
        const rows = typeof bridge.channels === 'function'
            ? await bridge.channels({ skeleton: true })
            : [];
        sendJson({ channels: rows });
        return;
    }
    // GET | PATCH /autocheckin  → 自动签到状态与开关（与聊天界面那颗圆点同一份）
    //
    // ⚠️ 2026-11-23：网页端原先没有任何通路到自动签到，面板「定时签到」开关只是个
    // 前端变量 + 存时间，于是「插件里开着、实际却是关的」。这两个方法把它接上。
    if (rawPath === '/autocheckin' && method === 'GET') {
        if (typeof bridge.autoCheckinState !== 'function') {
            sendJson({ error: { code: 'unsupported', message: '这个插件版本没有自动签到接口' } });
            return;
        }
        sendJson(await bridge.autoCheckinState());
        return;
    }
    if (rawPath === '/autocheckin' && method === 'PATCH') {
        if (typeof bridge.setAutoCheckin !== 'function') {
            sendJson({ error: { code: 'unsupported', message: '这个插件版本没有自动签到接口' } });
            return;
        }
        sendJson(await bridge.setAutoCheckin(await readBody()));
        return;
    }
    // GET /active-channel → 当前正在使用的渠道 id（纯内存读，零网络）
    if (rawPath === '/active-channel' && method === 'GET') {
        if (typeof bridge.activeChannel !== 'function') {
            sendJson({ provider: null });
            return;
        }
        sendJson(bridge.activeChannel());
        return;
    }
    // POST /active-refresh  {provider} → 只轻量强刷当前渠道的真实余额并同步所有缓存（后台自动刷新用）
    if (rawPath === '/active-refresh' && method === 'POST') {
        if (typeof bridge.refreshActive !== 'function') {
            sendJson({ ok: false, code: 'unsupported' });
            return;
        }
        const body = await readBody();
        sendJson(await bridge.refreshActive(body?.provider));
        return;
    }
    // GET /pool/balances[?force=1]  → 输入框胶囊的全池读数（同 usage.pool）
    if (rawPath === '/pool/balances' && method === 'GET') {
        if (typeof bridge.poolBalances !== 'function') {
            sendJson({ error: { code: 'unsupported', message: '这个插件版本没有全池读数' } });
            return;
        }
        sendJson(await bridge.poolBalances(query.get('force') === '1'));
        return;
    }
    // POST /channels/:id/accounts
    const addMatch = /^\/channels\/([^/]+)\/accounts$/.exec(rawPath);
    if (addMatch !== null && method === 'POST') {
        const body = await readBody();
        sendJson(await bridge.addAccount(decodeURIComponent(addMatch[1]), body));
        return;
    }
    // POST /channels/:id/claim
    const claimMatch = /^\/channels\/([^/]+)\/claim$/.exec(rawPath);
    if (claimMatch !== null && method === 'POST') {
        sendJson(await bridge.claim(decodeURIComponent(claimMatch[1])));
        return;
    }
    // POST /channels/:id/retest
    const retestMatch = /^\/channels\/([^/]+)\/retest$/.exec(rawPath);
    if (retestMatch !== null && method === 'POST') {
        sendJson(await bridge.retest(decodeURIComponent(retestMatch[1])));
        return;
    }
    // POST /routes/diagnostics  {modelKey?}  → 链路诊断（冷却 + 派发时间线）
    // （用户 2026-12-06 要求：把「为什么卡」从日志搬到面板上）
    if (rawPath === '/routes/diagnostics' && method === 'POST') {
        const body = await readBody();
        sendJson(await bridge.routeDiagnostics(body));
        return;
    }
    // POST /channels/:id/refresh-catalog  → 强制重拉该渠道的模型目录
    // （用户报障 2026-12-05：双端点渠道偶发只拿到一半，界面上没有重试入口）
    const refreshCatMatch = /^\/channels\/([^/]+)\/refresh-catalog$/.exec(rawPath);
    if (refreshCatMatch !== null && method === 'POST') {
        sendJson(await bridge.refreshCatalog(decodeURIComponent(refreshCatMatch[1])));
        return;
    }
    // PATCH /channels/:id/models/:model  {enabled}
    const modelMatch = /^\/channels\/([^/]+)\/models\/(.+)$/.exec(rawPath);
    if (modelMatch !== null && (method === 'PATCH' || method === 'DELETE')) {
        const body = await readBody();
        const enabled = method === 'DELETE' ? false : body.enabled !== false;
        sendJson(await bridge.setModel(decodeURIComponent(modelMatch[1]), decodeURIComponent(modelMatch[2]), enabled));
        return;
    }
    // GET /claims/:date/detail 与 /claims/:date/report（同源数据，report 带时长）
    const claimDetailMatch = /^\/claims\/([^/]+)\/(detail|report)$/.exec(rawPath);
    if (claimDetailMatch !== null && method === 'GET') {
        sendJson(await bridge.claimReport(decodeURIComponent(claimDetailMatch[1])));
        return;
    }
    // GET /devices  → 设备 Key 列表
    if (rawPath === '/devices' && method === 'GET') {
        sendJson(await bridge.devices());
        return;
    }
    // POST /devices {name}
    if (rawPath === '/devices' && method === 'POST') {
        const body = await readBody();
        // scope: 'local' = 只能本机回环用；缺省 'lan'（与升级前行为一致）。
        sendJson(await bridge.addDevice(String(body.name ?? ''), body.scope === 'local' ? 'local' : 'lan'));
        return;
    }
    // DELETE /devices/:id
    const devDelMatch = /^\/devices\/([^/]+)$/.exec(rawPath);
    if (devDelMatch !== null && method === 'DELETE') {
        sendJson(await bridge.removeDevice(decodeURIComponent(devDelMatch[1])));
        return;
    }
    // PATCH /devices/:id {enabled}
    if (devDelMatch !== null && method === 'PATCH') {
        const body = await readBody();
        sendJson(await bridge.toggleDevice(decodeURIComponent(devDelMatch[1]), body.enabled !== false));
        return;
    }
    // GET /gateway
    if (rawPath === '/gateway' && method === 'GET') {
        sendJson(await bridge.gatewaySettings());
        return;
    }
    // PATCH /gateway {on?, lan?}
    if (rawPath === '/gateway' && method === 'PATCH') {
        const body = await readBody();
        sendJson(await bridge.saveGateway(body.on, body.lan));
        return;
    }
    // GET /stats/overview
    if (rawPath === '/stats/overview' && method === 'GET') {
        sendJson(await bridge.overview());
        return;
    }
    // GET /stats/series?sinceDays=90 或 ?from=YYYY-MM-DD&to=YYYY-MM-DD
    if (rawPath === '/stats/series' && method === 'GET') {
        const n = Number(query.get('sinceDays') ?? 90);
        sendJson(await bridge.series({
            sinceDays: Number.isFinite(n) && n > 0 ? Math.floor(n) : 90,
            from: query.get('from') ?? undefined,
            to: query.get('to') ?? undefined,
        }));
        return;
    }
    // GET /records?type=&from=&to=&limit=&cursor=
    if (rawPath === '/records' && method === 'GET') {
        const limit = Number(query.get('limit') ?? 0);
        const cursor = Number(query.get('cursor') ?? 0);
        sendJson(await bridge.records({
            type: query.get('type') ?? undefined,
            fromDay: query.get('from') ?? undefined,
            toDay: query.get('to') ?? undefined,
            limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : undefined,
            cursor: Number.isFinite(cursor) && cursor > 0 ? Math.floor(cursor) : undefined,
        }));
        return;
    }
    // PATCH /channels/:id  {on} 或 {opts:{hdr,skip,strict}}
    // （必须排在 /channels/:id/models/:model 之后，否则会抢先吃掉模型路径）
    const channelMatch = /^\/channels\/([^/]+)$/.exec(rawPath);
    if (channelMatch !== null && method === 'PATCH') {
        const body = await readBody();
        const chId = decodeURIComponent(channelMatch[1]);
        if (body.opts !== null && typeof body.opts === 'object') {
            sendJson(await bridge.saveOpts(chId, body.opts));
            return;
        }
        if (typeof body.frozen === 'boolean') {
            sendJson(await bridge.setChannelFrozen(chId, body.frozen));
            return;
        }
        /* 「只连接、不领取」（用户 2026-12-14 要求）：照常连账号、照常路由模型，
           只是别替我自动领积分。与 {on} / {frozen} 是**三件不同的事**，必须分开收，
           否则会互相覆盖 —— 尤其 `{on:false}` 是「停用模型」，不该顺带停领取。 */
        if (typeof body.claimDisabled === 'boolean') {
            sendJson(await bridge.setChannelClaimDisabled(chId, body.claimDisabled));
            return;
        }
        if (typeof body.on === 'boolean') {
            sendJson(await bridge.setChannelOn(chId, body.on));
            return;
        }
        jsonResponse(response, 400, { code: 'BAD_REQUEST', msg: 'body 要给 {on} / {frozen} / {claimDisabled} / {opts:{hdr,skip,strict}}' });
        return;
    }
    // PUT /channels/:id/accounts/order  {order:[id,…]}  → 账号手动顺序
    const orderMatch = /^\/channels\/([^/]+)\/accounts\/order$/.exec(rawPath);
    if (orderMatch !== null && method === 'PUT') {
        const body = await readBody();
        sendJson(await bridge.reorderAccounts(decodeURIComponent(orderMatch[1]), body.order));
        return;
    }
    // DELETE /channels/:id/accounts/:accountId  → 删账号 + 清凭据
    const accDelMatch = /^\/channels\/([^/]+)\/accounts\/([^/]+)$/.exec(rawPath);
    if (accDelMatch !== null && method === 'DELETE') {
        sendJson(await bridge.deleteAccount(decodeURIComponent(accDelMatch[1]), decodeURIComponent(accDelMatch[2])));
        return;
    }
    // PATCH /accounts/:id  {bench|st|offManual}  ·  POST /accounts/:id/retest|reset
    const accActMatch = /^\/accounts\/([^/]+)(?:\/(retest|reset))?$/.exec(rawPath);
    if (accActMatch !== null) {
        const accountId = decodeURIComponent(accActMatch[1]);
        const action = accActMatch[2] ?? '';
        if (action === 'retest' && method === 'POST') {
            sendJson(await bridge.accountRetest(accountId));
            return;
        }
        if (action === 'reset' && method === 'POST') {
            sendJson(await bridge.accountReset(accountId));
            return;
        }
        if (action === '' && method === 'PATCH') {
            const body = await readBody();
            sendJson(await bridge.accountPatch(accountId, body));
            return;
        }
    }
    // 账号迁移（文件由后端直接落盘；凭据绝不经过第三方服务）。
    // ⚠️ 这里必须自己把业务错误翻成 400：外层 /dsh/* catch 只会兜 500，
    //    而前端 dshCall 只在非 2xx 时读 error.msg ⇒ 直接 200 {ok:false} 会显示空白。
    const transferReply = async (work) => {
        try { sendJson(await work()); }
        catch (error) {
            const msg = String(error?.message ?? error);
            response.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
            response.end(JSON.stringify({ ok: false, code: 'TRANSFER_FAILED', msg,
                error: { message: msg, code: 'TRANSFER_FAILED' } }));
        }
    };
    if (rawPath === '/account-transfer/inventory' && method === 'GET') {
        return transferReply(() => bridge.transferInventory());
    }
    if (rawPath === '/account-transfer/export' && method === 'POST') {
        return transferReply(async () => bridge.transferExport(await readBody()));
    }
    if (rawPath === '/account-transfer/preview' && method === 'POST') {
        return transferReply(async () => bridge.transferPreview(await readBody()));
    }
    if (rawPath === '/account-transfer/import' && method === 'POST') {
        return transferReply(async () => bridge.transferImport(await readBody()));
    }
    // GET | PATCH /settings
    if (rawPath === '/settings' && method === 'GET') {
        sendJson(await bridge.settings());
        return;
    }
    if (rawPath === '/settings' && method === 'PATCH') {
        sendJson(await bridge.saveSettings(await readBody()));
        return;
    }
    // GET /logs?limit=&cursor=
    if (rawPath === '/logs' && method === 'GET') {
        const limit = Number(query.get('limit') ?? 100);
        const cursor = Number(query.get('cursor') ?? 0);
        sendJson(await bridge.logs({
            limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 100,
            cursor: Number.isFinite(cursor) && cursor > 0 ? Math.floor(cursor) : 0,
        }));
        return;
    }
    /**
     * GET /calls?limit=&cursor= —— 「调用记录」（用户 2026-12-08 要求单开一页）。
     *
     * ⚠️ 与 `/logs` 是**两个容器**：上面那个读 `op-log.json`（人做的动作），
     * 这里读 `call-log.json`（模型调用流水）。分页契约刻意同形，界面上是同一张
     * 抽屉里的两页；后端绝不能共用一个实例，否则「两个不一样的容器」就没了。
     */
    if (rawPath === '/calls' && method === 'GET') {
        const limit = Number(query.get('limit') ?? 100);
        const cursor = Number(query.get('cursor') ?? 0);
        sendJson(await bridge.calls({
            limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 100,
            cursor: Number.isFinite(cursor) && cursor > 0 ? Math.floor(cursor) : 0,
        }));
        return;
    }
    // GET /export/:type.csv?from=&to=（type ∈ credits|claim|usage）
    const exportMatch = /^\/export\/([^/]+?)\.csv$/.exec(rawPath);
    if (exportMatch !== null && method === 'GET') {
        const csv = await bridge.exportCsv({
            type: decodeURIComponent(exportMatch[1]),
            from: query.get('from') ?? undefined,
            to: query.get('to') ?? undefined,
        });
        response.writeHead(200, {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': `attachment; filename="${exportMatch[1]}.csv"`,
            'access-control-allow-origin': '*',
        });
        // 带 BOM：Excel 打开中文表头/中文内容不乱码。
        response.end('\uFEFF' + csv);
        return;
    }
    // POST /routes  ·  PATCH|DELETE /routes/:id  ·  PUT /routes/:id/steps
    if (rawPath === '/routes' && method === 'POST') {
        sendJson(await bridge.saveRoute(await readBody()));
        return;
    }
    const routeMatch = /^\/routes\/([^/]+)(?:\/(steps))?$/.exec(rawPath);
    if (routeMatch !== null) {
        const routeId = decodeURIComponent(routeMatch[1]);
        const tail = routeMatch[2] ?? '';
        if (tail === 'steps' && method === 'PUT') {
            const body = await readBody();
            sendJson(await bridge.saveRouteSteps(routeId, body.steps));
            return;
        }
        if (tail === '' && method === 'PATCH') {
            sendJson(await bridge.patchRoute(routeId, await readBody()));
            return;
        }
        if (tail === '' && method === 'DELETE') {
            sendJson(await bridge.deleteRoute(routeId));
            return;
        }
    }
    // GET /lan/devices
    if (rawPath === '/lan/devices' && method === 'GET') {
        sendJson(await bridge.lan());
        return;
    }
    // GET /lan/devices/:id/usage  → 该设备按日用量（真实明细，删 Key 也留着）
    const lanUsageMatch = /^\/lan\/devices\/([^/]+)\/usage$/.exec(rawPath);
    if (lanUsageMatch !== null && method === 'GET') {
        sendJson(await bridge.lanUsage(decodeURIComponent(lanUsageMatch[1])));
        return;
    }
    // GET /routes
    if (rawPath === '/routes' && method === 'GET') {
        sendJson(await bridge.routes());
        return;
    }
    // GET /accounts/:id/login-status → 本轮登录是否真正完成（占位条目不等于成功）。
    const loginStatusMatch = /^\/accounts\/([^/]+)\/login-status$/.exec(rawPath);
    if (loginStatusMatch !== null && method === 'GET') {
        sendJson(await bridge.loginStatus(decodeURIComponent(loginStatusMatch[1])));
        return;
    }
    // POST /accounts/callback {pendingId, callbackUrl} → 粘贴回调链接完成浏览器登录
    if (rawPath === '/accounts/callback' && method === 'POST') {
        const body = await readBody();
        sendJson(await bridge.submitLoginCallback(body.pendingId, body.callbackUrl));
        return;
    }
    /**
     * NDJSON 流响应：每行一个 JSON 对象，边测边回传（2026-11-26 用户报障
     * 「点了不知道它还在测」+「真测连通被前端超时掐断」）。
     *
     * - 首行 `{phase:'start', total}` 让页面立刻知道要测几个；
     * - 每测完一个 `{phase:'item', item}`；
     * - 末行 `{phase:'done', items}`；
     * - 桥抛错时 `{phase:'error', msg}`（HTTP 已是 200，不能再改状态码）。
     *
     * ⚠️ 比起「一次性等全部测完再回」，流式有两个实际好处：
     *   ① 页面能画真实进度，而不是靠一个 toast 猜；
     *   ② 响应头立刻发出，后面的逐行数据让前端超时计时器持续有字节可读。
     *      即便如此，前端对这两个接口仍给足超时（见 zhishu.html 的 dshCall 调用），
     *      不能指望「有数据就不会超时」。
     */
    const streamNdjson = async (produce) => {
        response.writeHead(200, {
            'content-type': 'application/x-ndjson; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
            'access-control-allow-origin': '*',
        });
        const write = (value) => {
            if (response.writableEnded) return;
            response.write(`${JSON.stringify(value)}\n`);
        };
        try {
            const final = await produce(write);
            write(final ?? { phase: 'done' });
        }
        catch (error) {
            write({ phase: 'error', code: 'PROBE_FAILED', msg: String(error?.msg ?? error?.message ?? error) });
        }
        finally {
            response.end();
        }
    };
    // POST /models/probe-real {items:[{provider, model}]} → 真发一次最小请求（会计费）
    if (rawPath === '/models/probe-real' && method === 'POST') {
        const body = await readBody();
        /* ⚠️ 上限 24 与前端 PROBE_MAX / 后端 probeRealModels 一致（2026-12-18）：
           这里还留着旧的 8 会把 9 步以上链路静默截掉 —— 用户看到进度条只走 8 个，
           后面的模型永远测不到，且界面不提示。 */
        const items = Array.isArray(body?.items) ? body.items.slice(0, 24) : [];
        await streamNdjson(async (write) => {
            write({ phase: 'start', total: items.length });
            const result = await bridge.probeRealModels(body, {
                onProgress: (item) => write({ phase: 'item', item }),
            });
            return { phase: 'done', ok: result?.ok !== false, items: result?.items ?? [] };
        });
        return;
    }
    // POST /models/probe-capabilities {items, force?} → 真实图片/思考请求（会计费）
    if (rawPath === '/models/probe-capabilities' && method === 'POST') {
        const body = await readBody();
        /* 同上：上限 24，与前端 PROBE_MAX 一致。 */
        const items = Array.isArray(body?.items) ? body.items.slice(0, 24) : [];
        await streamNdjson(async (write) => {
            write({ phase: 'start', total: items.length });
            const result = await bridge.probeCapabilities(body, {
                onProgress: (item) => write({ phase: 'item', item }),
            });
            return { phase: 'done', ok: result?.ok !== false, items: result?.items ?? [] };
        });
        return;
    }
    // GET /models/capability-probes → 真测能力缓存（零请求）
    if (rawPath === '/models/capability-probes' && method === 'GET') {
        sendJson(await bridge.capabilityProbes());
        return;
    }
    // POST /models/probe {items:[{provider, model}]} → 链路模型能力探测
    if (rawPath === '/models/probe' && method === 'POST') {
        const body = await readBody();
        sendJson(await bridge.probeModels(body));
        return;
    }
    // GET /model-overrides → 全部模型参数覆盖
    if (rawPath === '/model-overrides' && method === 'GET') {
        sendJson(await bridge.modelOverrides());
        return;
    }
    // POST /model-overrides {provider, model, contextWindow?, maxTokens?}
    if (rawPath === '/model-overrides' && method === 'POST') {
        const body = await readBody();
        sendJson(await bridge.saveModelOverride(body));
        return;
    }
    // PATCH /routes/builtin/lucky {on} → 内置「幸运儿」链路开关
    if (rawPath === '/routes/builtin/lucky' && method === 'PATCH') {
        const body = await readBody();
        sendJson(await bridge.setLuckyRoute(body.on !== false));
        return;
    }
    /**
     * GET /doctor → 运行时诊断快照（`lib/doctor.js` 的唯一数据源）。
     *
     * ⚠️ 只读、**不发任何上游请求**：账号表来自池的内存副本，自动签到状态走
     * `usage.autoCheckin`（纯本地读写）。诊断命令的价值在于「随手能跑」，
     * 一旦它开始打网络，跑一次就可能烧掉积分、或者卡住 30 秒。
     * ⚠️ 不含凭据值：账号只给 id / provider / 昵称 / 冷却与封号标记。
     */
    if (rawPath === '/doctor' && method === 'GET') {
        sendJson(await bridge.doctor());
        return;
    }
    // GET /health
    if (rawPath === '/health' && method === 'GET') {
        sendJson(await bridge.health());
        return;
    }
    jsonResponse(response, 404, { code: 'NOT_FOUND', msg: '接口不存在：' + rawPath, error: { message: 'unknown dsh path: ' + rawPath, code: 'not_found' } });
}
/** 请求是否来自**本机回环**（127.0.0.0/8、::1、::ffff:127.*）。 */
function isLoopbackRequest(request) {
    const raw = String(request.socket?.remoteAddress ?? '');
    const ip = raw.replace(/^::ffff:/, '');
    return ip === '::1' || ip === '127.0.0.1' || ip.startsWith('127.');
}

function authorized(request, gateKey, deviceKeysProvider) {
    // 账号中枢（/dsh/*）用 X-Device-Key 头带钥匙；OpenAI 兼容端点用 Bearer。
    // 两者等价：同一把门 key 或任一启用设备 key 都放行。
    const bearer = request.headers.authorization;
    const headerKey = request.headers['x-device-key'];
    const presented = typeof bearer === 'string' && bearer.startsWith('Bearer ')
        ? bearer.slice('Bearer '.length)
        : (typeof headerKey === 'string' ? headerKey.trim() : '');
    if (presented === '') return { ok: false };
    // 门 key 恒比对（设备 id 留空，表示「门 key」，不记设备 IP）。
    if (presented === gateKey) return { ok: true, deviceId: '' };
    // 设备 key **每次现读**（函数式注入）：用户增删设备后下一次请求立即生效，
    // 不用重启网关。provider 缺席/抛错时按「无设备」处理，绝不让鉴权路径炸掉。
    let rows = [];
    try {
        rows = deviceKeysProvider?.() ?? [];
    }
    catch {
        rows = [];
    }
    if (!Array.isArray(rows)) rows = [];
    /**
     * 设备 key 校验，**带作用域**（2026-11-25）。
     *
     * ⚠️ `local` 作用域的 key 只在**回环**请求上有效：它给本机软件用，
     * 一旦从局域网打进来就必须拒绝，否则「本机 key」等于局域网 key。
     * 门 key 不受此限（它是运维钥匙，行为与升级前一致）。
     */
    const fromLoopback = isLoopbackRequest(request);
    for (const row of rows) {
        if (row?.enabled === false) continue;
        if (typeof row?.key !== 'string' || row.key === '' || row.key !== presented) continue;
        const scope = row?.scope === 'local' ? 'local' : 'lan';
        if (scope === 'local' && !fromLoopback) return { ok: false, reason: 'local-key-from-lan' };
        return { ok: true, deviceId: row.id ?? '' };
    }
    return { ok: false };
}
function getHome(options) {
    return options.home ?? options.env?.DSH_HOME ?? process.env.DSH_HOME ?? join(homedir(), '.dsh');
}
export function createOpenAiGateway(options) {
    const env = options.env ?? process.env;
    const config = resolveGatewayConfig(env, { allowLan: options.allowLan === true });
    // 密钥在**创建时**解析（而不是 start 时）：设置页要能在网关未运行时也能
    // 读到它，用户才能配置外部客户端。
    const apiKey = loadOrCreateApiKey(getHome(options), env);
    const key = apiKey.value;
    // 鉴权 key 列表 = 门 key + 启用设备 key（多设备各一把）。
    // 设备表**函数式注入**（options.deviceKeys）：每次鉴权现调，增删设备立即生效。
    const deviceKeysProvider = typeof options.deviceKeys === 'function' ? options.deviceKeys : () => (Array.isArray(options.deviceKeys) ? options.deviceKeys : []);
    // 设备 IP 回写器（options.deviceToucher）：(deviceId, ip) => void，异步、绝不抛错。
    const deviceToucher = typeof options.deviceToucher === 'function' ? options.deviceToucher : undefined;
    const bodyLimit = options.maxBodyBytes ?? BODY_LIMIT;
    const logger = options.logger ?? defaultLogger;
    let server;
    /**
     * **是否正在监听**（`server` 句柄存在 ≠ 在监听）。
     *
     * ⚠️⚠️ 引入理由（对抗审计 P0）：`detachListen()` 必须让「端口已交出」，但
     * **不能丢掉 `server` 句柄** —— 那是 `close()` 唯一能调 `closeAllConnections()`
     * 强制断开的手段。上一版把 `server = undefined`，于是已 detach 的实例走
     * `closeActiveOnly()`，**只 abort 不断连**：`abort()` 是**拉模型**，上游若卡住
     * （永不 resolve 的 await）就永远读不到 `signal.aborted` ⇒ `active` 永不清空
     * ⇒ **socket 永不断开、客户端永久静默**（实测等满 20s 仍挂着），而 `close()`
     * 还打「已关闭」+「将中断剩余 N 个」两句谎话。
     *
     * ⇒ 拆成两个概念：`server` = 句柄（用于强制断开，detach 后仍保留）；
     *   `listening` = 是否在 accept 新连接（detach 后置 false）。
     */
    let listening = false;
    /**
     * **已摘除但可能仍有在途 socket** 的 server 句柄。
     *
     * ⚠️⚠️ 存在的理由（对抗审计 P1-b）：`close()` 一旦把 `server` 置 `undefined`，
     * 后续再调 `close()` 就走 `closeActiveOnly()` —— 那里**没有任何句柄**可以调
     * `closeAllConnections()`。于是「先排水 10 分钟的旧实例，后来想强关它」这件事
     * 做不到：实测第二次 `close({drainActiveMs:0})` 之后客户端仍挂着
     * （事件只有 `status:200`、没有 `aborted`）。
     *
     * ⇒ 记住最后一个句柄，让「再次 close」仍能强制断开。
     */
    let retired;
    /**
     * 正在启动中（已 `listen()` 但还没收到 `listening`）的实例。
     *
     * ⚠️ 存在的理由（对抗审计 P1）：`close()` 只看 `server` 槽位，而槽位现在只在
     * listen **成功后**才赋值（否则 `close()` 会把一个尚未监听的 server 关掉，
     * 导致 `start()` 等的 `listening` 永不到来 ⇒ 永久挂起）。因此 `close()` 必须
     * 另有途径找到「正在启动中」的那一个并请求它放弃，否则「启动中关掉」会变成
     * 「start 永挂」。
     */
    let pendingStart;
    let boundPort = config.port;
    const active = new Set();
    const describe = (error) => (error instanceof Error ? error.message : String(error));
    const handleModels = async (response) => {
        // ⚠️ 走 collectGatewayCatalogSnapshot 而不是裸采集：这条链路上有四个调用点
        // （本端点、`/v1/reasoning-efforts`、设置页 `gateway.getEnabled`、`sync.preview`），
        // 每次都全量采集一次 = 12 个 `listModels` + 每个模型一次 `resolveModelInfo`
        // （实测 369 次）。缓存 30 秒后，客户端反复扫目录不再放大上游请求。
        //
        // 逐个 catch 的容错在 collectGatewayModels 里（设置页的 RPC 复用同一份，
        // 两处各写一遍必然漂移）；档位/窗口是**附加信息**，某个模型解析不出来
        // 只是它没有该字段，绝不能让整份目录跟着失败。
        const catalog = await collectGatewayCatalogSnapshot(options.llm, {
            onError: (provider, error) => {
                logger.warn(`[openai-gateway] ${provider}：${describe(error)}`);
            },
        });
        jsonResponse(response, 200, {
            object: 'list',
            data: toOpenAiModels(applyGatewayContextWindows(catalog.groups, catalog.details.contextWindows), catalog.details.effortViews),
        });
    };
    /**
     * `GET /v1/reasoning-efforts`：**思考档位对照表**（本网关特有的只读端点）。
     *
     * ## 为什么需要它（真实缺陷）
     *
     * 各 provider 的档位 id 是上游 wire 值（`light` / `extra_high` / `xhigh` / `on`），
     * 而走 OpenAI 协议的客户端只有固定 8 档词汇。客户端**无法表达**那些私有 id，
     * 用户只能照 DSH 界面上显示的名字（Max / Extra / Extra High）猜着填，
     * 猜错就是 400。翻译层让「猜错也不会失败」，本端点让「不必猜」：
     * 每个模型的 `openai_efforts` 就是可以直接抄进客户端的那一组，
     * `resolutions` 则把 8 个规范名逐一的结局说清（原样 / 就近 / 无法表达 / 不下发）。
     *
     * ⚠️ `/v1/models` 里也带同一份视图（`reasoning` 字段）。两处**必须同源**：
     * 这里给人和脚本查，那里给会自动扫目录的工具查；各算一遍必然漂移。
     */
    const handleReasoningEfforts = async (response) => {
        // 与 `/v1/models` 共用同一份缓存快照 —— 两个端点**必须同源**（各算一遍
        // 必然漂移，而漂移的症状正是「这里说有两档、那里说没有」）。
        const catalog = await collectGatewayCatalogSnapshot(options.llm, {
            onError: (provider, error) => {
                logger.warn(`[openai-gateway] ${provider}：${describe(error)}`);
            },
        });
        jsonResponse(response, 200, {
            object: 'list',
            // 客户端能说出口的全部档位名（由弱到强）。CC Switch 的档位多选器就是这 8 个。
            canonical: [...CANONICAL_REASONING_EFFORTS],
            data: toGatewayModelIds(catalog.groups, catalog.details.effortViews).map((model) => {
                const reasoning = model.reasoning;
                const declared = reasoning?.efforts.map((effort) => effort.id) ?? [];
                return {
                    id: model.id,
                    efforts: reasoning?.efforts ?? [],
                    ...reasoning?.default === undefined ? {} : { default: reasoning.default },
                    // 可以直接抄进 OpenAI 客户端的规范名；`efforts` 为空时它也为空
                    // （该模型不声明档位 → 网关不下发任何档位，按模型默认走）。
                    openai_efforts: reasoning?.openai_efforts ?? [],
                    resolutions: effortResolutions(declared),
                };
            }),
        });
    };
    /**
     * 解析模型元信息。失败按「模型不可解析」回 404，而不是笼统的 502 ——
     * OpenAI 客户端据此区分「换个模型名重试」与「上游故障」，前者不该被当作可重试错误。
     */
    const resolveModelInfo = async (route, signal) => {
        try {
            return await options.llm.resolveModelInfo(route.provider, route.model, signal);
        }
        catch (error) {
            // 取消导致的抛错不是「模型不存在」，不能被改写成 404。
            if (signal.aborted)
                throw new OpenAiGatewayError('request was aborted', 499, 'aborted', 'aborted');
            throw new OpenAiGatewayError(`model ${route.provider}/${route.model} could not be resolved: ${describe(error)}`, 404, 'invalid_request_error', 'model_not_found');
        }
    };
    /**
     * 失败时给出「你是不是想用 X」的建议。
     *
     * ⚠️ **目录只在出错时才去查**（正常请求零额外开销），且用的是与
     * `/v1/models` 完全相同的采集器 —— 建议里给出的 ID 必须真能被网关接受，
     * 两处各查一遍必然漂移，而漂移的症状是「按提示改了还是不行」。
     */
    const makeSuggestion = (requestedId) => async (message) => {
        if (!looksLikeMissingModel(message))
            return undefined;
        const catalog = await loadModelIdsHint();
        const found = findCaseInsensitiveSuggestion(requestedId, catalog);
        return found === undefined ? undefined : `你是不是想用 ${found}`;
    };
    /**
     * 纠错建议用的模型 ID 清单。
     *
     * 惰性 + 只取一次：出错是少数情况，正常路径连这个数组都不会构造。
     * 取失败（某个 provider 未登录）时退化为空清单 —— 拿不到建议只是少一句
     * 提示，绝不能因此把真正的错误盖掉。
     */
    let hintLoaded = false;
    let modelIdsHint = [];
    const loadModelIdsHint = async () => {
        if (!hintLoaded) {
            hintLoaded = true;
            try {
                // 复用目录缓存：这条提示是少数路径，但没必要为此再打一遍 12 个 provider。
                modelIdsHint = toGatewayModelIds((await collectGatewayCatalogSnapshot(options.llm)).groups)
                    .map((model) => model.id);
            }
            catch {
                modelIdsHint = [];
            }
        }
        return modelIdsHint;
    };
    /**
     * 启动「周期性清理空闲连接」的定时器（见 `close()` 里的长注释）。
     *
     * ⚠️ 首个 tick 前**手动补扫一次**：`setInterval` 的第一个回调要等一个周期，
     * 而「响应刚 end、socket 变 idle」这个瞬间往往就落在那个周期内 —— 不补扫的话
     * 白等一个周期，宽限窗口被浪费掉 {@link CLOSE_IDLE_POLL_MS} 毫秒。
     *
     * @returns 定时器句柄；宿主没有该 API 时返回 `undefined`（调用方需 `clearInterval`）
     */
    const startIdleSweeper = (target) => {
        if (typeof target.closeIdleConnections !== 'function')
            return undefined;
        target.closeIdleConnections();
        const timer = setInterval(() => {
            // ⚠️ 目标可能已被强制断开/关闭，`closeIdleConnections` 在那种状态下仍是安全
            // 的空操作（Node 实测不抛）；仍包一层是因为我们**不能**让定时器里的异常
            // 变成 uncaughtException（那会打死整个 DSH 进程）。
            try {
                target.closeIdleConnections();
            }
            catch { /* 已关闭，忽略 */ }
        }, CLOSE_IDLE_POLL_MS);
        timer.unref?.();
        return timer;
    };
    /**
     * 等在途请求排空，最多等 `budgetMs`。
     *
     * @returns `true` = 已排空；`false` = 预算耗尽仍有在途
     *
     * ⚠️ 用**轮询**而不是事件通知：`active` 是 `Set<AbortController>`，`withRequest`
     * 的 `finally` 里 `delete`，但没有「集合变空」的事件。加一套事件机制的复杂度
     * 远高于每 {@link CLOSE_IDLE_POLL_MS} 看一眼（而且这个值已经被验证足够细）。
     */
    const awaitActiveDrained = async (budgetMs) => {
        const deadline = Date.now() + budgetMs;
        while (active.size > 0) {
            if (Date.now() >= deadline)
                return false;
            await new Promise((resolve) => {
                const timer = setTimeout(resolve, CLOSE_IDLE_POLL_MS);
                timer.unref?.();
            });
        }
        return true;
    };
    /**
     * 只处理在途请求（监听已由 `detachListen()` 交出）。
     *
     * 换绑流程：`detachListen()` 交端口 → 新实例接管 → 旧实例调本函数排水。
     * 此时 `server === undefined`，但 `active` 可能非空 —— 早退会让排水静默失效
     * （在途请求永久占着实例，且没人再管它们）。
     */
    const closeActiveOnly = async (drainActiveMs) => {
        if (drainActiveMs > 0) {
            const drained = await awaitActiveDrained(drainActiveMs);
            if (!drained) {
                logger.warn(`[openai-gateway] 在途请求未在 ${drainActiveMs}ms 内跑完，将中断剩余 ${active.size} 个`);
            }
        }
        for (const controller of active)
            controller.abort();
        // ⚠️ abort 是**拉模型**，上游卡住时它永远读不到 ⇒ 必须有**强制断开**兜底
        // （对抗审计 P0/P1-b）。句柄取自 `retired`（`server` 已被摘除）。
        if (active.size > 0 && retired !== undefined) {
            try {
                if (typeof retired.closeAllConnections === 'function')
                    retired.closeAllConnections();
                else if (typeof retired.closeIdleConnections === 'function')
                    retired.closeIdleConnections();
                logger.warn('[openai-gateway] 在途请求未自行收尾，已强制断开');
            }
            catch { /* 已关闭，忽略 */ }
        }
        logger.info('[openai-gateway] 已关闭');
    };
    /**
     * 两个端点共用的「请求生命周期」外壳：绑定取消、统一错误翻译。
     *
     * ⚠️ **必须共用**：`/v1/chat/completions` 与 `/v1/responses` 的错误出口若各写
     * 一遍，迟早出现「同一个错误在一个 URL 上回 404、在另一个上回 502」——
     * 而 502 会被客户端当可重试故障白耗额度，这正是当初引入 404 翻译要修的问题。
     */
    const withRequest = async (request, response, run) => {
        const controller = new AbortController();
        active.add(controller);
        const abort = () => controller.abort();
        const onClose = () => {
            if (!response.writableEnded)
                controller.abort();
        };
        request.once('aborted', abort);
        response.once('close', onClose);
        try {
            await run(controller.signal);
        }
        catch (error) {
            if (!response.headersSent && !response.destroyed) {
                const converted = failureToOpenAiError(error);
                jsonResponse(response, converted.status, converted.body);
            }
        }
        finally {
            request.removeListener('aborted', abort);
            response.removeListener('close', onClose);
            active.delete(controller);
        }
    };
    /** SSE 响应头（两个端点的流式出口一致）。 */
    const writeSseHead = (response) => {
        response.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
            'access-control-allow-origin': '*',
        });
    };
    /**
     * 档位被「翻译」或「丢弃」时记一条日志。
     *
     * ⚠️ 两种情况必须分开记，且**级别不同**：
     *
     * - `translated`（客户端给的是通用名、模型用的是私有 id，已就近下发）用 `info`：
     *   加了翻译层之后这是**正常路径**（CC Switch 给 TRAE 的 `low` 每一轮都会被翻译），
     *   用 warn 会把日志刷满，反而掩盖真正的异常；
     * - `unexpressible`（模型根本没有这一族的档位，本次不下发）用 `warn`：
     *   用户的设置确实没生效，这是需要被看见的事。
     *
     * 两件事都不回给客户端（OpenAI 协议里没有承载它的位置），故日志 + 对照表端点
     * （`GET /v1/reasoning-efforts`）是它们唯一的出口。
     */
    const logEffortNotice = (route, notice) => {
        const target = `${route.provider}/${route.model}`;
        if (notice.outcome === 'translated') {
            logger.info(`[openai-gateway] ${target}：思考档位 ${notice.requested} 不是该模型声明的 id，`
                + `已按强度就近下发 ${notice.applied}`);
            return;
        }
        logger.warn(`[openai-gateway] ${target}：思考档位 ${notice.requested} 无法表达`
            + '（该模型没有这一族的档位），本次不下发该参数、按模型默认走');
    };
    const handleChat = async (request, response, deviceId = '') => {
        await withRequest(request, response, async (signal) => {
            const body = await readJson(request, signal, bodyLimit);
            const route = parseModelRoute(body.model);
            const modelInfo = await resolveModelInfo(route, signal);
            const reasoningEffort = normalizeReasoningEffort(body.reasoning_effort, modelInfo, route.provider, route.model, (notice) => logEffortNotice(route, notice));
            // ⚠️ 2026-11-22（缺陷 S1）：这里原先用 `typeof === 'number'` 过滤，
            // 再把结果当 override 传给 `toGenerateOptions` —— 而它的 `tokenValue`
            // 在 override 非 undefined 时被**整个短路**，于是 `-5 / 0 / 1.5 / 1e21`
            // 会原样进 GenerateOptions；`/v1/responses`（下文的
            // `responsesMaxOutputTokens`）却会正确 400。现在 Chat 端也先过同一份
            // `tokenValue` 判据（`chatMaxTokens`），钳制仍只由 `normalizeMaxTokens` 做。
            const requestedMaxTokens = chatMaxTokens(body);
            const maxTokens = requestedMaxTokens === undefined
                ? undefined
                : normalizeMaxTokens(requestedMaxTokens, route.provider, route.model);
            const generate = await toGenerateOptions(body, signal, reasoningEffort, maxTokens, {
                bridge: options.attachments,
                limits: options.imageLimits,
            });
            /**
             * ⚠️ **不要在网关这里再加一层记账**（2026-11-22 实测）：适配器层的记账
             * 代理本来就会拦到网关请求（`markGatewayChannel/Device` 把 channel 标成
             * gateway），两层同时记 ⇒ 一次调用在明细里出现**两条**。
             * 「网关用量读不到」的真因是 `token-ledger` 里两个未定义变量把整个记账
             * 函数抛掉了（已修），不是缺一支记账。
             */
            const stream = options.llm.stream(markGatewayDevice(markGatewayChannel(generate), deviceId));
            const fullId = `${route.provider}/${route.model}`;
            if (body.stream === true) {
                writeSseHead(response);
                // ⚠️⚠️ 同 `handleResponses` 的缺陷（Gitee issue IKQODR 缺陷 1 §4.3）：
                //
                // `toOpenAiSse` 的**四个出口都会发** `[DONE]`（上游错误 / 缺 finish /
                // 正常结束 / catch 分支各一条）。而上一版在循环之后再无条件补发一条
                // ⇒ **正常结束时客户端收到两个 `[DONE]`**（实测确认）。
                //
                // 多数客户端读到一个就结束、能容忍重复；但严格按协议解析的实现会把它当
                // 异常收尾。两个端点必须**同口径**（都是「只在真被打断时才补」）。
                let interrupted = false;
                for await (const event of toOpenAiSse(stream, undefined, fullId, makeSuggestion(fullId))) {
                    if (signal.aborted || response.destroyed) {
                        interrupted = true;
                        break;
                    }
                    response.write(event);
                }
                // 只在**真的被打断**（网关换绑/关闭）时补发终止帧：
                // 否则客户端收到**没有 `data: [DONE]` 的半截 SSE**，严格按 OpenAI 协议
                // 解析的客户端会把这次收尾当成**异常截断**（它等的正是 `[DONE]`）。
                //
                // ⚠️ 这里**不是**在掩盖错误：abort 是调用方主动发起的（换绑/关闭），
                // 补 `[DONE]` 等于告诉客户端「这轮到此为止」，是协议要求的最小收尾。
                if (interrupted && !response.destroyed && !response.writableEnded) {
                    try {
                        response.write('data: [DONE]\n\n');
                    }
                    catch { /* socket 已断，忽略 */ }
                }
                if (!response.writableEnded)
                    response.end();
            }
            else {
                const result = await collectOpenAiCompletion(stream, undefined, fullId, makeSuggestion(fullId));
                jsonResponse(response, 200, result);
            }
        });
    };
    /**
     * `POST /v1/responses`（OpenAI Responses API）。
     *
     * 与 `handleChat` 的差别**只在协议外壳**：模型路由、思考档位归一化、输出预算
     * 钳制（`normalizeMaxTokens`）、纠错建议、取消与错误翻译全部同源 —— 换了个
     * URL 就换了套行为是最难排查的一类缺陷。
     */
    const handleResponses = async (request, response, deviceId = '') => {
        await withRequest(request, response, async (signal) => {
            const body = await readJson(request, signal, bodyLimit);
            const route = parseModelRoute(body.model);
            const modelInfo = await resolveModelInfo(route, signal);
            const reasoningEffort = normalizeReasoningEffort(responsesReasoningEffort(body), modelInfo, route.provider, route.model, (notice) => logEffortNotice(route, notice));
            const requestedMaxTokens = responsesMaxOutputTokens(body);
            const maxTokens = requestedMaxTokens === undefined
                ? undefined
                : normalizeMaxTokens(requestedMaxTokens, route.provider, route.model);
            const generate = await toResponsesGenerateOptions(body, signal, reasoningEffort, maxTokens, {
                bridge: options.attachments,
                limits: options.imageLimits,
            }, (dropped) => {
                // ⚠️ 丢弃是**有意**的降级（拒绝会让 Codex 这类客户端的整轮对话直接失败，
                // 见 responses.ts 文件头「工具」一节），但绝不能连日志都没有 ——
                // 否则「模型看不到某个工具」这件事在事后无从解释。
                logger.warn(`[openai-gateway] /v1/responses：工具类型 ${dropped.type}`
                    + `${dropped.name === undefined ? '' : `（${dropped.name}）`}`
                    + ' 无法用 DSH 的 ToolSchema 表达，已从本次请求丢弃');
            });
            /**
             * ⚠️ **不要在网关这里再加一层记账**（2026-11-22 实测）：适配器层的记账
             * 代理本来就会拦到网关请求（`markGatewayChannel/Device` 把 channel 标成
             * gateway），两层同时记 ⇒ 一次调用在明细里出现**两条**。
             * 「网关用量读不到」的真因是 `token-ledger` 里两个未定义变量把整个记账
             * 函数抛掉了（已修），不是缺一支记账。
             */
            const stream = options.llm.stream(markGatewayDevice(markGatewayChannel(generate), deviceId));
            const fullId = `${route.provider}/${route.model}`;
            // 响应 id 由网关生成：本网关**无状态**，这个 id 只用于客户端关联，
            // 不能拿它回来查（`GET /v1/responses/{id}` 一律 404）。
            const responseId = `resp_${randomUUID().replaceAll('-', '')}`;
            if (body.stream === true) {
                writeSseHead(response);
                // ⚠️⚠️ 必须区分「循环为什么结束」（Gitee issue IKQODR 缺陷 1，用户报障）：
                //
                // `for await` 结束有**两种**成因，而上一版没区分：
                //   ① 上游流**自然收尾** —— `toResponsesSse` 已经 yield 了
                //      `response.completed`（截断时是 `response.incomplete`，上游失败时是
                //      `response.failed`，都由它负责）；
                //   ② 本轮**被中断**（`signal.aborted` / `response.destroyed`）——
                //      生成器被提前 return，流里**没有任何终止事件**。
                //
                // 上一版只检查 `!response.writableEnded`，而**自然收尾时它同样是 false**
                // （此时还没调 `end()`）⇒ ① 也命中 ⇒ **每一次成功的请求都被追加一条
                // `response.failed`，客户端把已经完整收到的一轮判为失败**，且文案谎称
                // 「网关已关闭」而网关根本没关。实测（issue 复现）：事件序列末尾是
                // `response.completed` → `response.failed`。
                //
                // ⚠️ 这个坑极易误导排查：原注释写的是「被 abort 时补发」——读起来像条件
                //   已经存在，而代码里没有。**注释描述意图，不等于实现了意图。**
                let interrupted = false;
                for await (const event of toResponsesSse(stream, responseId, fullId, body, makeSuggestion(fullId))) {
                    if (signal.aborted || response.destroyed) {
                        interrupted = true;
                        break;
                    }
                    response.write(event);
                }
                // 只在**真的被打断**时补发终止事件（原意图完整保留）：否则客户端会停在
                // 一个没有终止事件的半截流上。Responses 的流必须以 `response.completed`
                // 或 `response.failed` 之一结束（见 `responses.ts` 的注释）。
                //
                // ⚠️ 用 `response.failed` 而不是 `completed`：本轮确实被中途取消了，
                // 谎报 `completed` 会让客户端把半截输出当完整结果持久化。
                if (interrupted && !response.destroyed && !response.writableEnded) {
                    try {
                        response.write(`event: response.failed\ndata: ${JSON.stringify({
                            type: 'response.failed',
                            response: {
                                id: responseId,
                                object: 'response',
                                status: 'failed',
                                error: { code: 'server_error', message: '网关已关闭，本轮被中止' },
                            },
                        })}\n\n`);
                    }
                    catch { /* socket 已断，忽略 */ }
                }
                if (!response.writableEnded)
                    response.end();
            }
            else {
                const result = await collectResponsesResult(stream, responseId, fullId, body, makeSuggestion(fullId));
                jsonResponse(response, 200, result);
            }
        });
    };
    const requestHandler = (request, response) => {
        if (request.method === 'OPTIONS') {
            response.writeHead(204, {
                'access-control-allow-origin': '*',
                'access-control-allow-headers': 'Authorization, Content-Type, X-Device-Key',
                'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
            });
            response.end();
            return;
        }
        // ── 账号中枢 UI（/ui/*）：免鉴权的静态资源 ──
        // HTML 本身不含数据；数据走 /dsh/*（要 key）。iframe 从同源加载它。
        const reqUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
        const reqPath = reqUrl.pathname;
        if ((reqPath === '/ui' || reqPath === '/ui/' || reqPath === '/ui/zhishu.html') && request.method === 'GET') {
            /**
             * ⚠️⚠️ **带版本号跳一次，破 WebView 缓存**（2026-12-13）。
             *
             * 现象：改了 `zhishu.html`，用户「关掉 App 再开」仍看到旧文案；而**后端字段**
             * （`claimNote` 等）每次都立刻生效 ⇒ 说明 HTML 本体被缓存住了，
             * 只有数据在更新。`cache-control: no-cache` 在部分 Android WebView 上不够。
             *
             * ⇒ 请求里没有 `v=<当前版本>` 时，**302 到带 v 的同一 URL**（保留 `api` / `key`）：
             *   浏览器按新 URL 取，缓存自然失效；旧页面下次导航就会拿到新的。
             */
            let buildIdForUrl = 'unknown';
            try {
                buildIdForUrl = JSON.parse(readFileSync(joinPath(dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json'), 'utf-8')).version ?? 'unknown';
            }
            catch { /* 读不到就不加版本号，退化为旧行为 */ }
            if (buildIdForUrl !== 'unknown' && reqUrl.searchParams.get('v') !== buildIdForUrl) {
                const next = new URL(reqUrl.toString());
                next.pathname = '/ui/zhishu.html';
                next.searchParams.set('v', buildIdForUrl);
                response.writeHead(302, { location: next.pathname + next.search, 'cache-control': 'no-store' });
                response.end();
                return;
            }
            try {
                const here = dirname(fileURLToPath(import.meta.url));
                /**
                 * ⚠️⚠️ **页面构建戳改成「服务时注入」**（2026-12-13）。
                 *
                 * 原先是页面里手写 `window.JY_UI_BUILD='1.7.18'` —— 谁也没记得跟着改，
                 * 结果连续几轮「改了前端却看不到」无从判断到底是没做还是**没刷**。
                 * ⇒ 现在由服务端把真实版本注进去，永远与 `package.json` 一致；
                 *   页面用它可以**自动发现自己是旧版并提示/自动刷新**。
                 */
                let buildId = 'unknown';
                try {
                    buildId = JSON.parse(readFileSync(joinPath(here, '..', '..', 'package.json'), 'utf-8')).version ?? 'unknown';
                }
                catch { /* 版本读不到就写 unknown，不因此 500 */ }
                const raw = readFileSync(joinPath(here, '..', 'ui', 'zhishu.html'), 'utf-8');
                const html = raw.replace(/window\.JY_UI_BUILD\s*=\s*'[^']*'/, `window.JY_UI_BUILD = '${buildId}'`);
                /**
                 * ★ **gzip 传输**（2026-12-09）：这页 464KB 明文，而手机 WebView
                 * 每次 iframe 重建都要收一遍。压完通常 ~90KB，省的不只是流量 ——
                 * 老机器上「收 + 解 + 解析」整条链都更短。
                 *
                 * ⚠️ 只在客户端**声明支持**时才压（`accept-encoding: gzip`），
                 *    否则某些 WebView 拿到 gzip 字节会直接白屏。
                 * ⚠️ `vary: accept-encoding` 必须带：否则中间缓存可能把压过的
                 *    版本发给不支持压缩的客户端。
                 */
                const acceptsGzip = /(?:^|,)\s*gzip\s*(?:;|,|$)/i.test(String(request.headers['accept-encoding'] ?? ''));
                const headers = {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-cache',
                    vary: 'accept-encoding',
                };
                if (acceptsGzip) {
                    const zipped = gzipSync(Buffer.from(html, 'utf-8'));
                    response.writeHead(200, { ...headers, 'content-encoding': 'gzip', 'content-length': String(zipped.length) });
                    response.end(zipped);
                }
                else {
                    response.writeHead(200, headers);
                    response.end(html);
                }
            }
            catch (error) {
                response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
                response.end('UI 资源缺失: ' + String(error?.message ?? error));
            }
            return;
        }
        /**
         * GET /ui/material-icons.woff2 —— 账号中枢的图标字体（2026-12-09）。
         *
         * ## 为什么拆成独立文件
         *
         * 原先这份 128KB 字体以 **base64 内嵌在 HTML 的 `<style>` 里**（占整页 27%）。
         * 后果：每次 iframe 加载都要把 HTML 解析大 171KB，并且那份 base64 文本
         * 常驻在样式表里。用户报障「另一台更好的手机点开插件再切回对话直接卡死」，
         * 内存压力是可疑方向之一 ⇒ 拆出来让它可被 WebView **单独缓存**。
         *
         * ⚠️ **必须带长缓存**（`immutable`）：字体内容随插件升级才变，
         *    而 iframe 每次重建都会重新请求 ⇒ 没有缓存就等于没拆。
         * ⚠️ 只允许这一个固定文件名（不接受路径拼接，避免目录穿越）。
         */
        if (reqPath === '/ui/material-icons.woff2' && request.method === 'GET') {
            try {
                const here = dirname(fileURLToPath(import.meta.url));
                const font = readFileSync(joinPath(here, '..', 'ui', 'material-icons.woff2'));
                response.writeHead(200, {
                    'content-type': 'font/woff2',
                    'cache-control': 'public, max-age=31536000, immutable',
                    'content-length': String(font.length),
                });
                response.end(font);
            }
            catch (error) {
                response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
                response.end('字体缺失: ' + String(error?.message ?? error));
            }
            return;
        }
        const authResult = authorized(request, key, deviceKeysProvider);
        if (!authResult.ok) {
            // 账号中枢（/dsh/*）认 `code:'AUTH'`；OpenAI 兼容端点沿用原 error 结构。
            const isUiPath = reqPath === '/dsh' || reqPath.startsWith('/dsh/');
            jsonResponse(response, 401, {
                ...(isUiPath ? { code: 'AUTH', msg: '设备 Key 缺失或已失效，请在设置里重新填写' } : {}),
                error: { message: 'Missing or invalid API key', type: 'authentication_error', code: 'invalid_api_key' },
            });
            return;
        }
        // 设备 key 命中：异步回写「最新连接 IP」（同一 key 换 IP 时旧 IP 被覆盖，
        // 只动 ip/lastAt，不碰 key 与用量记录）。门 key 不记。
        if (authResult.deviceId !== '' && typeof deviceToucher === 'function') {
            const peerIp = String(request.socket?.remoteAddress ?? '').replace(/^::ffff:/, '');
            void deviceToucher(authResult.deviceId, peerIp);
        }
        const path = reqPath;
        // ── 账号中枢数据接口（/dsh/*）：映射到 uiBridge（由装配层注入） ──
        if (path.startsWith('/dsh/') && typeof options.uiBridge === 'object' && options.uiBridge !== null) {
            // ⚠️ **必须带上 query 串**：`reqPath` 是 `.pathname`，只有它的话
            //    `/records?type=claim` 到了 handleUiRequest 里 `split('?')` 拿到的是空串
            //    ⇒ 所有 /dsh/* 的 query 参数全丢（2026-11-21 实测：详情页三张表恒为 0，
            //    因为 `type` 永远缺省成 usage，而今天根本没有 usage 记录）。
            void handleUiRequest(reqUrl.pathname.slice('/dsh'.length) + reqUrl.search, request, response, options.uiBridge)
                .catch((error) => {
                    // ⚠️ 2026-11-22（缺陷 S3）：`readBody` 超限时抛的是
                    // `OpenAiGatewayError(413, 'request_too_large')`，必须把它的
                    // status/code **原样透出**。一律压成 500 INTERNAL 会让前端把
                    // 「请求体过大」当成服务端故障反复重试，正是本缺陷要消除的误导。
                    // 其余错误保持改写前的 500 INTERNAL 形状不变。
                    if (error instanceof OpenAiGatewayError) {
                        const msg = String(error.message ?? error);
                        jsonResponse(response, error.status, {
                            code: error.code,
                            msg,
                            error: { message: msg, type: error.type, code: error.code },
                        });
                        return;
                    }
                    jsonResponse(response, 500, { code: 'INTERNAL', msg: String(error?.message ?? error), error: { message: String(error?.message ?? error) } });
                });
            return;
        }
        /**
         * **推理面闸门**：开关关掉时只拒 `/v1/*`，控制面照常（2026-11-25）。
         *
         * ⚠️ 位置必须在 `/v1/*` 全部分支之前、`/dsh/*` 之后 ——
         * 上面 `/dsh/*` 那段是控制面（面板读数据），下面才是推理面。
         * 曾经的做法是「关网关 = 关进程」，结果用户关掉后连控制页都进不去，
         * 只能手改文件恢复；那条路已经删掉（见 runtime 的 `convergeOnce`）。
         */
        if (path === '/v1' || path.startsWith('/v1/')) {
            const inferenceOn = typeof options.isInferenceEnabled === 'function'
                ? options.isInferenceEnabled() !== false
                : true;
            if (!inferenceOn) {
                jsonResponse(response, 503, {
                    code: 'GATEWAY_DISABLED',
                    msg: '本机网关已关闭：控制页仍然可用，打开「启用本机网关」后就能继续调用模型。',
                    error: {
                        message: 'gateway disabled by the JY First! panel switch',
                        type: 'service_unavailable',
                        code: 'gateway_disabled',
                    },
                });
                return;
            }
        }
        if (path === '/v1/models' && request.method === 'GET') {
            void handleModels(response).catch(error => jsonResponse(response, 502, { error: { message: String(error), type: 'server_error', code: 'model_list_failed' } }));
            return;
        }
        // 本网关特有的只读端点：思考档位对照表（见 handleReasoningEfforts 的理由）。
        // ⚠️ 路径不放在 `/v1/models/…` 之下：客户端会把那些路径当模型 ID 解析。
        if (path === '/v1/reasoning-efforts' && request.method === 'GET') {
            void handleReasoningEfforts(response).catch(error => jsonResponse(response, 502, { error: { message: String(error), type: 'server_error', code: 'model_list_failed' } }));
            return;
        }
        if ((path === '/v1/chat/completions' || path === '/v1/responses') && request.method === 'POST') {
            if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
                jsonResponse(response, 415, { error: { message: 'Content-Type must be application/json', type: 'invalid_request_error', code: 'invalid_content_type' } });
                return;
            }
            void (path === '/v1/responses'
                ? handleResponses(request, response, authResult.deviceId)
                : handleChat(request, response, authResult.deviceId));
            return;
        }
        jsonResponse(response, 404, { error: { message: 'Not found', type: 'invalid_request_error', code: 'not_found' } });
    };
    return {
        async start() {
            if (listening)
                return;
            const current = createServer(requestHandler);
            // ⚠️ **必须显式设置**（Issue IKKUBJ）：不设就落到 Node 默认的 5 秒，而那个
            // 默认值对「人读着回复、隔几分钟再问一句」的用法完全不够 —— 服务端已发 FIN，
            // 客户端再复用这条连接就是 Connection reset（实测响应头会写明
            // `Keep-Alive: timeout=5`，是外部可观测的证据，用例据此断言）。
            current.keepAliveTimeout = 120000;
            // 必须 **>** keepAliveTimeout：它管「连接上收到完整请求头」的时限，
            // 若更短，长连接会在 keep-alive 窗口内被提前掐断，症状与上一条相同。
            current.headersTimeout = 130000;
            // ⚠️⚠️ `server` 槽位必须**在 listen 成功之后**才赋值（对抗审计发现的 P1）。
            //
            // 原实现在 `listen()` **之前**就 `server = current`，于是存在这个竞态：
            // `start()` 挂起等 `listening` 事件期间，若 `close()` 抢先执行，它会把这个
            // **尚未监听的** server 当作当前实例：置 `server = undefined`，然后调
            // `current.close(...)` ⇒ 该回调收到 `Error: Server is not running.`（实测）
            // ⇒ `close()` 正常返回，但 `start()` 等的 `listening` **永远不会触发**
            // （server 从未 listen 成功）⇒ **`start()` 的 Promise 永久挂起**。
            //
            // 实测证据（对抗审计 A9）：`close() = closed` 而 `start() = PENDING > 2000ms`。
            // 后果：收敛队列被那个永挂的 `start()` 卡住 ⇒ 用户再也打不开网关。
            //
            // 修法：① 槽位只在 listen 成功后赋值；② 用 `pendingStart` 让 `close()` 能
            // 找到「正在启动中」的实例并请求它放弃（否则 `close()` 看不见它）。
            server = undefined;
            let cancelled = false;
            pendingStart = {
                cancel: () => {
                    cancelled = true;
                    // 从未 listen 成功 ⇒ close 回调会回 `Server is not running.`，刻意忽略。
                    current.close(() => { });
                    resolvePending?.();
                },
            };
            let resolvePending;
            await new Promise((resolve, reject) => {
                resolvePending = resolve;
                const onError = (error) => {
                    current.off('listening', onListening);
                    reject(error);
                };
                const onListening = () => {
                    current.off('error', onError);
                    if (cancelled) {
                        // 启动途中被关闭：把刚拿到的监听立刻关掉，避免泄漏一个无人持有的
                        // socket，然后按「已取消」结束（不是错误 —— 是调用方主动关的）。
                        current.close(() => { });
                        resolve();
                        return;
                    }
                    const address = current.address();
                    boundPort = typeof address === 'object' && address !== null ? address.port : config.port;
                    // 只在真正监听成功后占槽位（见上面的竞态说明）。
                    server = current;
                    listening = true;
                    resolve();
                };
                current.once('error', onError);
                current.once('listening', onListening);
                current.listen(config.port, config.host);
            }).catch((error) => {
                logger.error(`[openai-gateway] 启动失败 ${config.host}:${config.port}：${error instanceof Error ? error.message : String(error)}`);
                throw error;
            }).finally(() => {
                pendingStart = undefined;
            });
            logger.info(`[openai-gateway] 已监听 ${gatewayHttpUrl(config.host, boundPort, '/v1')}`);
            // ⚠️ 绑非回环地址时必须留痕（IKL7UN 的 UI/日志文案守则：暴露面变了要明说）。
            // 这是服务端侧的唯一提示点 —— 设置页有同款警告（gatewayFootnote 的非回环分支）。
            if (!isLoopbackHost(config.host)) {
                logger.warn(`[openai-gateway] 网关绑定在 ${config.host}（非回环）：同一网络的其它设备都能连到该端口，`
                    + '隔离只靠 API Key——不要把它配置进任何浏览器端工具或扩展。');
            }
        },
        /**
         * 关闭监听并**确保一定在有限时间内返回**。
         *
         * ## 为什么不能直接 `await new Promise(r => server.close(r))`（Issue #11）
         *
         * `server.close()` 的回调只在**所有** socket 关闭后触发。`abort()` 只停业务
         * 逻辑、不断连；在途 SSE 的 socket 会停在 keep-alive 状态等
         * `keepAliveTimeout`（本网关 120s）。实测换绑时 `close()` 挂 **121 秒**，
         * 期间 `running` 已置 `undefined`、网关不监听、**零日志** ⇒ 用户看到「网关
         * 静默消失」，下游全 connection refused（看起来像 API-key 错误）。
         *
         * ## 三段式：abort → 宽限 → 强制断开
         *
         * 1. `abort()`：通知业务逻辑停止，让它在宽限窗口内把已产生的帧刷出去
         *    （直接断连会让客户端拿到连接重置，而不是一个干净的流结束）；
         * 2. 等 {@link CLOSE_GRACE_MS}：给正常收尾留时间，**绝大多数情况在这里就完事**；
         * 3. 仍在等 ⇒ `closeAllConnections()` 强制断开。
         *
         * ⚠️ 这里**刻意不用** `closeIdleConnections()`：实测它对「正在承载在途响应」
         * 的 socket 无效（那些 socket 不算 idle），只有 `closeAllConnections()` 能解除
         * —— 两种方法在 Issue #11 的复现里分别是「永不返回」与「1ms 返回」。
         *
         * ⚠️ `closeAllConnections` 需要 Node ≥ 18.2；本包 `engines` 是
         * `^22.19.0 || >=24.0.0`，且仍做特性检测以兼容被裁剪的运行环境。
         */
        /**
         * 关闭实例；`drainActiveMs > 0` 时先给在途请求排水的窗口（见接口注释）。
         *
         * ## 语义分层（Gitee issue IKQODR 缺陷 2）
         *
         * | 调用方 | `drainActiveMs` | 行为 |
         * |---|---|---|
         * | 用户主动关网关 | `0`（缺省） | **立刻 abort** 在途请求（预期行为） |
         * | 换绑 / 插件卸载 | `CLOSE_DRAIN_ACTIVE_MS` | 先停接入、等在途跑完，超时才 abort |
         *
         * ⚠️ 排水顺序很重要：**先 `close()` 停接入、再等 active 排空、最后才 abort**。
         * 反过来（先 abort）就退化成原行为 —— 那正是本 issue 报的「在途被砍」。
         */
        async close(options) {
            const drainActiveMs = options?.drainActiveMs ?? 0;
            // ⚠️ 先请求「正在启动中」的实例放弃（见 pendingStart 的理由）：否则那个
            // `start()` 会永远等一个不会到来的 `listening` 事件。
            if (pendingStart !== undefined) {
                pendingStart.cancel();
                pendingStart = undefined;
            }
            if (server === undefined) {
                // 从未成功 listen 过（连句柄都没有）⇒ 没有 socket 可断，只需处理在途。
                if (active.size === 0)
                    return;
                await closeActiveOnly(drainActiveMs);
                return;
            }
            // ⚠️⚠️ `current` 可能来自**已 detachListen** 的实例（`listening === false`）：
            // 此时它已不 accept 新连接，但 `server` 句柄**仍在**（那是下面
            // `closeAllConnections()` 唯一的抓手）。detach 后调用 `current.close()` 会
            // 回 `Server is not running.`，被下面的 `settled` 吞成 'err'，不影响流程。
            const current = server;
            const wasListening = listening;
            server = undefined;
            listening = false;
            retired = current;
            // 三态结果：'closed' 正常收尾；'forced' 宽限超时后强制断开；
            // 'failed' close() 本身抛错（例如 server 从未成功 listen）。
            let outcome = 'closed';
            const closed = new Promise((resolve, reject) => {
                // ⚠️ `close()` 在「server 未在监听」时会回一个 Error 给回调（而不是抛）。
                // 按契约 `close()` 不向调用方抛错 —— 调用方是 runtime 的收敛链，抛出去会
                // 让「关闭」这一步失败，进而把后续的重建也跳过（见 runtime 的注释）。
                //
                // ⚠️ 已 detach 的实例（`wasListening === false`）调 `close()` 会立刻回
                // `Server is not running.` —— 直接 resolve 而不是 reject：那是**预期状态**
                // （端口早就交出去了），不是错误。
                if (!wasListening) {
                    resolve();
                    return;
                }
                current.close((error) => (error === undefined ? resolve() : reject(error)));
            });
            // 先挂上 catch，避免宽限竞速期间产生 unhandledRejection。
            const settled = closed.then(() => 'ok', () => 'err');
            // ⚠️⚠️ **宽限期内必须周期性调 `closeIdleConnections()`**（2026-10-26 审计）。
            //
            // 上一版只是「干等 250ms」——实测那个窗口**结构性 100% 失效**：
            // `CLOSE_GRACE_MS = 0` 与 `= 250` 的客户端输出**逐字节相同**（4979527B），
            // 即每一次带在途连接的 close 都必然走到强制断开，注释里「绝大多数情况在
            // 这里就完事」「避免连接重置」两句都不成立。
            //
            // 根因：`server.close()` 返回前会**自己**调一次 `closeIdleConnections()`，
            // 但那一刻响应还在写（`response.end()` 发生在 `close()` 之后几毫秒）⇒
            // socket 不是 idle ⇒ 那一次调用无效。之后代码**再也不调**，只能干等超时。
            //
            // ⇒ 修法：宽限期内每 {@link CLOSE_IDLE_POLL_MS} 轮询一次。流一旦收尾、
            //   socket 变 idle，下一次轮询就把它回收 ⇒ `close()` 回调随即触发，
            //   根本走不到强制断开。审计已实证：轮询后 close 回调 **1ms** 就触发。
            // ⚠️⚠️ **定时器必须在 `finally` 里清理**（对抗审计 P1-1）：
            // 下面每一步都可能抛（最现实的是 `logger.warn` —— 宿主 logger 由外部注入，
            // 不保证不抛）。上一版把 `clearInterval` 放在 `await Promise.race` **之后**，
            // 一旦中间抛错它就永不执行 ⇒ 20ms 定时器**永久空转**，且泄漏的 interval
            // 钉住已关闭的 Server 引用（该 Server 永不回收）。
            // 实测：让 `logger.warn` 抛错 ⇒ close 抛错后 400ms 内 `closeIdleConnections`
            // 又被调用 13 次、永不停止（`unref` 只保证不钉住进程，不保证不空转）。
            const idleSweeper = startIdleSweeper(current);
            try {
                // ⚠️ 排水窗口：`drainActiveMs > 0` 时**先等 active 排空**，再走宽限。
                // 顺序不能反 —— 先 abort 就退化成原行为（issue 报的「在途被砍」）。
                if (drainActiveMs > 0 && active.size > 0) {
                    const drained = await awaitActiveDrained(drainActiveMs);
                    if (!drained) {
                        logger.warn(`[openai-gateway] 在途请求未在 ${drainActiveMs}ms 内跑完，将中断剩余 ${active.size} 个`);
                    }
                }
                // 排水结束后（或 drainActiveMs === 0 的立即路径）才 abort 剩余的。
                for (const controller of active)
                    controller.abort();
                // ⚠️⚠️ **已 detach 的实例不能靠 `settled` 判「是否还需要强制断开」**
                // （对抗审计 P0 的修法要点）：detach 后 `current.close()` 立刻回
                // `Server is not running.` ⇒ `settled` 立即 resolve ⇒ `raced` 永远是 'ok'
                // ⇒ **永不进入强制断开分支** ⇒ 上游卡住时 socket 永久泄漏。
                //
                // 判据改为「**还有没有在途请求**」：有就等宽限，宽限后仍未清空就强制断开。
                // 这才是 `close()` 该有的语义 —— 它承诺的是「在有限时间内关闭」，
                // 而不是「调了 server.close() 就算完」。
                const raced = await Promise.race([
                    settled,
                    new Promise((resolve) => setTimeout(() => resolve('timeout'), CLOSE_GRACE_MS).unref?.()),
                ]);
                // detach 路径的补充判据（见上）：`settled` 已 resolve 但仍有在途 ⇒ 也要强制断开。
                const needsForce = raced === 'timeout'
                    || (!wasListening && active.size > 0);
                if (needsForce) {
                    outcome = 'forced';
                    // ⚠️ 强制断开后**仍要等 close 的回调**：否则下一次 `listen()` 可能与尚未
                    // 释放的端口撞车（EADDRINUSE），把一个可恢复的换绑变成永久失效。
                    // 强制断开本身是同步生效的，这里只是等内核确认，耗时可忽略。
                    if (typeof current.closeAllConnections === 'function')
                        current.closeAllConnections();
                    else if (typeof current.closeIdleConnections === 'function')
                        current.closeIdleConnections();
                    // ⚠️⚠️ 这个等待**必须有上限**（审计发现，P1）：`close()` 的对外承诺是
                    // 「一定在有限时间内返回」，而上一版这里是裸 `await settled` —— 一旦底层
                    // 回调不触发（被 patch 的 server、异常 socket 状态、或 fallback 分支下
                    // `closeIdleConnections` 对在途 socket 无效），`close()` 就**永不返回**。
                    // 而 `close()` 的调用方是收敛队列：队列会因此永久卡死 ⇒ **用户再也打不开
                    // 网关，且无任何自愈路径**（`disposeGatewayRuntime` 只挂在插件卸载上，
                    // 生产路径里没人调）。那比原 bug 更糟 —— 原 bug 至少 120s 后会自愈。
                    // 宁可留下一个已强制断开的僵尸 server 槽位（下面已置 undefined，
                    // 下次 listen 会新建），也不能让调用方永久悬挂。
                    const drain = await Promise.race([
                        settled,
                        new Promise((resolve) => setTimeout(() => resolve('drain-timeout'), CLOSE_DRAIN_MS).unref?.()),
                    ]);
                    if (drain === 'drain-timeout') {
                        // 留痕：这说明内核/底层没有在强制断开后确认关闭，属于需要排查的异常。
                        logger.warn(`[openai-gateway] 强制断开后底层仍未在 ${CLOSE_DRAIN_MS}ms 内确认关闭，已放弃等待（下次启动会新建监听）`);
                    }
                }
                else if (raced === 'err') {
                    outcome = 'failed';
                }
                if (outcome === 'forced') {
                    // 这条日志是**诊断的出口**：不记的话，用户在 Issue #11 里看到的就是
                    // 「网关没了但什么都没说」。warn 而非 info —— 说明有请求被强制中断。
                    logger.warn(`[openai-gateway] 关闭时仍有在途连接未在 ${CLOSE_GRACE_MS}ms 内收尾，已强制断开`);
                }
                else if (outcome === 'failed') {
                    // ⚠️ 实测可达：对**从未成功 listen** 的 server 调 close()，回调会收到
                    // `Error: Server is not running.`。这不影响后续重建（实例已从 server 槽位
                    // 摘除），但必须留痕 —— 静默吞掉会让「为什么上一轮没起来」无从排查。
                    logger.warn('[openai-gateway] 关闭时底层 server 报错（通常意味着它从未成功监听），已忽略');
                }
            }
            finally {
                if (idleSweeper !== undefined)
                    clearInterval(idleSweeper);
            }
            logger.info('[openai-gateway] 已关闭');
        },
        /**
         * 只交出监听端口，**不 abort 在途请求**（见接口注释的完整理由）。
         *
         * ⚠️ 必须**同步**完成：换绑路径要求「交端口」与「新实例 listen」之间尽可能近，
         * 中间再让出事件循环会把空窗期放大。
         */
        detachListen() {
            if (pendingStart !== undefined) {
                pendingStart.cancel();
                pendingStart = undefined;
            }
            const current = server;
            if (current === undefined)
                return;
            // ⚠️⚠️ **句柄必须保留**（对抗审计 P0）：`server` 是 `close()` 唯一能调
            // `closeAllConnections()` 强制断开的抓手。上一版这里置了 `server = undefined`，
            // 于是已 detach 的实例在 `close()` 里走 `closeActiveOnly()` —— **只 abort
            // 不断连**，而上游卡住时 abort 永远读不到 ⇒ socket 永久泄漏、客户端永久静默。
            // 只把 `listening` 置 false（表示「不再 accept」）。
            listening = false;
            // 只清空闲连接：它们不承载在途响应，却会让 close 回调等满 keepAliveTimeout。
            if (typeof current.closeIdleConnections === 'function')
                current.closeIdleConnections();
            // 停止 accept 并释放端口；回调里的错误按契约忽略（未监听时会有
            // `Server is not running.`，不影响任何状态）。
            try {
                current.close(() => { });
            }
            catch { /* 已关闭，忽略 */ }
            logger.info('[openai-gateway] 已交出监听端口（在途请求继续跑）');
        },
        address() {
            return { host: config.host, port: boundPort };
        },
        apiKey,
    };
}
//# sourceMappingURL=server.js.map