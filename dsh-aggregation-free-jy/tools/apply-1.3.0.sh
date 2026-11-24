#!/usr/bin/env bash
# 把方案 B（1.3.0）同步到线上安装副本。用户回来后、在线时执行。
# 只覆盖方案B改过的 4 个文件；不动任何配置/补丁/注册链；自动留回滚点。
set -euo pipefail
SRC=/root/workspace/dsh-providers-jy
INST=/root/.dsh/profiles/web/node_modules/dsh-providers-jy
FILES=(lib/index.js lib/openai-gateway/server.js lib/ui/zhishu.html package.json CHANGELOG.md)
STAMP=$(date +%Y%m%d-%H%M%S)
RBK="/root/workspace/_backups/${STAMP}_1.3.0切换前"
fail(){ echo "✗ $*" >&2; exit 1; }

echo "== 预检 =="
[ -f "$SRC/lib/openai-gateway/server.js" ] || fail "工作区不完整"
grep -q "channels/skeleton" "$SRC/lib/openai-gateway/server.js" || fail "工作区不是方案B"
grep -q "channels/skeleton" "$SRC/lib/ui/zhishu.html" || fail "前端未含两段加载"
node -p "require('$SRC/package.json').version" | grep -q 1.3.0 || fail "工作区版本不是 1.3.0"
echo "✓ 工作区方案B 1.3.0 就绪"
echo "当前线上版本: $(node -p "require('$INST/package.json').version")"

mkdir -p "$RBK/files"
for f in "${FILES[@]}"; do
  mkdir -p "$RBK/files/$(dirname "$f")"
  cp -a "$INST/$f" "$RBK/files/$f"
done
echo "回滚点: $RBK"

echo "== 同步 4+1 个文件 =="
for f in "${FILES[@]}"; do
  cp "$SRC/$f" "$INST/$f"
  chmod 644 "$INST/$f"
  echo "  ✓ $f"
done

echo "== 校验 =="
node --check "$INST/lib/index.js" && node --check "$INST/lib/openai-gateway/server.js" && echo "✓ 后端语法"
grep -q "channels/skeleton" "$INST/lib/openai-gateway/server.js" && echo "✓ skeleton 路由已上线"
node -p "require('$INST/package.json').version"
echo
echo "现在完全重启 DSH App（不是刷新网页），然后跑："
echo "  $SRC/tools/verify-post-switch.sh   # 基础自检"
echo "  再点开账号中枢看是否秒开、模型随后补齐"
echo
echo "回滚（重启后生效）:"
echo "  $SRC/tools/rollback-1.3.0.sh $RBK"
