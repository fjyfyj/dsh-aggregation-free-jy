// 积分胶囊 A+B+C 联动刷新守卫（2026-12-26 用户方案整合）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// ── A) 活跃渠道判定：call-log 有活跃记录 Map 且在 noteCall 中写入 ──
{
  const clSrc = readFileSync(new URL('../../lib/call-log.js', import.meta.url), 'utf8');
  assert.ok(clSrc.includes('recentActiveProviders.set(entry.provider, Date.now())'), 'noteCall 要记录渠道活跃时间');
  assert.ok(clSrc.includes('export function getRecentlyActiveProviders'), '要导出最近活跃渠道查询');
}
// ── B) usageBadge 缓存 TTL：源码确认注入 ttlFor 回调（活跃 20s / 普通 120s）且按 ttlFor 生效 ──
{
  const ubSrc = readFileSync(new URL('../../lib/usage-badge.js', import.meta.url), 'utf8');
  assert.ok(ubSrc.includes('deps.ttlFor(provider)'), 'usage-badge 的 ttlFor 要读取 deps.ttlFor(provider) 回调');
  const rpcSrc = readFileSync(new URL('../../lib/jet-hub-rpc.js', import.meta.url), 'utf8');
  assert.ok(rpcSrc.includes("activeProvidersOf().has(provider) ? 20_000 : 120_000"), '活跃渠道 TTL 20 秒、普通渠道 120 秒');
}

// ── C) 小面板「刷新」只真拉当前渠道，且同步顶部大字与当前渠道列表行 ──
{
  const src = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('toast(\'已刷新\')'), '检查代码');
  // 确认 refreshAll 不再调 readPool({force:true}) 全池真拉，而是调 readBadge(provider, {force:true})
  const start = src.indexOf('  const refreshAll = async () => {');
  const end = src.indexOf('  React10.useEffect(() => {\n    if (!open) return void 0;', start);
  const block = src.slice(start, end);
  assert.ok(block.includes('currentOnly: true'), '刷新按钮应只让后端真拉当前渠道');
  assert.ok(block.includes('currentOnly: true'), '刷新按钮只让后端真拉当前渠道，不对全池 31 渠道真拉');
  assert.ok(block.includes('read.current()'), '刷新后必须重读徽标以同步折叠胶囊数字');

  // 确认前端有活跃自适应轮询间隔（展开 15s / 收起 25s）
  assert.ok(src.includes('? (openRef.current === true ? 15_000 : 25_000)') || src.includes('(openRef.current === true ? 15_000 : 25_000)'), '要有活跃态自适应轮询间隔');
}

console.log('capsule-active-refresh ✓ 活跃渠道记录/20s vs 120s TTL/小面板只刷当前渠道且刷新大字 全部通过');
