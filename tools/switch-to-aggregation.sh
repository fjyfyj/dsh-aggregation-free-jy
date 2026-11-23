#!/usr/bin/env bash
# 把 web profile 插件从 dsh-providers-jy 切到 dsh-aggregation-free-jy（含界面品牌 JY First!）。
# 目录路径仍是 /root/workspace/dsh-providers-jy，只是包名/安装键换新。
# ⚠️ 切换完必须立刻重启 App（客户端 bundle + patch 都变了）。
# 用法：./switch-to-aggregation.sh [--dry]
set -euo pipefail
NEW_DIR=/root/workspace/dsh-providers-jy
PROFILE=/root/.dsh/profiles/web
OLD_NAME=dsh-providers-jy
NEW_NAME=dsh-aggregation-free-jy
DRY=0
[ "${1:-}" = "--dry" ] && DRY=1

fail() { echo "✗ $*" >&2; exit 1; }

echo "== 预检 =="
[ -f "$NEW_DIR/package.json" ] || fail "插件目录不存在: $NEW_DIR"
python3 - "$NEW_DIR/package.json" "$NEW_NAME" <<'PY' || exit 1
import json, sys
d = json.load(open(sys.argv[1]))
ok = d['name'] == sys.argv[2] and d['main'] == 'lib/index.js'
print(('✓' if ok else '✗'), 'package.json:', d['name'], d['version'], '| main', d['main'])
raise SystemExit(0 if ok else 1)
PY
grep -q "name: '$NEW_NAME'" "$NEW_DIR/cordis.patch.yml" || fail "cordis.patch.yml name 不对"
grep -q 'dsh-aggregation-free-jy' "$NEW_DIR/lib/client/jet-hub.js" || fail "客户端 bundle 未改名"
grep -q '"title": "JY First!"' "$NEW_DIR/locale/zh.json" || fail "locale 标题未改"
node --check "$NEW_DIR/lib/index.js" || fail "入口语法错误"
grep -q "\"$OLD_NAME\"" "$PROFILE/package.json" || fail "profile 里没有 $OLD_NAME，先确认现状"
echo "✓ 插件自检通过（包名/显示名/语法）"

STAMP=$(date +%Y%m%d-%H%M%S)
RBK="/root/workspace/_backups/${STAMP}_切到aggregation前"
mkdir -p "$RBK"
cp -a "$PROFILE/package.json" "$PROFILE/cordis.patch.yml" "$PROFILE/pnpm-lock.yaml" "$RBK"/
echo "== 回滚点 ==  $RBK"
if [ "$DRY" = "1" ]; then echo "（--dry：到此为止，未改动任何文件）"; exit 0; fi

python3 - "$PROFILE" "$OLD_NAME" "$NEW_NAME" "$NEW_DIR" <<'PY'
import json, re, sys, collections
profile, old, new, newdir = sys.argv[1:5]
p = f'{profile}/package.json'
d = json.load(open(p), object_pairs_hook=collections.OrderedDict)
deps = d['dependencies']
assert old in deps, '依赖键里没有旧名'
deps.pop(old)
deps[new] = f'file:{newdir}'
d['dependencies'] = collections.OrderedDict(sorted(deps.items()))
bundles = d['dsh']['profile']['bundles']
assert old in bundles, 'bundles 里没有旧名'
bundles[bundles.index(old)] = new
json.dump(d, open(p, 'w'), ensure_ascii=False, indent=2)
open(p, 'a').write('\n')
q = f'{profile}/cordis.patch.yml'
s = open(q).read()
s2, n = re.subn(r"(- id: codearts-auth\n  name: )'?" + re.escape(old) + r"'?", r"\1'" + new + "'", s)
assert n == 1, f'patch 匹配 {n} 处'
open(q, 'w').write(s2)
print('✓ profile 配置已改写')
PY

echo "== pnpm install（装新包、摘旧包）=="
dsh plugin --profile web install 2>&1 | tail -12

echo "== 校验 =="
[ -d "$PROFILE/node_modules/$NEW_NAME" ] && echo "✓ 新包已安装" || echo "✗ 新包没装上"
[ -d "$PROFILE/node_modules/$OLD_NAME" ] && echo "⚠ 旧包仍在" || echo "✓ 旧包已移除"
dsh --profile web --dump-config 2>/dev/null | grep -A2 "codearts-auth" || true
echo
echo "现在完全重启 DSH App（不是刷新网页），回来跑："
echo "  $NEW_DIR/tools/verify-aggregation.sh"
echo "回滚（重启后生效）:"
echo "  $NEW_DIR/tools/rollback-aggregation.sh $RBK"
