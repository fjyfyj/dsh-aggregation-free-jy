import { MIN_DECODE_MS, splitPeerModelKey } from '../store.js'
import { describeSavingsTotal, emptySavings, savingsPercent } from '../token-saver.js'

/**
 * 来源行的固定展示顺序。
 *
 * 为什么不用调用次数排序：来源是「性质」而不是「热度」，同一个用户看面板时
 * 想找的是「转发用了多少」，位置固定才能用肌肉记忆扫到。不认识的值排在最后。
 */
export const ORIGIN_ORDER = ['chat', 'forward', 'lan', 'bench', 'probe', 'legacy']

/**
 * 把内部的一行（store 的 origins/peers/peerModels）转成前端行。
 *
 * `name` 由调用方给：来源行用翻译键、设备行用它自报的别名、设备模型行用
 * catalog 里的模型名。内部行自己的 `name` 只当兜底——它在设备改过名之后是
 * 旧值，展示层才是名字的最后一道口径。
 */
export function displayRow(key, row, name) {
  const value = row ?? {}
  const count = number => (Number.isFinite(value[number]) ? value[number] : 0)
  const calls = count('calls')
  const input = count('inputTokens')
  const output = count('outputTokens')
  const cacheRead = count('cacheReadTokens')
  const cacheWrite = count('cacheWriteTokens')
  const ttftSamples = count('ttftSamples')
  const fallbackName = typeof value.name === 'string' && value.name !== '' ? value.name : key
  return {
    key,
    name: typeof name === 'string' && name !== '' ? name : fallbackName,
    calls,
    tokens: input + output,
    input,
    output,
    cacheRead,
    cacheWrite,
    reasoning: count('reasoningTokens'),
    failed: count('failed'),
    lastAt: count('lastAt'),
    // 平均首字延迟只对真有样本的行有意义；0 个样本时给 null，别把 0 ms 当成
    // 「快到不用等」画出去。
    avgTtftMs: ttftSamples > 0 ? Math.round(count('ttftMs') / ttftSamples) : null,
  }
}

/**
 * 设备行，调用次数多的在前。
 * 再按 token 数、再按 id 收尾：两行打平时顺序不能随对象键的插入顺序抖动，
 * 否则面板每次刷新都在跳。
 */
export function peerRows(rows, names = {}) {
  return Object.entries(rows ?? {})
    .map(([peer, row]) => displayRow(peer, row, names?.[peer] ?? row?.name))
    .sort((a, b) => b.calls - a.calls || b.tokens - a.tokens || a.key.localeCompare(b.key))
}

/**
 * 设备模型行：先按设备在 `peerOrder` 里的位置，同一台设备内按 token 降序，
 * 最后按模型名。
 *
 * 这是产品要求（「同一设备的模型排在一起，不要交叉」）：如果按 token 全局
 * 排序，一台设备的两个模型之间会插进别的设备，用户就分不清哪几行属于同一台
 * 机器。`peerOrder` 之外的设备排在已知设备之后，彼此仍按 token 排。
 */
export function peerModelRows(rows, names = {}, peerOrder = []) {
  const rank = new Map()
  for (const [index, peer] of (Array.isArray(peerOrder) ? peerOrder : []).entries()) {
    if (!rank.has(peer)) rank.set(peer, index)
  }
  const models = names ?? {}
  return Object.entries(rows ?? {})
    .map(([key, row]) => {
      const { peer, model } = splitPeerModelKey(key)
      return {
        ...displayRow(key, row, models[model] ?? model),
        peer,
        model,
        // 无名字的模型显示成它自己的 id，别留一行空白。
        modelName: models[model] ?? model,
      }
    })
    .sort((a, b) => {
      const ra = rank.has(a.peer) ? rank.get(a.peer) : Number.POSITIVE_INFINITY
      const rb = rank.has(b.peer) ? rank.get(b.peer) : Number.POSITIVE_INFINITY
      if (ra !== rb) return ra - rb
      // 两台都不在名单里：先按设备 id 归组，保证同一设备的行仍然相邻。
      if (ra === Number.POSITIVE_INFINITY && a.peer !== b.peer) return a.peer.localeCompare(b.peer)
      if (b.tokens !== a.tokens) return b.tokens - a.tokens
      return a.model.localeCompare(b.model)
    })
}

/** 来源行，按固定顺序出全表；没有数据的来源也留着，位置稳定比省一行重要。 */
export function originRows(rows) {
  const table = rows ?? {}
  const keys = [...new Set([...ORIGIN_ORDER, ...Object.keys(table)])]
  return keys.map(key => displayRow(key, table[key] ?? {}))
}

/**
 * 设备名表：设备自报的别名（record.peerName）是唯一来源，取最后出现的那次。
 * 空表也返回 `{}`，调用方不用判 undefined。
 */
function peerNames(rows) {
  const names = {}
  for (const [peer, row] of Object.entries(rows ?? {})) {
    if (row?.name && row.name !== peer) names[peer] = row.name
  }
  return names
}

export function buildStats(stats, catalog, devices, hidden) {
  const catalogList = Array.isArray(catalog) ? catalog : []
  const modelNames = {}
  for (const entry of catalogList) if (entry?.id) modelNames[entry.id] = entry.name ?? entry.id
  // `hidden` 是隐藏设备 id 的集合；也接受数组，接线时少一层转换。
  const hiddenIds = [...new Set(hidden instanceof Set ? [...hidden] : Array.isArray(hidden) ? hidden : [])]
  const hiddenSet = new Set(hiddenIds)
  // 设备名可以来自参数（面板另存了一份），否则用行内自报的别名。
  const names = {
    ...peerNames(stats.peers ?? {}),
    ...(devices && typeof devices === 'object' ? devices : {}),
  }
  const daysRaw = stats.days ?? {}
  const series = Object.keys(daysRaw).sort().map(day => ({
    day,
    total: daysRaw[day].total ?? 0,
    models: Object.entries(daysRaw[day].models ?? {}).map(([model, value]) => ({ model, ...value })),
    // 分天桶也要带设备维度：面板画「今天哪台设备用了多少」时不该再回原始样本里找。
    peers: peerRows(daysRaw[day].peers ?? {}, names).filter(row => !hiddenSet.has(row.key)),
    peerModels: peerModelRows(daysRaw[day].peerModels ?? {}, modelNames)
      .filter(row => !hiddenSet.has(row.peer)),
  }))
  const totals = {}
  for (const entry of series) for (const row of entry.models) {
    const previous = totals[row.model] ?? {
      model: row.model, input: 0, output: 0, reasoning: 0, calls: 0, failed: 0,
      ttftMs: 0, ttftSamples: 0, decodeMs: 0, decodeTokens: 0,
    }
    totals[row.model] = {
      ...previous,
      input: previous.input + row.input,
      output: previous.output + row.output,
      reasoning: previous.reasoning + row.reasoning,
      calls: previous.calls + row.calls,
      failed: previous.failed + row.failed,
      ttftMs: previous.ttftMs + (row.ttftMs ?? 0),
      ttftSamples: previous.ttftSamples + (row.ttftSamples ?? 0),
      decodeMs: previous.decodeMs + (row.decodeMs ?? 0),
      decodeTokens: previous.decodeTokens + (row.decodeTokens ?? 0),
    }
  }
  const logical = stats.logical ?? {}
  const logicalModels = logical.models ?? {}
  const logicalReady = Number.isSafeInteger(logical.turns)
  const lifetimeModels = stats.models ?? {}
  const empty = model => ({
    model, input: 0, output: 0, reasoning: 0, cacheRead: 0, calls: 0, failed: 0,
    ttftMs: 0, ttftSamples: 0, decodeMs: 0, decodeTokens: 0,
  })
  // The logical map is part of the row set, not just a lookup table: a combo
  // records its turn under the chain's own id and its physical calls under each
  // link's, so a chain that never appears here would show its links in the panel
  // and be invisible itself — the one row a user configuring a chain looks for.
  const modelIds = new Set([...Object.keys(totals), ...Object.keys(lifetimeModels), ...Object.keys(logicalModels)])
  const named = [...modelIds].map(model => {
    const row = totals[model] ?? empty(model)
    const lifetime = lifetimeModels[model] ?? {}
    const physical = {
      ...row,
      input: Number.isSafeInteger(lifetime.input) ? lifetime.input : row.input,
      output: Number.isSafeInteger(lifetime.output) ? lifetime.output : row.output,
      reasoning: Number.isSafeInteger(lifetime.reasoning) ? lifetime.reasoning : row.reasoning,
      cacheRead: Number.isSafeInteger(lifetime.cacheRead) ? lifetime.cacheRead : row.cacheRead,
      calls: Number.isSafeInteger(lifetime.calls) ? lifetime.calls : row.calls,
      failed: Number.isSafeInteger(lifetime.failed) ? lifetime.failed : row.failed,
    }
    return {
      ...physical,
      turns: logicalModels[model]?.turns ?? (logicalReady ? 0 : row.calls),
      failedTurns: logicalModels[model]?.failed ?? (logicalReady ? 0 : row.failed),
      recoveredTurns: logicalModels[model]?.recovered ?? 0,
      name: modelNames[model] ?? model,
      // A rate over too few measurable calls is a rounding error with a unit on it.
      tps: row.decodeMs >= MIN_DECODE_MS ? Math.round(row.decodeTokens / (row.decodeMs / 1000)) : null,
      avgTtftMs: row.ttftSamples > 0 ? Math.round(row.ttftMs / row.ttftSamples) : null,
    }
  })
  const physicalFailed = named.reduce((sum, row) => sum + row.failed, 0)
  const turns = logicalReady ? logical.turns : named.reduce((sum, row) => sum + row.turns, 0)
  const failedTurns = Number.isSafeInteger(logical.failed) ? logical.failed : named.reduce((sum, row) => sum + row.failedTurns, 0)
  const recoveredTurns = Number.isSafeInteger(logical.recovered) ? logical.recovered : named.reduce((sum, row) => sum + row.recoveredTurns, 0)
  const hasLifetimeFailures = Number.isSafeInteger(stats.failedRequests)
  const savings = { ...emptySavings(), ...(stats.savings ?? {}) }
  // 终身设备表：面板的「设备」卡片看这份，而不是 days 累加——分天表会被
  // pruneDays 裁到 120 天，累加出来的「总共」会自己缩水。
  const lifetimePeers = peerRows(stats.peers ?? {}, names)
  const visiblePeers = lifetimePeers.filter(row => !hiddenSet.has(row.key))
  const visiblePeerModels = peerModelRows(stats.peerModels ?? {}, modelNames, visiblePeers.map(row => row.key))
    .filter(row => !hiddenSet.has(row.peer))
  return {
    requests: stats.requests ?? 0,
    requestFailures: hasLifetimeFailures ? stats.failedRequests : physicalFailed,
    requestFailuresEstimated: stats.failedRequestsEstimated === true || !hasLifetimeFailures,
    logicalEstimated: logical.estimated === true,
    turns,
    failedTurns,
    recoveredTurns,
    days: series,
    models: named,
    samples: (stats.samples ?? []).slice(-200),
    // What the token savers measured. The percentage is computed here, from the
    // same bytes the rows above counted, so the panel never has to derive a rate
    // from two numbers that were rounded separately.
    savings: { ...savings, percent: savingsPercent(savings), summary: describeSavingsTotal(savings) },
    // 来源维度。刻意不按隐藏设备过滤：来源是「请求怎么进来的」，跟哪台设备
    // 隐不隐藏无关，藏起来的总数就对不上 requests 了。
    origins: originRows(stats.origins ?? {}),
    peers: visiblePeers,
    peerModels: visiblePeerModels,
    lifetimePeers,
    // 隐藏名单本身要整份回传（含没有数据行的 id）：设置页得能看见「这台设备
    // 被我藏了但还没用过」，只回有数据的那部分就再也没法取消隐藏。
    hiddenPeers: { list: hiddenIds, ids: [...hiddenIds] },
    grand: {
      input: named.reduce((sum, row) => sum + row.input, 0),
      output: named.reduce((sum, row) => sum + row.output, 0),
      reasoning: named.reduce((sum, row) => sum + row.reasoning, 0),
      calls: named.reduce((sum, row) => sum + row.calls, 0),
      failed: hasLifetimeFailures ? stats.failedRequests : physicalFailed,
      turns,
      failedTurns,
      recoveredTurns,
    },
  }
}
