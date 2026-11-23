#!/usr/bin/env bash
# 回滚：把 web profile 的插件配置恢复到切换前的回滚点。
# 用法：./rollback.sh /root/workspace/_backups/20261123-141500_切换前的profile
set -euo pipefail
RBK="${1:?用法: ./rollback.sh <回滚点目录>}"
PROFILE=/root/.dsh/profiles/web
[ -f "$RBK/package.json" ] || { echo "回滚点里没有 package.json: $RBK" >&2; exit 1; }
[ -f "$RBK/cordis.patch.yml" ] || { echo "回滚点里没有 cordis.patch.yml" >&2; exit 1; }
[ -f "$RBK/pnpm-lock.yaml" ] || { echo "回滚点里没有 pnpm-lock.yaml" >&2; exit 1; }

cp -a "$RBK/package.json" "$PROFILE/package.json"
cp -a "$RBK/cordis.patch.yml" "$PROFILE/cordis.patch.yml"
cp -a "$RBK/pnpm-lock.yaml" "$PROFILE/pnpm-lock.yaml"
dsh plugin --profile web install 2>&1 | tail -10
echo "--- 校验 ---"
ls -d "$PROFILE/node_modules/dsh-providers-fjy" >/dev/null 2>&1 && echo "旧包已恢复" || echo "⚠ 旧包未恢复，检查上面 pnpm 输出"
dsh --profile web --dump-config 2>/dev/null | grep -A2 "codearts-auth" || true
echo "回滚完成。完全重启 DSH App 后生效。"
