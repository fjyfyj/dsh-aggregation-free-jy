/** Bounded per-conversation task context for agent-v3 tool-result commits. */
const MAX = 128;
const TTL = 30 * 60_000;
const map = new Map();
export function rememberTask(key, task) {
    const now = Date.now();
    map.delete(key);
    map.set(key, { task, at: now });
    while (map.size > MAX) map.delete(map.keys().next().value);
}
export function recallTask(key) {
    const hit = map.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.at > TTL) { map.delete(key); return undefined; }
    map.delete(key);
    return hit.task;
}
export function forgetTask(key) { map.delete(key); }
/** Find the pending task by account and tool-call ids, independent of session id. */
export function recallTaskByToolCalls(accountId, ids) {
    if (!Array.isArray(ids) || ids.length === 0) return undefined;
    const wanted = new Set(ids);
    for (const [key, hit] of map) {
        // 网关请求没有 sessionId，key 的 conversation 部分每轮都会变；工具调用 ID 才是稳定关联。
        if (accountId && !key.startsWith(accountId + ':')) continue;
        if (Date.now() - hit.at > TTL) { map.delete(key); continue; }
        if ((hit.task?.pendingToolCallIds ?? []).some((id) => wanted.has(id))) {
            map.delete(key);
            return hit.task;
        }
    }
    return undefined;
}
