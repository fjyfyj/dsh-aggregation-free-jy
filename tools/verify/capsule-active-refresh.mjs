// 积分胶囊 A+B+C 联动刷新守卫（2026-12-27 更新：活跃窗口收紧为 60 秒 + TTL 10s + 轮询 10s/12s）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// ── A) 活跃渠道判定：call-log 记录活跃 + 在飞流式请求计数 ──
{
  const clSrc = readFileSync(new URL('../../lib/call-log.js', import.meta.url), 'utf8');
  assert.ok(clSrc.includes('recentActiveProviders.set(entry.provider, Date.now())'), 'noteCall 要记录渠道活跃时间');
  assert.ok(clSrc.includes('export function getRecentlyActiveProviders'), '要导出最近活跃渠道查询');
  assert.ok(clSrc.includes('export function noteCallStart') && clSrc.includes('export function noteCallEnd'),
    '要维护在飞流式请求计数（正在输出才算活跃）');
  assert.ok(clSrc.includes('ACTIVE_WINDOW_MS = 60_000'), '默认活跃窗口应为 60 秒');
  const adapterSrc = readFileSync(new URL('../../lib/llm-register-compat.js', import.meta.url), 'utf8');
  assert.ok(adapterSrc.includes('noteCallStart(meta.provider)') && adapterSrc.includes('noteCallEnd(meta.provider)'),
    '流式包装器必须在开始与 finally 成对调用 noteCallStart / noteCallEnd');
}

// ── B) usageBadge 缓存 TTL：注入 ttlFor 回调（活跃 10s / 普通 120s）且按 ttlFor 生效 ──
{
  const ubSrc = readFileSync(new URL('../../lib/usage-badge.js', import.meta.url), 'utf8');
  assert.ok(ubSrc.includes('deps.ttlFor(provider)'), 'usage-badge 的 ttlFor 要读取 deps.ttlFor(provider) 回调');
  const rpcSrc = readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8');
  assert.ok(rpcSrc.includes('activeProvidersOf().has(provider) ? 10_000 : 120_000'), '活跃渠道 TTL 10 秒、普通渠道 120 秒');
  assert.ok(rpcSrc.includes('getActiveProviders(60_000)'), '活跃渠道集合使用 60 秒窗口');
}

// ── C) 小面板「刷新」只真拉当前渠道，且同步顶部大字与当前渠道列表行 ──
{
  const src = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');
  const start = src.indexOf('  const refreshAll = async () => {');
  const end = src.indexOf('  React10.useEffect(() => {\n    if (!open) return void 0;', start);
  const block = src.slice(start, end);
  assert.ok(block.includes('currentOnly: true'), '刷新按钮应只让后端真拉当前渠道');
  assert.ok(block.includes('read.current()'), '刷新后必须重读徽标以同步折叠胶囊数字');
  assert.ok(src.includes('(openRef.current === true ? 10_000 : 12_000)'), '活跃态自适应轮询间隔为展开 10s / 收起 12s');
}

console.log('capsule-active-refresh ✓ 在飞活跃判定/60s窗口/10s vs 120s TTL/小面板只刷当前渠道 全部通过');
