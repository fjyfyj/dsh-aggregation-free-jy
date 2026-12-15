/**
 * WorkBuddy 国际版（www.workbuddy.ai）的「每日活跃」链路。
 *
 * ## 为什么单独一个文件
 *
 * 国内版（CodeBuddy，copilot.tencent.com）的每日奖励就是一次签到：`claim`
 * 成功即到账。国际版不一样 —— 它的每日奖励**挂在活动上**，活动没开时
 * `/daily-checkin` 回 `41000`（活动未开始或已结束），此时真正驱动到账的是
 * **活跃**：上游按「当日是否活跃」异步发放。
 *
 * 活跃这件事由三个互补的端点构成（实测依据见
 * `docs/agent-notes/providers-workbuddy-intl-checkin.md`，移植自社区实现 L0NE-6/WorkBuddy-Daily
 * 的 `workbuddy_intl_daily.py`）：
 *
 * | 动作 | 端点 | 作用 |
 * | --- | --- | --- |
 * | 上报 | `POST /v2/report`（`chat_request_send` 事件） | 点亮成长中心「连登」 |
 * | 回读 | `GET /activity/growth/streak` | 读连登天数（只读，兼作上报是否生效的判据） |
 * | **保活对话** | `POST /v2/chat/completions`（事件嵌在 `extra_vars.growthEvent`） | **当日活跃的实质触发点** |
 * | 网页会话 | `POST /console/as/conversations/` | 老路径，保活对话未计入时兜底 |
 *
 * ⚠️ 2026-12-10 更正：原表第 4 行写的是「网页会话：上游当日活跃计数**只认这一发**」，
 * 而第 5 行说「`/v2/chat/completions` 刻意不移植」。两处都错了，实测见
 * `WORKBUDDY_INTL_CHAT_PATH` 的注释（现有两发都回 `code:0`，而
 * `checkin-activity-status` 仍然 `active:false`）。
 *
 * ## 契约（与 `ProviderCredits.afterClaimNote` 对齐）
 *
 * - **永不抛**：任何失败都折算成 `undefined` 或一句说明，绝不能把签到结果
 *   带成失败（本仓库有两轮「签到成功却因记账失败被报成失败」的事故史）。
 * - 返回 `undefined` 表示「没做事」（本就不该报出来，报出来是噪声）。
 * - 缺 `user_id` 时**什么都不发**：`/v2/report` 的 `userId` 是必填，缺了会被
 *   服务端**静默丢弃**（回 200，但什么也没发生）—— 那就成了一次假成功。
 */
import { randomUUID } from 'node:crypto';
import { BUDDY_DEPLOYMENT_TYPE, HTTP_HEADER_DOMAIN, HTTP_HEADER_PRODUCT } from './buddy.js';
/** 活跃上报端点（`chat_request_send` 事件，body 是**数组**）。 */
export const WORKBUDDY_INTL_REPORT_PATH = '/v2/report';
/** 连登天数回读端点（只读）。 */
export const WORKBUDDY_INTL_STREAK_PATH = '/activity/growth/streak';
/**
 * 保活对话端点（`growthEvent` **嵌在请求体里**随真实对话发出）。
 *
 * ⚠️ 2026-12-10 更正：本文件原先写着「第四发刻意不移植」，理由是「它只是维持
 * 账号有调用，既不进当日活跃计数、也要烧模型额度」。**那个判断是错的**
 * —— 社区逆向（L0NE-6/WorkBuddy-Daily）指出国际版客户端把 `chat_request_send`
 * 事件嵌在 `/v2/chat/completions` 的 `extra_vars.growthEvent` 里，而不是单独调
 * `/v2/report` 上报。实测证据（2026-12-10，本机 fjy54188 账号）：
 *
 * | 动作 | 结果 |
 * | --- | --- |
 * | `POST /v2/report`（现有实现） | `code:0` 接受 |
 * | `POST /console/as/conversations/`（现有实现） | `code:0`，会话真建成 |
 * | 两发之后 `checkin-activity-status` | `active:false`、`streak_days:0`、`total_credits:0` |
 *
 * ⇒ 单独上报 + 建会话**都没有点亮活跃**，而 `daily_credit` 明明是 100。
 * 所以保活对话不是「可选维护」，它才是活跃判定的实质触发点。
 */
export const WORKBUDDY_INTL_CHAT_PATH = '/v2/chat/completions';
/**
 * 保活对话的客户端身份（**不是** `BUDDY_USER_AGENT`）。
 *
 * `CodeBuddyIDE/4.12.2` 是 IDE 指纹，国际版客户端报的是 `WorkBuddy/<版本>`。
 * ⚠️ 实测（2026-12-10）**无法证实**上游真的按 UA 拒绝：三种 UA（Chrome /
 * `CodeBuddyIDE/4.12.2` / `WorkBuddy/5.9.4`）全部先撞 `14018 Credits exhausted`，
 * 也就是说额度检查排在 UA 校验**之前**，UA 门被遮住了。这里照客户端取值写，
 * 但不要在任何注释里把它写成「已证实的硬门槛」。
 */
const KEEPALIVE_USER_AGENT = 'WorkBuddy/5.9.4';
/** 保活对话发的唯一一句话（长度即 `message_length`，故必须是常量）。 */
const KEEPALIVE_PROMPT = 'hi';
/**
 * 保活对话的 system 首条（**必需**，不是可选装饰）。
 *
 * 实测见 `keepAliveBodyOf` 里的对照表：缺了它上游回 400 + 11128
 * `first message is not system prompt`。值与 `buddy-adapter.js` 的
 * `LEADING_SYSTEM_PLACEHOLDER` 相同，但**刻意各写各的**（那里是主链路首条兜底）——
 * 腾讯侧按前缀缓存，两处共享一个常量会让改一处波及所有会话的前缀。
 */
const KEEPALIVE_SYSTEM = 'You are a helpful assistant.';
/**
 * 上游「额度耗尽」错误码。
 *
 * 它**不是**失败：账号没额度时保活对话必然拿不到，此时活跃只能等次日额度到账
 * 再补。把它当失败会让签到被报成失败（本仓两轮事故史），故单列一类。
 */
const CODE_CREDITS_EXHAUSTED = 14018;
/** 网页会话与上报共用的免费模型链（逐个尝试，全部失败才算失败）。 */
export const WORKBUDDY_INTL_MODELS = [
    /**
     * ⚠️⚠️ **`hy4flash-free` 必须排第一**（2026-12-11 实测，旧号 fjy54188）。
     *
     * 旧号当时 Free Plan 剩 100 但两个 Bonus Pack 都 `status:3`（用光），
     * 于是下面这些**全部** 429 `/ 14018 Credits exhausted`：
     *
     * | 模型 | 结果 |
     * | --- | --- |
     * | `hy4-preview` | 429 / 14018 |
     * | `hy4-preview-f` | 429 / 14018 |
     * | `deepseek-v4.1-flash` | 429 / 14018 |
     *
     * 而 `hy4flash-free` → **200 + 真 SSE 流**（响应里的 `model` 是
     * `hy4-flash-free`，与请求 id 差一个横线，属上游自己的写法）。
     * ⇒ 它是**唯一绕开 `14018` 的免费档**，前几位放付费档等于每个号先白撞 3 次。
     * ⚠️ 用户给的写法是 `hy4flash-free`（无横线），以**请求体实测可用**为准。
     */
    'hy4flash-free',
    'deepseek-v4.1-flash',
    'hy4-preview',
    'hy4-preview-f',
    /**
     * ⚠️ `hy3` 用户 2026-12-11 反馈「好像都已经下架了，改成混元 4 免费版了」，
     * 故**从第 2 位挪到末位**。
     *
     * 不直接删的理由：本仓**没有**该账号的权威模型列表可核对
     * （`/v2/models`、`/v2/model/list` 都回 404），而 2026-12-10 实测
     * `POST /console/as/conversations/` 用 `hy3` 仍回 `code:0` 并真建出了会话
     * （`id 2130999655233785856`）—— 「建会话成功」不等于「在售」，但也不等于
     * 「已下架」。挪到末位 = 只在前面几个都失败时才轮到它，代价最小。
     * 等拿到真实模型列表再决定删不删。
     */
    'hy3',
];
/**
 * **单次**请求超时（毫秒）。
 *
 * 现在「活跃」那条链最多 **3 发**（上报 → 回读 → 保活对话），且它们是**串联**的。
 * 单靠这个常量封不住最坏情况，真正封顶的是 `KEEP_TOTAL_BUDGET_MS`（见下），
 * 这里只管一发别挂太久。
 */
const REQUEST_TIMEOUT_MS = 20_000;
/**
 * 一次 `keepWorkBuddyIntlActivity` 的**总**预算（P1-3）。
 *
 * 串联的请求（上报 → 回读 → 保活对话）= **最多 3 发**，
 * 按 `REQUEST_TIMEOUT_MS` 各给 20s 最坏 60 秒/账号，而 `jet-hub-rpc` 的
 * `afterClaimNote` **没有任何 deadline**（`roundDeadlineAt` 只给 `afterClaim`），
 * 且账号是 `for` 串行 ⇒ N 账号线性叠加 ⇒ 撞宿主 RPC 超时。
 *
 * 这里给总预算 45s：足够正常情况（上报 + 回读各 0.2~2s，保活对话 0.3~5s），
 * 又不会让「上游挂住」把整条签到拖到用户以为卡死。⚠️ 每发都用 `remaining()` 夹过，
 * 故**新加任何一发都不会突破 45s** —— 这是本预算存在的意义。
 */
const KEEP_TOTAL_BUDGET_MS = 45_000;
/**
 * 保活对话是否启用（**唯一总开关**，默认开）。
 *
 * 默认开：它是目前唯一还可能拿到「当日活跃」的一发。
 * ⚠️ 但 2026-12-14 实测它**并不产生活跃**（见 `keepWorkBuddyIntlActivity` 里的实测表），
 *    所以现在开着只是为了「万一上游恢复」时立刻能生效，不再是「实质触发点」。
 * 关掉用 `DSH_WORKBUDDY_INTL_KEEPALIVE=0`（`0` / `false` / `no` 都认）。
 *
 * ⚠️ 代价如实登记：每次签到会**真的向上游发一次对话**，消耗该账号一次模型调用
 * 额度（`hi` 这种长度下极小，但不是零）。额度耗尽的账号上它会稳定回 `14018`，
 * 此时按「未计入」出话，不判失败。
 */
function keepAliveEnabled() {
    const raw = (process.env.DSH_WORKBUDDY_INTL_KEEPALIVE ?? '').trim().toLowerCase();
    return raw !== '0' && raw !== 'false' && raw !== 'no';
}
/** `deepseek-v4.1-flash` → `DeepSeek V4.1 Flash`（`model_name` 只用于展示，取不到就回原 id）。 */
export function readableModelNameOf(modelId) {
    const known = {
        // 上游响应里这个模型自称 `hy4-flash-free`（有横线），请求体用无横线写法；
        // 展示名跟着上游走，不自己编。
        'hy4flash-free': 'hy4-flash-free',
        'deepseek-v4.1-flash': 'DeepSeek V4.1 Flash',
        hy3: 'Hunyuan 3',
        'hy4-preview': 'Hunyuan 4 Preview',
        'hy4-preview-f': 'Hunyuan 4 Preview Fast',
    };
    const hit = known[modelId];
    if (hit !== undefined)
        return hit;
    return modelId;
}
/**
 * 一条保活对话的请求体。
 *
 * ⚠️⚠️ `extra_vars.growthEvent` **必须是字符串**（对象要先 `JSON.stringify` 一次）。
 * 上游按字符串反解析，塞对象进去等于把事件丢掉，而 HTTP 仍然 200 —— 又是一次
 * 「成功但没发生」的静默失败。
 * ⚠️ `conversation_id` 必须与请求头 `X-Conversation-ID` **逐字一致**：它是
 * 「事件 ↔ 对话」的唯一关联依据。
 * ⚠️ `model_id` 必须与顶层 `model` 一致，`message_length` 必须是 `content` 的**真实**
 * 长度（字符数，"hi" = 2）。
 */
export function keepAliveBodyOf(model, conversationId, content = KEEPALIVE_PROMPT) {
    const growthEvent = JSON.stringify({
        event: 'chat_request_send',
        conversation_id: conversationId,
        message_length: content.length,
        model_id: model,
        model_name: readableModelNameOf(model),
        mode: 'craft',
        command: null,
    });
    return {
        model,
        // 必须流式：客户端从不发非流式请求，非流式是最明显的特征差异。
        stream: true,
        messages: [
            /**
             * ⚠️⚠️ **wire 首条必须是 system**（2026-12-10 实测，两次真请求）：
             *
             * | 报文 | 结果 |
             * | --- | --- |
             * | `messages: [user]` | 400 `11128 first message is not system prompt` |
             * | `messages: [system, user]` | **200 + 真 SSE 流** |
             *
             * 同一账号、同一端点、同一天，唯一变量就是这一条 ⇒ 不是推测。
             * ⚠️ 这条与 `buddy-adapter.js` 的 `LEADING_SYSTEM_PLACEHOLDER` **同值**，
             * 但**两边各写各的**（那里是主链路首条兜底，这里是保活请求）—— 改一处
             * 不要顺手改另一处，理由与 `PROBE_SYSTEM` 同：语义独立，共享常量会让
             * 「只改保活措辞」变成改动所有会话的前缀；而腾讯侧按前缀缓存，前缀一变
             * 所有会话的缓存全部失效。
             */
            { role: 'system', content: KEEPALIVE_SYSTEM },
            { role: 'user', content },
        ],
        extra_vars: { initiator: 'user', growthEvent },
    };
}
/**
 * 发一次保活对话：把 `chat_request_send` 事件**嵌在真实对话请求里**发出。
 *
 * ⚠️ **完整读到结束标记**（`finish_reason` 非空或 `data: [DONE]`）才返回 ——
 * 中途掐断会在上游留下一个永远「进行中」的半截会话（用户 2026-12-11 在网页端实拍），
 * 而且「频繁断开」本身就是风控信号。详见函数体内那段注释。
 *
 * ## 为什么只试一个模型
 *
 * 实测（2026-12-10）`deepseek-v4.1-flash` / `hy3` / `hy4-preview` / `glm-5.2` /
 * `kimi-k2.7` 五个模型返回**完全相同**的 `14018`。失败原因是账号级额度，
 * 换模型重试只是把同一件事多做 4 遍（每遍都真的计入调用），没有任何收益。
 * ⇒ 单发，失败就出话。
 *
 * ## 返回
 *
 * `{ ok, credited, note }`：
 * - `ok` 请求被上游接受（HTTP 2xx）；
 * - `credited` = **这次对话本身有没有真的跑起来**（读到了模型输出）。
 *   ⚠️ 它**不再**表示「计入活跃」：2026-12-14 实测证明上游不把这一发算活跃
 *   （见 `keepWorkBuddyIntlActivity` 里的实测表）。额度耗尽时为 `false` ——
 *   请求没跑起来，但**不能**因此把签到判失败。
 */
export async function sendWorkBuddyIntlKeepAliveChat(credential, product, fetcher = fetch, timeoutMs = REQUEST_TIMEOUT_MS) {
    const uid = usableUidOf(credential);
    if (uid === undefined)
        return { ok: false, credited: false, note: '缺少账号 uid，跳过保活对话' };
    if (typeof credential.access_token !== 'string' || credential.access_token.length === 0)
        return { ok: false, credited: false, note: '缺少账号 access_token，跳过保活对话' };
    const model = WORKBUDDY_INTL_MODELS[0];
    // ⚠️ 无横线 32 位：三枚 Conv 头用同一个值，与 `buddy-adapter.js` 同形。
    const conversationId = randomUUID().replace(/-/g, '');
    const headers = {
        Authorization: `Bearer ${credential.access_token}`,
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
        'User-Agent': KEEPALIVE_USER_AGENT,
        'X-IDE-Name': 'WorkBuddy',
        'X-Agent-Purpose': 'conversation',
        'X-Agent-Intent': 'craft',
        'X-Requested-With': 'XMLHttpRequest',
        /**
         * ⚠️⚠️ **三枚 Conv 头缺一不可**（2026-12-10 实测）：
         * 只带 `X-Conversation-ID` 时回 400 + 11128「渠道校验」，补上
         * `X-Conversation-Request-ID` / `X-Conversation-Message-ID` 后错误**前移**到
         * `first message is not system prompt` —— 说明渠道校验那一关正是卡在这两枚上。
         * 与 `buddy-adapter.js` 的做法一致：三枚都取**逐请求新值、无横线 uuid**。
         * ⚠️ 语义上 `X-Conversation-ID` 官方是**会话稳定**的，这里逐请求新值是刻意
         * 对齐主链路（见该文件「三头是逐请求一次性 id」那段）：上游实测不做跨轮状态机。
         */
        'X-Conversation-ID': conversationId,
        'X-Conversation-Request-ID': conversationId,
        'X-Conversation-Message-ID': conversationId,
        [HTTP_HEADER_DOMAIN]: product.apiDomain ?? credential.domain ?? '',
        [HTTP_HEADER_PRODUCT]: BUDDY_DEPLOYMENT_TYPE,
        'X-User-Id': uid,
    };
    const url = `${product.endpoint}${WORKBUDDY_INTL_CHAT_PATH}`;
    const budget = Math.min(REQUEST_TIMEOUT_MS, Math.max(1, timeoutMs));
    let response;
    try {
        response = await fetcher(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(keepAliveBodyOf(model, conversationId)),
            signal: AbortSignal.timeout(budget),
        });
    }
    catch (error) {
        return { ok: false, credited: false, note: `保活对话失败：${error instanceof Error ? error.message : String(error)}` };
    }
    const contentType = response.headers?.get?.('content-type') ?? '';
    // 非 SSE ⇒ 上游没开始生成，读文本才能拿到错误码。
    if (!contentType.includes('text/event-stream')) {
        let text = '';
        try {
            text = await response.text();
        }
        catch {
            // 读体失败只影响错误码提取，下面按 HTTP 状态出话。
        }
        const code = errorCodeOf(text);
        if (code === CODE_CREDITS_EXHAUSTED)
            return { ok: false, credited: false, note: `保活对话未计入：账号额度已耗尽（${String(CODE_CREDITS_EXHAUSTED)}）` };
        if (code !== undefined)
            return { ok: false, credited: false, note: `保活对话未计入：上游 code=${String(code)}` };
        return { ok: false, credited: false, note: `保活对话未计入：HTTP ${String(response.status)}` };
    }
    if (typeof response.status === 'number' && response.status >= 400) {
        try {
            await response.body?.cancel?.();
        }
        catch {
            // 已经失败，清理失败不再覆盖原因。
        }
        return { ok: false, credited: false, note: `保活对话未计入：HTTP ${String(response.status)}` };
    }
    /**
     * ⚠️⚠️ **完整读完整个 SSE 流**，读到 `finish_reason` 或 `[DONE]` 才退出。
     *
     * ## 为什么不能「读到第一个 chunk 就 cancel」
     *
     * 第一版就是这么写的，用户 2026-12-11 在网页端实拍到了后果：
     *
     * > 「我登上网页端看那个对话的时候，它那个对话是还正在进行中，但是就是没有
     * > 内容输出，然后一直在那里刷新，一直在显示继续进行任务，但是没有一个完整的。」
     *
     * 也就是**上游那边留了一个永远在「进行中」的半截会话** —— 既是用户在账号里
     * 可见的垃圾，也是行为指纹上的硬伤：真实客户端发出对话后会等模型说完，
     * 而「读到第一个空 chunk 就掐断」在流量特征上就是机器行为（社区反机器人
     * 方案普遍把 `frequent disconnects` 列为风险信号）。
     *
     * `finish_reason` 是**最后一个 chunk** 才给真实值（`stop` / `length`），
     * 所以「完整读完」是判断对话真的结束了的唯一可靠方式。
     *
     * ## 兜底
     *
     * 保留 `budget` 超时（外面那层 `AbortSignal.timeout` 管连接，这里管读取）。
     * 超时**不算失败**：对话已经发出、可能已经计入活跃，只是没等到收尾 ——
     * 把它报成失败会让签到平白变红（本仓两轮事故史）。故超时仍回 `ok:true`，
     * 但在 `note` 里如实说明「没等到结束标记」。
     */
    let sawChunk = false;
    let finished = false;
    let timeoutDuringRead = false;
    try {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const deadline = Date.now() + budget;
        let buffer = '';
        while (true) {
            if (Date.now() >= deadline) {
                timeoutDuringRead = true;
                break;
            }
            const { done, value } = await reader.read();
            if (done)
                break;
            const text = decoder.decode(value, { stream: true });
            if (text.trim().length > 0)
                sawChunk = true;
            buffer += text;
            // SSE 按行切；只判两件事：结束标记、以及 finish_reason 非空。
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
                const payload = line.startsWith('data:') ? line.slice(5).trim() : '';
                if (payload === '[DONE]') {
                    finished = true;
                    break;
                }
                if (!isFinishReasonSet(payload))
                    continue;
                finished = true;
                break;
            }
            if (finished)
                break;
        }
        // ⚠️ 只有**没读完**时才 cancel：读完了就让上游自己关连接，别多此一举。
        if (!finished) {
            try {
                await reader.cancel();
            }
            catch {
                // 取消失败不影响已经拿到的结论。
            }
        }
    }
    catch (error) {
        if (!sawChunk)
            return { ok: false, credited: false, note: `保活对话中断：${error instanceof Error ? error.message : String(error)}` };
        // 已经有 chunk ⇒ 对话成立，读取中断不该把签到判红。
        return { ok: true, credited: true, note: '保活对话已发出（读取流时中断，未等到结束标记）· 上游不计活跃' };
    }
    if (!sawChunk)
        return { ok: false, credited: false, note: '保活对话未计入：流式响应没有内容' };
    if (!finished) {
        return {
            ok: true,
            credited: true,
            note: timeoutDuringRead
                ? '保活对话已发出（读取超时，未等到结束标记）· 上游不计活跃'
                : '保活对话已发出（流已结束但没见到结束标记）· 上游不计活跃',
        };
    }
    return { ok: true, credited: true, note: '保活对话已发出并读完 · 上游不计活跃' };
}
/**
 * 这个 SSE `data:` 载荷里的 `finish_reason` 是否已经给出真实值。
 *
 * ⚠️ 三个都要认，只判 `!== null` 会漏：上游实测的形态是
 * `"finish_reason":""`（**空串**，流中每个 chunk 都有这个字段）——
 * 空串既不是 `null` 也不是真值，用 `!== null` 判会在**第一个** chunk 就误判结束，
 * 正是「读到第一个 chunk 就断」那个 bug 换个写法复发。
 * 真值只有 `stop` / `length` / `tool_calls` / `content_filter` 等。
 *
 * 非 JSON / 心跳行 / `usage` 帧一律回 `false`。
 */
export function isFinishReasonSet(payload) {
    if (typeof payload !== 'string' || payload.length === 0 || payload === '[DONE]')
        return false;
    let parsed;
    try {
        parsed = JSON.parse(payload);
    }
    catch {
        return false;
    }
    const choices = parsed?.choices;
    if (!Array.isArray(choices) || choices.length === 0)
        return false;
    return choices.some((choice) => {
        const reason = choice?.finish_reason;
        return typeof reason === 'string' && reason.length > 0;
    });
}
/**
 * 从上游错误体里取 `code`（形状是 `{"error":{"data":{"code":14018,...}}}`）。
 *
 * ⚠️ 不能只认一种形状：`/v2/chat/completions` 的错误包在 `error.data` 里，
 * 而普通接口是顶层 `code`。取不到回 `undefined`，不回 0（0 是「成功」的语义）。
 */
export function errorCodeOf(text) {
    if (typeof text !== 'string' || text.length === 0)
        return undefined;
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch {
        return undefined;
    }
    if (typeof parsed !== 'object' || parsed === null)
        return undefined;
    const nested = parsed.error?.data?.code;
    if (typeof nested === 'number' && Number.isFinite(nested))
        return nested;
    const top = parsed.code;
    return typeof top === 'number' && Number.isFinite(top) ? top : undefined;
}
/**
 * 取可用的账号 uid，非**字符串**或空串时回 `undefined`。
 *
 * ⚠️⚠️ 必须用 `typeof === 'string'` 而不是 `.length === 0`（PR #87 对抗审计
 * P1-4）：`user_id` 是 `0` / `{}` 时 `.length` 是 `undefined`，
 * `undefined === 0` 为 `false` ⇒ **守卫不守**，于是发出 `userId: 0` / `userId: {}`
 * 且回 `ok:true`（本仓 `docs/agent-notes/misc.md` 的 `String(undefined)` 同型）。
 */
function usableUidOf(credential) {
    const raw = credential.user_id;
    return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}
/**
 * 构造签到/上报请求头。
 *
 * 与 `credits.ts` 的 `checkinHeaders` 同族（同一套产品身份头），但少一个
 * `X-Product-Code`：`/v2/report` 与网页会话端点**都不校验**它，多带一个只在
 * 国际版客户端里不存在的头反而是特征。`X-Domain` 必须与 `product.endpoint`
 * 一致 —— 用凭据里的旧 domain 会在跨区迁移过的账号上自相矛盾。
 */
function headersOf(credential, product) {
    const headers = {
        Authorization: `Bearer ${credential.access_token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        [HTTP_HEADER_DOMAIN]: product.apiDomain ?? credential.domain ?? '',
        [HTTP_HEADER_PRODUCT]: BUDDY_DEPLOYMENT_TYPE,
        'User-Agent': product.userAgent,
    };
    const uid = usableUidOf(credential);
    if (uid !== undefined)
        headers['X-User-Id'] = uid;
    return headers;
}
/**
 * 发一次请求并把响应体解析成对象。
 *
 * ⚠️ **先取文本再 parse**：凭据失效时腾讯网关回的是 **HTML 错误页**，
 * `response.json()` 抛出的 `Unexpected token '<'` 对用户毫无意义（同
 * `credits.ts` 的 `postJson` 记过的那次真实缺陷）。
 */
async function requestJson(url, init, fetcher, timeoutMs = REQUEST_TIMEOUT_MS) {
    try {
        // ⚠️ 夹取**只在这一处**（`Math.min` 必须留在这里，不能只靠调用方）：
        //    调用方传进来的 `timeoutMs` 是「这次还剩多少预算」，可能远大于单发上限；
        //    去掉 `Math.min` 会让首发拿到整个总预算（45s），正是「上游挂住为什么还慢」的成因。
        const response = await fetcher(url, {
            ...init,
            signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, Math.max(1, timeoutMs))),
        });
        const text = await response.text();
        let parsed;
        try {
            parsed = JSON.parse(text);
        }
        catch {
            return { ok: false, message: `HTTP ${response.status} 非 JSON 响应` };
        }
        if (typeof parsed !== 'object' || parsed === null) {
            return { ok: false, message: `HTTP ${response.status} 响应不可解析` };
        }
        return { ok: true, body: parsed };
    }
    catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
}
/**
 * 一条活跃上报事件的载荷（形状取自官方客户端的 `chat_request_send`）。
 *
 * ⚠️ 字段**一个都不能省**：服务端按整份结构做风控比对，缺字段的事件会被丢弃
 * （不报错），于是「上报成功但连登没亮」变成一条查不出来的静默失败。
 * ⚠️ `userId` 必填且必须是**凭据里的 user_id**，不是 token 里的 sub —— 两者
 * 在换了登录方式的账号上并不相等。
 */
export function reportEventOf(uid, nowMs = Date.now()) {
    const conversationId = `wbintl-${randomUUID().replaceAll('-', '')}`;
    return {
        eventCode: 'chat_request_send',
        timestamp: nowMs,
        reportDelay: 0,
        mode: 'craft',
        conversationId,
        requestId: conversationId,
        inputLength: 12,
        requestModelId: 'deepseek-v4.1-flash',
        requestModelName: 'DeepSeek V4.1 Flash',
        isPlan: false,
        isAutoExecuteTerminal: false,
        isAutoModify: false,
        codebaseEnable: false,
        maxToken: 0,
        maxSteps: 0,
        temperature: 0,
        maxRetries: 0,
        mentionContexts: [],
        knowledgeId: [],
        knowledgeName: [],
        codebaseId: '',
        mentionContextCount: 0,
        command: '',
        expertId: '',
        recommendId: '',
        skillId: '',
        skillCount: 0,
        totalCount: 0,
        fileUri: '',
        presentAt: nowMs,
        traceId: '',
        rootRequestId: conversationId,
        parentConversationId: conversationId,
        agentName: 'default',
        agentType: 'conversation',
        userId: uid,
    };
}
/**
 * 发一条活跃上报，并回读连登天数。
 *
 * 返回 `{ ok, note }`：`ok` 只表示**上报被接受**（回读失败不影响 `ok`，但会在
 * `note` 里如实说明）—— 与「签到成功 ≠ 活跃成功」的分开报告口径一致。
 */
export async function reportWorkBuddyIntlActivity(credential, product, fetcher = fetch, timeoutMs = REQUEST_TIMEOUT_MS) {
    const uid = usableUidOf(credential);
    if (uid === undefined)
        return { ok: false, note: '缺少账号 uid，跳过活跃上报' };
    // ⚠️ 没 token 就必然 401：本仓能力表原则是「未登记就不发请求」，而这里还会
    //    拼出 `Authorization: Bearer undefined` 真的打两发（对抗审计 P1-4）。
    if (typeof credential.access_token !== 'string' || credential.access_token.length === 0) {
        return { ok: false, note: '缺少账号 access_token，跳过活跃上报' };
    }
    const reported = await requestJson(`${product.endpoint}${WORKBUDDY_INTL_REPORT_PATH}`, {
        method: 'POST',
        headers: headersOf(credential, product),
        body: JSON.stringify([reportEventOf(uid)]),
    }, fetcher, timeoutMs);
    if (!reported.ok)
        return { ok: false, note: `活跃上报失败：${reported.message}` };
    if (reported.body.code !== 0) {
        return { ok: false, note: `活跃上报未确认（code=${String(reported.body.code)}）` };
    }
    const streak = await requestJson(`${product.endpoint}${WORKBUDDY_INTL_STREAK_PATH}`, {
        method: 'GET',
        headers: headersOf(credential, product),
    }, fetcher, timeoutMs);
    const days = streakDaysOf(streak);
    if (days !== undefined)
        return { ok: true, note: `活跃已上报（连登 ${String(days)} 天）` };
    return { ok: true, note: '活跃已上报（连登天数回读失败）' };
}
/** 从回读响应里取连登天数；取不到回 `undefined`（不回 0 —— 0 是「没连登」的语义）。 */
/** 导出仅为可直测：`NaN` 经 `JSON.parse` 无法表达，只能走纯函数入口。 */
export function streakDaysOf(result) {
    if (!result.ok)
        return undefined;
    const data = result.body.data;
    if (typeof data !== 'object' || data === null)
        return undefined;
    const streak = data.streak;
    if (typeof streak !== 'object' || streak === null)
        return undefined;
    const days = streak.days;
    return typeof days === 'number' && Number.isFinite(days) ? days : undefined;
}
/**
 * 签到收尾钩子：把「今天的活跃」补上（`ProviderCredits.afterClaimNote`）。
 *
 * ## 顺序与短路
 *
 * 1. **先看 `outcome`**（PR #87 对抗审计 P1-1/P1-2）：`failed` 直接回 `undefined`
 *    （签到本身没成，此时发活跃既无意义也污染诊断）；`claimed` / `already-claimed` /
 *    `inactive` 都继续 —— `inactive` 也要继续的理由见下面「2026-11-26 改」那一段：
 *    活动没开的日子里积分只能靠「当日活跃」次日到账。
 * 2. 上报活跃（2 个请求：上报 + 回读）—— 只在非 `inactive` 时发；
 * 3. **保活对话**（默认开，`DSH_WORKBUDDY_INTL_KEEPALIVE=0` 关）——
 *    `chat_request_send` 事件嵌在真实对话里。
 *
 * ⚠️ 曾有的第 4 步「网页会话」**已删除**（用户 2026-12-14 要求，实测它不算活跃、
 *    只会在账号里留一堆卡在 `CREATING` 的 `Hi` 会话）。
 *
 * ## 失败也必须出话（对抗审计 P1-3）
 *
 * 原实现只 `push` 成功的 note，全失败回 `undefined` ⇒ 唯一的用户可见通道
 * （`jet-hub-rpc.ts` 把返回值追加到 `outcome.message`）空转，上游挂了也**零日志
 * 零提示**。现在失败也 push 一句可读原因（**不**把签到判成失败 —— 契约要求
 * 永不抛、永不影响签到结果）。
 */
export async function keepWorkBuddyIntlActivity(credential, product, outcome, fetcher = fetch) {
    /**
     * 闸门：`failed` / 未知结局什么都不发（凭据或网络都没成，发活跃既无意义也污染诊断）；
     * 其余（`claimed` / `already-claimed` / `inactive`）都继续。
     *
     * `inactive` 也要继续的理由：活动没开的日子里，「当日活跃」是唯一还可能到账的口径，
     * 而签到端点在这些天恒回 `10001 签到活动未开启或已过期`。
     *
     * ⚠️ 2026-11-26 那版在这里写的是「`inactive` 只发网页会话、每账号每天一次」。
     *    网页会话已删除（2026-12-14），现在 `inactive` 与其它结局走**同一条**路：
     *    非 `inactive` 才补活跃上报，然后都发保活对话。
     */
    const kind = outcome?.kind;
    if (kind === 'failed' || kind === undefined)
        return undefined;
    const isInactive = kind === 'inactive';
    if (!isInactive && kind !== 'claimed' && kind !== 'already-claimed')
        return undefined;
    // ⚠️ 总预算（P1-3）：下面的请求是串联的，且 `afterClaimNote` 在 RPC 层
    //    **没有 deadline**、账号串行 ⇒ 不封顶会线性叠加到宿主的 RPC 超时。
    //    每发前按剩余预算夹一次，用尽就停并如实出话（不静默）。
    const deadline = Date.now() + KEEP_TOTAL_BUDGET_MS;
    // ⚠️ 这里**不再夹** `REQUEST_TIMEOUT_MS` —— 夹取只在 `requestJson` 内发生一次
    //    （本仓红线：同一判据只留一份实现）。两处都夹会让「删掉任一处」都全绿。
    const remaining = () => Math.max(1, deadline - Date.now());
    const notes = [];
    if (!isInactive) {
        // 已领/已签：照旧补活跃上报（点亮连登），失败也出话但不判失败。
        const reported = await reportWorkBuddyIntlActivity(credential, product, fetcher, remaining());
        notes.push(reported.note);
    }
    /**
     * 保活对话那一发（默认开，`DSH_WORKBUDDY_INTL_KEEPALIVE=0` 关）。
     *
     * `inactive` 结局下也要发：它是目前**唯一**还值得试的一发。
     *
     * ⚠️⚠️ **它到底算不算「当日活跃」—— 2026-12-14 实测结论：不算。**
     *
     * 实测（本机 fjy54188 / fjyfyj 两只号，共 6 次真请求，含官方头部形态）：
     * 请求 200 + 真 SSE 回答，但权威接口
     * `POST /v2/billing/meter/checkin-activity-status` 一直回
     * `active:false`、`daily_credit:0`；`/activity/growth/heatmap` 当天 `score` 也是 0。
     * ⇒ 上游把这一发当**普通模型调用**，不计活跃。
     *
     * 而且它会做客户端校验：短时间连发会直接 400
     * `11128 request illegal`，`displayTips.zh` 明写
     * 「这次调用没通过渠道校验，可能不是官方客户端发出的」。
     *
     * 所以本函数**不再**因此断言「今日活跃已到位」，``note`` 也改成如实描述
     * （见 `sendWorkBuddyIntlKeepAliveChat` 的返回值）。
     */
    if (keepAliveEnabled()) {
        if (deadline - Date.now() <= 0) {
            notes.push('保活对话未执行（总预算已用尽）');
        }
        else {
            const chat = await sendWorkBuddyIntlKeepAliveChat(credential, product, fetcher, remaining());
            notes.push(chat.note);
        }
    }
    return notes.length > 0 ? notes.join(' · ') : undefined;
}
//# sourceMappingURL=workbuddy-intl-activity.js.map