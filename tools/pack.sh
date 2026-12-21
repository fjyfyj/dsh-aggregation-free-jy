#!/usr/bin/env bash
# 打发布包（用户 2026-12-10 报障：插件包内存从 1.9.3 起莫名变大）。
#
# ## 为什么有脚本而不是手敲 tar
#
# 2026-12-08（1.9.3）起我用 `tar` 手动打包，**把整个仓库都塞了进去** ——
# 包括 `tools/`（105 个校验脚本，解压 2.2MB）。
# 包体积 4.31MB → 4.91MB（+597KB），而 `package.json` 的 `files` 白名单
# 本来就不含 `tools` —— 手动 tar **绕过了白名单**。
#
# ⇒ 统一走这里，排除项写死，不再靠记性。
#
# 用法：tools/pack.sh [输出目录]
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="$(node -p "require('$REPO/package.json').version")"
OUT_DIR="${1:-/sdcard/Download/DSH-Go}"
OUT="$OUT_DIR/dsh-aggregation-free-jy-$VERSION.tgz"

mkdir -p "$OUT_DIR"

# ⚠️ 排除项：
#   node_modules / .git  —— 依赖与历史，装机时由 pnpm 解析
#   tools                —— **开发用**（校验脚本 + 切换/回滚脚本），安装后不加载
#                           （`lib/` 里零引用，已核对）
#   *.tgz                —— 别把旧包套娃打进去
#   ⚠️ docs **必须进包**（2026-12-17）：locale 的 `meta.detail` 指向
#      `docs/DETAIL.zh.md` / `docs/DETAIL.md`，打包时排除 docs 会让插件详情页
#      直接报「详细声明无效」（detail 文件不存在）。docs 共 84KB，可接受。
#   ⚠️ `CHANGELOG.md`（2026-12-21）：417KB 变更记录，占包体积约 9%，与插件运行
#      毫无关系（没有任何代码/闸门读它；它在 GitHub 上照样能看）。
#      `package.json` 的 files 白名单已经不含它 —— 但本脚本是**手写 tar**，
#      不走 npm 白名单，所以这里必须显式 --exclude 才真的不进包。
tar -czf "$OUT" \
    --exclude='node_modules' \
    --exclude='.git' \
    --exclude='*.tgz' \
    --exclude='tools' \
    --exclude='CHANGELOG.md' \
    --exclude='.DS_Store' \
    -C "$(dirname "$REPO")" "$(basename "$REPO")" \
    --transform "s,^$(basename "$REPO"),package,"

echo "已打包: $OUT"
echo "版本:   $VERSION"
echo "大小:   $(stat -c%s "$OUT") 字节（$(du -h "$OUT" | cut -f1)）"
echo "md5:    $(md5sum "$OUT" | cut -d' ' -f1)"
