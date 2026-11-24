#!/usr/bin/env bash
# 切换后（重启完）跑这一份：确认插件真的以新身份在跑。
set -uo pipefail
NEW_NAME=dsh-providers-jy
PROFILE=/root/.dsh/profiles/web
fail=0
say() { printf '%-42s %s\n' "$1" "$2"; }

echo "== 配置层 =="
cfg=$(dsh --profile web --dump-config 2>/dev/null | grep -A2 "codearts-auth" || true)
echo "$cfg" | grep -q "name: $NEW_NAME" && say "合成配置行 name" "✓ $NEW_NAME" || { say "合成配置行 name" "✗ 仍是旧名"; fail=1; }
[ -d "$PROFILE/node_modules/$NEW_NAME" ] && say "安装副本" "✓ $NEW_NAME" || { say "安装副本" "✗ 缺 $NEW_NAME"; fail=1; }

echo "== 运行时 =="
code=$(curl -s -o /tmp/jy-ui.html -w '%{http_code}' --max-time 10 http://127.0.0.1:8326/ui)
[ "$code" = "200" ] && say "网关 /ui" "✓ 200（$(wc -c < /tmp/jy-ui.html) 字节）" || { say "网关 /ui" "✗ HTTP $code"; fail=1; }
grep -q "账号中枢" /tmp/jy-ui.html 2>/dev/null && say "界面内容" "✓ 含「账号中枢」" || { say "界面内容" "✗ 页面不对"; fail=1; }

KEY=$(cat /root/.dsh/openai-gateway/api-key 2>/dev/null | head -1)
if [ -n "${KEY:-}" ]; then
  for ep in stats/overview channels settings; do
    c=$(curl -s -o /tmp/jy-$RANDOM.json -w '%{http_code}' --max-time 10 -H "X-Device-Key: $KEY" "http://127.0.0.1:8326/dsh/$ep")
    [ "$c" = "200" ] && say "桥接口 /dsh/$ep" "✓ 200" || { say "桥接口 /dsh/$ep" "✗ HTTP $c"; fail=1; }
  done
else
  say "桥接口" "· 跳过（没找到 api-key 文件）"
fi

echo
if [ "$fail" = "0" ]; then echo "全部通过：新插件 $NEW_NAME 已经在跑。"; else echo "有失败项，先看上面的 ✗，再决定是否回滚。"; fi
exit "$fail"
