/**
 * 模型真测能力：红图识别 + 可调思考。
 *
 * 不读目录下结论：识图必须答对图中颜色；思考必须实际返回 reasoning。
 * 三态：true=实测确认，false=明确拒绝/答错，null=本次无法确认。
 * 实测结果落盘；手动重测强制重新发请求。每次最多两次真实调用，会消耗额度。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { stateDirOf } from './jet-hub-store.js';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const SCHEMA = 'dsh-aggregation-free-jy/capability-probes/v1';
const SUCCESS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 30 * 60 * 1000;
const MAX_ROWS = 500;
const TIMEOUT_MS = 45_000;

// 8×8 纯红 PNG。图中没有文字，模型只有真正读图才能稳定答对。
const RED_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC',
  'base64',
);
const IMAGE_PROMPT = 'This is a capability test. The attached image is a solid color. '
  + 'Do not guess from this text. Look at the image and answer with its color in one word: red, blue, green, or other.';
const REASONING_PROMPT = 'Briefly work out 17 * 23, then give the answer.';

function keyOf(provider, model) {
  return `${String(provider ?? '').trim()}\u0000${String(model ?? '').trim()}`;
}

/**
 * 三态 + 一个否定细分：
 *   true      实测确认；
 *   false     实测证伪（识图：能完成请求但答错颜色）；
 *   'rejected' 上游明确拒绝该档位/该输入（确定的否定，但范围只到「这一档/这一项」）；
 *   null      本次无法确认（网络、额度、超时、模型下线、空回答…）。
 * ⚠️ 只有 reasoning 用到 'rejected'：识图侧的上游拒绝直接判 false，
 *    因为「拒绝图片输入」本身就等价于「不支持识图」，范围一致、无需细分。
 */
function statusOf(value) {
  if (value === 'rejected') return 'rejected';
  return value === true || value === false ? value : null;
}

function cleanResult(row) {
  if (row === null || typeof row !== 'object') return undefined;
  const provider = String(row.provider ?? '').trim();
  const model = String(row.model ?? '').trim();
  const testedAt = Number(row.testedAt);
  if (provider === '' || model === '' || !Number.isFinite(testedAt)) return undefined;
  const image = row.image;
  const reasoning = row.reasoning;
  return {
    provider, model, testedAt,
    image: {
      status: statusOf(image?.status),
      detail: String(image?.detail ?? '').slice(0, 240),
      response: String(image?.response ?? '').slice(0, 120),
    },
    reasoning: {
      status: statusOf(reasoning?.status),
      detail: String(reasoning?.detail ?? '').slice(0, 240),
      evidence: String(reasoning?.evidence ?? '').slice(0, 120),
      adjustable: reasoning?.adjustable === true,
      requestedEffort: typeof reasoning?.requestedEffort === 'string' ? reasoning.requestedEffort : null,
    },
  };
}

function fresh(row, now) {
  if (row === undefined) return false;
  // 「确定的结论」（true / false / rejected）缓存 7 天；只有 null（没测出来）才 30 分钟后重试。
  const complete = row.image.status !== null || row.reasoning.status !== null;
  const ttl = complete ? SUCCESS_TTL_MS : FAILURE_TTL_MS;
  return now - row.testedAt >= 0 && now - row.testedAt < ttl;
}

function redAnswer(text) {
  const value = String(text ?? '').trim().toLowerCase();
  if (/(?:^|[^\p{L}])红(?:色)?(?:$|[^\p{L}])/u.test(value)) return true;
  return /(?:^|[^a-z])red(?:[^a-z]|$)/i.test(value);
}

function errorText(error) {
  return String(error?.message ?? error).replace(/\s+/g, ' ').trim().slice(0, 240);
}

function imageRejected(text) {
  return /UNSUPPORTED_CONTENT|does not accept image|不支持图片|不支持图像|not multimodal|image input|图片输入需要|模型.*能力列表|attachment service|附件服务/i.test(text);
}

/**
 * 上游对「high 档思考」的**明确拒绝**。
 *
 * ⚠️ 判据必须同时覆盖两种词序（2026-11-26 真机实测漏判）：宿主适配器抛的是
 *    `provider "buddy" model "glm-5.0" does not support reasoning effort "high"`
 *    （否定词在 reasoning effort **之前**），而多数上游原文是
 *    `reasoning_effort ... is not supported`（否定词在**之后**）。只认一种会把
 *    明确的「不支持」误判成「未确认」，用户就永远得不到可用的否定结论。
 */
function reasoningRejected(text) {
  return /UNSUPPORTED_REASONING_EFFORT/i.test(text)
    || /does\s+not\s+support\s+(?:[a-z_]+\s+)*reasoning/i.test(text)
    || /reasoning(?:_effort|\s+effort)?[^.\n]{0,60}(?:not\s+support|unsupport|invalid|unknown|not\s+allowed|not\s+available)/i.test(text)
    || /(?:unknown|invalid|unsupported)[^.\n]{0,30}reasoning/i.test(text)
    || /不支持[^。\n]{0,12}(?:思考|推理)|(?:思考|推理)[^。\n]{0,12}不支持/i.test(text);
}

async function consume(stream) {
  let text = '';
  let reasoning = '';
  let finishError = '';
  for await (const chunk of stream) {
    if (chunk?.type === 'text-delta') text += String(chunk.text ?? '');
    else if (chunk?.type === 'reasoning-delta') reasoning += String(chunk.text ?? '');
    else if (chunk?.type === 'block-end' && chunk.block?.type === 'text') text += String(chunk.block.text ?? '');
    else if (chunk?.type === 'block-end' && chunk.block?.type === 'reasoning') reasoning += String(chunk.block.text ?? '');
    else if (chunk?.type === 'finish' && (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted')) {
      finishError = String(chunk.reason?.failure?.message ?? chunk.reason?.kind ?? '上游错误终止');
    }
  }
  if (finishError !== '') throw new Error(finishError);
  return { text: text.trim(), reasoning: reasoning.trim() };
}

function timeoutSignal() {
  return typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined;
}

async function makeProbeImage(ctx) {
  const attachments = ctx.get('attachments');
  if (typeof attachments?.saveImage !== 'function') {
    throw new Error('附件服务不可用，无法建立真测图片');
  }
  return attachments.saveImage({ data: RED_PNG, mediaType: 'image/png', name: 'jy-capability-red.png' });
}

async function probeImage(ctx, provider, model, attachment) {
  try {
    const result = await consume(ctx.llm.stream({
      provider, model,
      system: 'You are a precise vision capability test assistant.',
      messages: [{ role: 'user', content: [
        { type: 'image', attachment },
        { type: 'text', text: IMAGE_PROMPT },
      ] }],
      maxTokens: 96,
      signal: timeoutSignal(),
    }));
    const response = `${result.reasoning} ${result.text}`.trim();
    if (response === '') return { status: null, detail: '请求结束但没有回答，未确认识图', response: '' };
    if (redAnswer(response)) return { status: true, detail: '红图识别正确', response: response.slice(0, 120) };
    return { status: false, detail: '能完成请求，但没有答对红图颜色', response: response.slice(0, 120) };
  }
  catch (error) {
    const detail = errorText(error);
    return { status: imageRejected(detail) ? false : null, detail, response: '' };
  }
}

async function probeReasoning(ctx, provider, model) {
  try {
    const result = await consume(ctx.llm.stream({
      provider, model,
      system: 'You are a helpful assistant.',
      messages: [{ role: 'user', content: [{ type: 'text', text: REASONING_PROMPT }] }],
      reasoningEffort: 'high',
      maxTokens: 384,
      signal: timeoutSignal(),
    }));
    if (result.reasoning !== '') {
      return {
        status: true,
        detail: 'high 档请求返回了真实思考内容；已验证此档可调',
        evidence: result.reasoning.slice(0, 120),
        adjustable: true,
        requestedEffort: 'high',
      };
    }
    return {
      status: null,
      detail: result.text === '' ? '请求没有返回内容，未确认思考' : 'high 档请求成功，但没有返回思考内容，未确认',
      evidence: '', adjustable: false, requestedEffort: 'high',
    };
  }
  catch (error) {
    const detail = errorText(error);
    if (reasoningRejected(detail)) {
      // 上游**明确拒绝 high 档**：这是确定的否定结论（不是「没测出来」），
      // 但它只说明「high 这一档不可调」，不等于「模型完全没有思考」⇒ 单独一态，文案如实。
      return {
        status: 'rejected', adjustable: false, requestedEffort: 'high', evidence: '',
        detail: `上游拒绝了 high 档思考请求（该档不可调）：${detail}`,
      };
    }
    return { status: null, detail, evidence: '', adjustable: false, requestedEffort: 'high' };
  }
}

function readDocument(path) {
  try {
    if (path === null || !existsSync(path)) return {};
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    // ⚠️ 兼容旧 schema 前缀（2026-12-17 改名后旧文件仍要能读）
    const okSchema = raw?.schema === SCHEMA
      || raw?.schema === 'dsh-providers-fjy/capability-probes/v1'
      || raw?.schema === 'dsh-codearts-auth/capability-probes/v1';
    if (!okSchema || raw.results === null || typeof raw.results !== 'object') return {};
    const out = {};
    for (const [key, value] of Object.entries(raw.results)) {
      const row = cleanResult(value);
      if (row !== undefined) out[key] = row;
    }
    return out;
  }
  catch { return {}; }
}

export function createCapabilityProbe(ctx, home, options = {}) {
  const path = typeof home === 'string' && home !== '' ? join(stateDirOf(home), 'capability-probes.json') : null;
  const rows = readDocument(path);
  const inflight = new Map();
  const now = options.now ?? Date.now;
  const runImage = options.probeImage ?? probeImage;
  const runReasoning = options.probeReasoning ?? probeReasoning;
  let writeTimer = null;

  /**
   * 把内存 `rows` 裁到最新 `MAX_ROWS` 条，并返回落盘用的对象。
   *
   * ⚠️ 此前是 `Object.entries(rows).slice(-MAX_ROWS)` —— 按**首次探测**的插入顺序截断
   * （`rows[key] = row` 对已存在的键不改变位置）。后果：重测过的条目仍排在最早位置，
   * 超 500 条时**先被淘汰**，磁盘上留下的反而是更老的条目；同时内存不裁剪，
   * `list()` 照旧返回已淘汰的条目 ⇒ 内存与磁盘两份口径不一致，重启后「凭空少一批」。
   *
   * 现在统一按 `testedAt` 取最新，并且**先裁内存再生成落盘对象**，两份口径一致。
   */
  const trimRows = () => {
    const entries = Object.entries(rows);
    if (entries.length <= MAX_ROWS) return entries;
    const keep = entries
        .sort((a, b) => (Number(b[1]?.testedAt) || 0) - (Number(a[1]?.testedAt) || 0))
        .slice(0, MAX_ROWS);
    for (const key of Object.keys(rows)) delete rows[key];
    for (const [key, row] of keep) rows[key] = row;
    return keep;
  };
  const persist = () => {
    writeTimer = null;
    if (path === null) return;
    const results = Object.fromEntries(trimRows());
    try {
      mkdirSync(dirname(path), { recursive: true });
      // ⚠️ 临时名必须**本进程唯一**（2026-12-21 排查修正，同 points-ledger）。
      const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
      writeFileSync(temporary, JSON.stringify({ schema: SCHEMA, results }, null, 2));
      renameSync(temporary, path);
    }
    catch { /* 本次内存结果仍有效，不把存储故障伪装成探测失败 */ }
  };
  const schedulePersist = () => {
    if (writeTimer !== null) return;
    writeTimer = setTimeout(persist, 100);
    writeTimer.unref?.();
  };

  const execute = async (provider, model) => {
    let attachment;
    try { attachment = await makeProbeImage(ctx); }
    catch (error) {
      const image = { status: null, detail: errorText(error), response: '' };
      const reasoning = await runReasoning(ctx, provider, model);
      return cleanResult({ provider, model, testedAt: now(), image, reasoning });
    }
    // ⚠️ 同一模型的识图、思考两发**先后发**，不并行（2026-11-26 用户报障）。
    //    并行会让同一账号同时跑两个请求：qoder 系有「同账号并发=1」的本地闸门
    //    （qoder-traffic-guard.js），第二发直接被拒「本地账号并发已满」⇒ 思考恒「未确认」。
    //    每模型两发共 ≤ 90 秒，是单模型的耗时下限；总体提速靠「不同模型并行」。
    const image = await runImage(ctx, provider, model, attachment);
    const reasoning = await runReasoning(ctx, provider, model);
    return cleanResult({ provider, model, testedAt: now(), image, reasoning });
  };

  return {
  /**
   * 按**渠道**分组并发（2026-11-26 用户报障「怎么那么慢，就不能并发吗」）。
   *
   * - 不同渠道之间**并行**：一条 7 步链路原先串行 106 秒，现在总耗时 ≈ 最慢的那一个；
   * - 同一渠道内部**串行**：同一账号同时跑多个请求会撞各家的并发闸门
   *   （qoder 系「本地账号并发已满」、其余家多为 429），串行才不制造假失败；
   * - 同一模型去重：链路里重复的步骤只测一次。
   *
   * @param onProgress 每测完一个模型回调一次 `(row) => void`，供接口逐条回传进度。
   */
  async probe(items, { force = false, onProgress } = {}) {
    const pending = [];
    const seen = new Set();
    const results = [];
    /* ⚠️ 上限从 8 提到 24（用户 2026-12-05 报障「真测能力为什么只测前面 8 个」）。
       8 会让「模型管理里一次测一个渠道的全部模型」永远测不完（本机最少 9 个、最多 489 个）。
       24 是一次人愿意等、又不至于烧太多额度的量；再多由调用方分批点。
       ⚠️ 仍是硬上限：同渠道串行、每模型两发，24 个已经要几分钟。 */
    for (const raw of items.slice(0, 24)) {
      const provider = String(raw?.provider ?? '').trim();
      const model = String(raw?.model ?? '').trim();
      const key = keyOf(provider, model);
      if (provider === '' || model === '' || seen.has(key)) continue;
      seen.add(key);
      if (!force && fresh(rows[key], now())) {
        const row = { ...rows[key], cached: true };
        results.push(row);
        onProgress?.(row);
        continue;
      }
      pending.push({ provider, model, key });
    }
    const groups = new Map();
    for (const item of pending) {
      const list = groups.get(item.provider) ?? [];
      list.push(item);
      groups.set(item.provider, list);
    }
    let cursor = 0;
    const worker = async () => {
      // 轮转取渠道组：人少时也尽量让各渠道同时开跑，而不是一个 worker 包办前几组。
      for (;;) {
        const index = cursor++;
        if (index >= groups.size) return;
        const [provider, list] = [...groups.entries()][index];
        for (const { model, key } of list) {
          let task = inflight.get(key);
          if (task === undefined) {
            task = execute(provider, model).then((row) => {
              rows[key] = row;
              schedulePersist();
              inflight.delete(key);
              return row;
            }).catch((error) => {
              inflight.delete(key);
              throw error;
            });
            inflight.set(key, task);
          }
          const row = { ...(await task), cached: false };
          results.push(row);
          onProgress?.(row);
        }
      }
    };
    // 上限 6：与渠道数无关，防止一条 8 步链路同时打 8 家把手机和上游一起压满。
    const lanes = Math.max(1, Math.min(6, groups.size));
    await Promise.all(Array.from({ length: lanes }, () => worker()));
    return results;
  },
    list() { return Object.values(rows); },
    flush() { if (writeTimer !== null) { clearTimeout(writeTimer); persist(); } },
  };
}
