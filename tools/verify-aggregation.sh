#!/usr/bin/env bash
# 重启后自检：确认新包名 + JY First! 品牌生效。
set -uo pipefail
NEW=dsh-aggregation-free-jy
PROFILE=/root/.dsh/profiles/web
fail=0
say() { printf '%-38s %s\n' "$1" "$2"; }

echo "== 配置层 =="
cfg=$(dsh --profile web --dump-config 2>/dev/null | grep -A2 "codearts-auth" || true)
echo "$cfg" | grep -q "name: $NEW" && say "合成配置行" "✓ $NEW" || { say "合成配置行" "✗ 不是 $NEW"; fail=1; }
[ -d "$PROFILE/node_modules/$NEW" ] && say "安装副本" "✓ $NEW" || { say "安装副本" "✗ 缺 $NEW"; fail=1; }
[ -d "$PROFILE/node_modules/dsh-providers-jy" ] && say "旧包残留" "⚠ 仍在" || say "旧包残留" "✓ 已移除"

echo "== 品牌/界面 =="
INST="$PROFILE/node_modules/$NEW"
grep -q '"title": "JY First!"' "$INST/locale/zh.json" 2>/dev/null && say "插件栏标题" "✓ JY First!" || { say "插件栏标题" "✗"; fail=1; }
grep -q 'label: () => "JY First!"' "$INST/lib/client/jet-hub.js" 2>/dev/null && say "侧栏 label" "✓ JY First!" || { say "侧栏 label" "✗"; fail=1; }
grep -q "id: \"$NEW\"" "$INST/lib/client/jet-hub.js" 2>/dev/null && say "客户端 bundle id" "✓ $NEW" || { say "客户端 bundle id" "✗"; fail=1; }
if grep -q 'FJY First!' "$INST/lib/client/jet-hub.js" "$INST/locale/zh.json" 2>/dev/null; then say "旧品牌残留" "⚠ 仍有 FJY First!"; fail=1; else say "旧品牌残留" "✓ 无"; fi

echo "== 运行时 =="
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://127.0.0.1:8326/ui)
[ "$code" = "200" ] && say "网关 /ui" "✓ 200" || { say "网关 /ui" "✗ $code"; fail=1; }
KEY=$(cat /root/.dsh/openai-gateway/api-key 2>/dev/null | head -1)
[ -n "${KEY:-}" ] && {
  for ep in stats/overview channels; do
    c=$(curl -s -o /dev/null -w '%{http_code}' --max-time 12 -H "X-Device-Key: $KEY" "http://127.0.0.1:8326/dsh/$ep")
    [ "$c" = "200" ] && say "/dsh/$ep" "✓ 200" || { say "/dsh/$ep" "✗ $c"; fail=1; }
  done
  cs=$(curl -s -o /dev/null -w '%{time_total}' -H "X-Device-Key: $KEY" http://127.0.0.1:8326/dsh/channels/skeleton)
  say "骨架端点耗时" "✓ ${cs}s"
}

echo
[ "$fail" = "0" ] && echo "全部通过：dsh-aggregation-free-jy / JY First! 已生效。" || echo "有失败项，见上面 ✗。"
exit "$fail"
