#!/usr/bin/env bash
# 回滚方案 B：把 1.3.0 改过的文件恢复到切换前。
# 用法：./rollback-1.3.0.sh /root/workspace/_backups/<时间戳>_1.3.0切换前
set -euo pipefail
RBK="${1:?用法: ./rollback-1.3.0.sh <回滚点目录>}"
INST=/root/.dsh/profiles/web/node_modules/dsh-providers-jy
[ -d "$RBK/files" ] || { echo "回滚点不对: $RBK" >&2; exit 1; }
echo "从 $RBK 回滚"
while IFS= read -r f; do
  rel="${f#$RBK/files/}"
  mkdir -p "$INST/$(dirname "$rel")"
  cp -a "$f" "$INST/$rel"
  chmod 644 "$INST/$rel"
  echo "  ✓ $rel"
done < <(find "$RBK/files" -type f)
node --check "$INST/lib/index.js" && echo "语法 OK"
echo "回滚完成（这些文件是硬链共享的话工作区也会跟着回退）。重启 App 生效。"
