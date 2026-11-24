#!/usr/bin/env bash
# 回滚：把 web profile 插件从 dsh-aggregation-free-jy 恢复到切换前。
set -euo pipefail
RBK="${1:?用法: ./rollback-aggregation.sh <回滚点目录>}"
PROFILE=/root/.dsh/profiles/web
[ -f "$RBK/package.json" ] || { echo "回滚点不对" >&2; exit 1; }
cp -a "$RBK/package.json" "$PROFILE/package.json"
cp -a "$RBK/cordis.patch.yml" "$PROFILE/cordis.patch.yml"
cp -a "$RBK/pnpm-lock.yaml" "$PROFILE/pnpm-lock.yaml"
dsh plugin --profile web install 2>&1 | tail -10
echo "=== 校验 ==="
dsh --profile web --dump-config 2>/dev/null | grep -A2 "codearts-auth" || true
echo "回滚完成。重启 App 生效。"
