/**
 * **模型参数覆盖**（用户手动指定上下文窗口 / 输出上限 / 识图 / 深度思考）。
 *
 * ## 为什么需要
 *
 * 有些渠道的模型目录**不下发** `contextWindow`：上游报文里没有，静态表里也没登记
 * （`resolveModel` 的既有纪律是「未知窗口**不编造**，让 DSH 用默认值」）。
 * 那个默认值往往比模型真实窗口大，于是用户一发长请求就被上游拒掉，
 * 报出来的是 `INVALID_MODEL_CONTEXT` / 上下文超限一类的错误 —— 而面板上
 * 看不出该改哪里（用户 2026-11-21 报障）。
 *
 * 同理，有的渠道**上游不声明** `image`（例如小力孩的 `/v1/models` 只回
 * `input: ["text"]`），但模型实际能识图；也有反过来的。这类「目录说得不对」
 * 只能由用户显式覆盖，我们不能替他编造。
 *
 * ## 存储
 *
 * `$DSH_HOME/jet-hub/model-overrides.json`：
 * ```json
 * { "schema": "dsh-providers-fjy/model-overrides/v1",
 *   "overrides": { "qodercn/dfmodel": { "contextWindow": 200000, "maxTokens": 32000,
 *                                       "image": true, "reasoning": true, "text": true } } }
 * ```
 *
 * ⚠️ 键是 `provider/model`（`model` 用**裸 id**，与 `resolveModel` 的入参同形）。
 * ⚠️ 数值只接受**正整数**：0 / 负数 / NaN 会让 DSH 抛 `INVALID_MODEL_CONTEXT`
 * 或 `INVALID_MODEL_MAX_TOKENS`，**整轮对话起不来**（不是降级，是崩）。
 * 逻辑字段只接受真正的布尔 —— 字符串 `"true"` 一律丢（否则会出现
 * 「面板显示开了、实际没开」的静默分叉）。
 *
 * @module lib/model-overrides.js
 */
import { stateDirOf } from './jet-hub-store.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SCHEMA = 'dsh-aggregation-free-jy/model-overrides/v1';
const FILE = 'model-overrides.json';

/** 只认真正的正整数（NaN / 0 / 负数 / 小数一律丢）。 */
function positiveInt(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/** 键归一：`provider/model`，两侧都去空白。model 可以含 `/`（loomy 的倍率 id 就有）。 */
export function overrideKey(provider, model) {
  const p = String(provider ?? '').trim();
  const m = String(model ?? '').trim();
  if (p === '' || m === '') return '';
  return `${p}/${m}`;
}

/** 一条覆盖记录只保留合法字段。 */
function sanitizeRow(row) {
  if (row === null || typeof row !== 'object') return undefined;
  const out = {};
  const ctx = positiveInt(row.contextWindow);
  if (ctx !== undefined) out.contextWindow = ctx;
  const max = positiveInt(row.maxTokens);
  if (max !== undefined) out.maxTokens = max;
  // ⚠️ 只要真正的布尔：`"true"` / 1 都不收 —— 静默转换会让「面板显示开了」
  //    与「解析时实际没开」分叉，而这种分叉比「明确拒绝」难查得多。
  if (typeof row.image === 'boolean') out.image = row.image;
  if (typeof row.reasoning === 'boolean') out.reasoning = row.reasoning;
  if (typeof row.text === 'boolean') out.text = row.text;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** 整个文档归一（脏数据一律丢，绝不让一个坏值把整份表读废）。 */
export function sanitizeOverrides(raw) {
  const src = raw !== null && typeof raw === 'object' && raw.overrides !== null && typeof raw.overrides === 'object'
    ? raw.overrides : {};
  const out = {};
  for (const [key, row] of Object.entries(src)) {
    if (typeof key !== 'string' || !key.includes('/')) continue;
    const clean = sanitizeRow(row);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

/**
 * 进程内「当前生效的覆盖表」。
 *
 * ## 为什么用模块级单例，而不是往 30+ 个适配器的 `createModelCatalog(config)` 里传
 * `config.modelOverrides`：那个工厂被**每个适配器各调用一次**（30 多处），
 * 逐处加字段既容易漏（漏了那家就不生效，且**完全静默**），也把一个横切能力
 * 撒进 30 个文件。装配层只调一次 `setActiveModelOverrides()` 即可全局生效。
 */
let active = null;
/** 临时屏蔽标志：探「目录默认值」时不许覆盖参与（免得把用户填的值再读一遍当默认）。 */
let bypassDepth = 0;

/**
 * 覆盖表的**修订号**：每次写入 / 清除 / 整体保存都 +1。
 *
 * ## 为什么需要它（真实缺陷，用户报障 2026-11-29）
 *
 * 用户在「模型参数」里把小力孩 / toter 的上下文窗口改成 **1,000,000**，直连模型
 * 立刻生效（`model-catalog.js` 每次 `resolveModelInfo` 都现读 `activeModelOverride`），
 * **但聚合链路的窗口仍是 200,000（兜底值）** —— 因为聚合的 `capabilityCache` /
 * `contextWindowCache` **没有 TTL**，只在 `refreshCatalog` 时清空。
 * 于是「改了参数却不生效」，且**完全静默**（用户以为改好了）。
 *
 * ⇒ 修订号把「覆盖表变了」这个事实**广播出去**：聚合侧比对自己上次见到的号，
 * 不一致就清掉自己那几张派生缓存。这样不依赖「谁负责通知谁」的装配顺序，
 * 也不会因为将来新增缓存而漏清（清缓存的动作集中在聚合侧一处）。
 *
 * ⚠️ **只增不清零**：清零会让「刚重建的实例」误判成「没变」而读到另一份陈旧缓存。
 */
let revision = 0;

/** 读当前修订号（调用方缓存自己的上次值，比对是否变化）。 */
export function overridesRevision() {
  return revision;
}


/** 装配层在拿到 `$DSH_HOME` 后调一次。 */
export function setActiveModelOverrides(instance) {
  active = instance;
}

/** 读当前生效的覆盖（无实例 / 没填过 / 正在 bypass 就返回 undefined ⇒ 调用方走原逻辑）。 */
export function activeModelOverride(provider, model) {
  if (bypassDepth > 0) return undefined;
  try {
    return active?.get?.(provider, model);
  }
  catch { return undefined; }
}

/**
 * 在**屏蔽覆盖**的前提下跑一段同步逻辑（探目录默认值用）。
 *
 * ⚠️ 只支持同步回调：异步回调里屏蔽标志无法正确配对（会串到别人的请求上）。
 * 探测流程是「先绕开覆盖读目录值，再按需套用户值」，两段各自同步读，故够用。
 */
export function withOverridesBypassed(fn) {
  bypassDepth += 1;
  try {
    return fn();
  }
  finally {
    bypassDepth -= 1;
  }
}

export function createModelOverrides(home) {
  const path = typeof home === 'string' && home !== '' ? join(stateDirOf(home), FILE) : null;
  let rows = {};
  try {
    if (path !== null && existsSync(path)) {
      rows = sanitizeOverrides(JSON.parse(readFileSync(path, 'utf-8')));
    }
  }
  catch { rows = {}; }

  const persist = () => {
    if (path === null) return;
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify({ schema: SCHEMA, overrides: rows }, null, 2));
    }
    catch { /* 写不了就只在内存里，下次重启丢 —— 但不影响本次效果 */ }
  };

  return {
    /** 读一条：没有就返回 undefined（调用方据此回落到原逻辑）。 */
    get(provider, model) {
      const key = overrideKey(provider, model);
      return key === '' ? undefined : rows[key];
    },
    /** 列出全部（给 UI 表格用）。 */
    list() {
      return Object.entries(rows).map(([key, row]) => ({
        key,
        provider: key.slice(0, key.indexOf('/')),
        model: key.slice(key.indexOf('/') + 1),
        ...row,
      }));
    },
    /** 整体替换一份（UI 保存用）。返回归一后的结果。 */
    save(next) {
      rows = sanitizeOverrides({ overrides: next });
      revision += 1;
      persist();
      return this.list();
    },
    /**
     * 单条写入 / 修改。字段传 `undefined` = 恢复该项默认；传 `null` 等价于 `undefined`
     * （JSON 里表达「清掉」最自然的就是 null）。
     */
    set(provider, model, patch) {
      const key = overrideKey(provider, model);
      if (key === '') throw new Error('provider / model 都不能为空');
      const merged = { ...(rows[key] ?? {}) };
      const assignInt = (field, label) => {
        const raw = patch?.[field];
        if (raw === undefined || raw === null || raw === '') { delete merged[field]; return; }
        const v = positiveInt(raw);
        if (v === undefined) throw new Error(`${label}必须是正整数`);
        merged[field] = v;
      };
      const assignBool = (field, label) => {
        const raw = patch?.[field];
        if (raw === undefined || raw === null) { delete merged[field]; return; }
        if (typeof raw !== 'boolean') throw new Error(`${label}必须是 true/false`);
        merged[field] = raw;
      };
      assignInt('contextWindow', '上下文窗口');
      assignInt('maxTokens', '输出上限');
      assignBool('image', '识图');
      assignBool('reasoning', '深度思考');
      assignBool('text', '纯文本');
      if (Object.keys(merged).length === 0) delete rows[key];
      else rows[key] = merged;
      revision += 1;
      persist();
      return rows[key];
    },
    /** 清除一条（重置为全部默认）。 */
    clear(provider, model) {
      const key = overrideKey(provider, model);
      if (key === '') throw new Error('provider / model 都不能为空');
      delete rows[key];
      revision += 1;
      persist();
      return undefined;
    },
  };
}