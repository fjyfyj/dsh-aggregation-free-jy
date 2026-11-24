#!/usr/bin/env bash
# 把 web profile 的插件从旧包名 dsh-providers-fjy 切到 dsh-providers-jy（目录直连，便于改完即生效）。
# ⚠️ 必须「切换完立刻重启 App」：切换过程中会把旧包从 node_modules 里摘掉，
#    而正在跑的实例把旧代码留在内存里，中间态越久越容易踩到懒加载失败。
# 用法：./switch-to-jy.sh [--dry]
set -euo pipefail
NEW_DIR=/root/workspace/dsh-providers-jy
PROFILE=/root/.dsh/profiles/web
OLD_NAME=dsh-providers-fjy
NEW_NAME=dsh-providers-jy
DRY=0
[ "${1:-}" = "--dry" ] && DRY=1

fail() { echo "✗ $*" >&2; exit 1; }

echo "== 预检 =="
[ -f "$NEW_DIR/package.json" ] || fail "新插件目录不存在: $NEW_DIR"
python3 - "$NEW_DIR/package.json" "$NEW_NAME" <<'PY' || exit 1
import json, sys
d = json.load(open(sys.argv[1]))
ok = d['name'] == sys.argv[2] and d['main'] == 'lib/index.js'
print(('✓' if ok else '✗'), 'package.json:', d['name'], d['version'], '| main', d['main'])
raise SystemExit(0 if ok else 1)
PY
grep -q "name: '$NEW_NAME'" "$NEW_DIR/cordis.patch.yml" || fail "cordis.patch.yml 的 name 不是 $NEW_NAME"
grep -q 'dsh-providers-jy' "$NEW_DIR/lib/client/jet-hub.js" || fail "客户端 bundle 未改名"
node --check "$NEW_DIR/lib/index.js" || fail "入口语法错误"
grep -q "\"$OLD_NAME\"" "$PROFILE/package.json" || fail "profile 里已经没有 $OLD_NAME，先确认现状"
echo "✓ 新包自检通过"
lsof -i :8326 >/dev/null 2>&1 && echo "· 提示：8326 当前被占用（线上实例在跑，正常）"

STAMP=$(date +%Y%m%d-%H%M%S)
RBK="/root/workspace/_backups/${STAMP}_切换前的profile"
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
deps.pop(old)
deps[new] = f'file:{newdir}'
d['dependencies'] = collections.OrderedDict(sorted(deps.items()))
bundles = d['dsh']['profile']['bundles']
bundles[bundles.index(old)] = new
json.dump(d, open(p, 'w'), ensure_ascii=False, indent=2)
open(p, 'a').write('\n')
q = f'{profile}/cordis.patch.yml'
s = open(q).read()
s2, n = re.subn(r"(- id: codearts-auth\n  name: )'?" + re.escape(old) + r"'?", r"\1'" + new + "'", s)
assert n == 1, f'patch 里匹配到 {n} 处，手工检查'
open(q, 'w').write(s2)
print('✓ package.json / cordis.patch.yml 已改写')
PY

echo "== pnpm install（装新包、摘旧包）=="
dsh plugin --profile web install 2>&1 | tail -12

echo "== 校验 =="
[ -d "$PROFILE/node_modules/$NEW_NAME" ] && echo "✓ 新包已安装" || echo "✗ 新包没装上"
[ -d "$PROFILE/node_modules/$OLD_NAME" ] && echo "⚠ 旧包仍在" || echo "✓ 旧包已移除"
dsh --profile web --dump-config 2>/dev/null | grep -A2 "codearts-auth" || true
echo
echo "现在完全重启 DSH App（不是刷新网页），然后跑："
echo "  $NEW_DIR/tools/verify-post-switch.sh"
echo "出问题回滚："
echo "  $NEW_DIR/tools/rollback.sh $RBK"
