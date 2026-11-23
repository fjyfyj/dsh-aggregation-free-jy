#!/usr/bin/env bash
# 把 web profile 的插件从旧包名 dsh-providers-fjy 切到 dsh-providers-jy（目录直连，便于改完即生效）。
# 需要 App 重启才生效。回滚：./rollback.sh <本次打印的回滚点目录>
set -euo pipefail
NEW_DIR=/root/workspace/dsh-providers-jy
PROFILE=/root/.dsh/profiles/web
STAMP=$(date +%Y%m%d-%H%M%S)
RBK="/root/workspace/_backups/${STAMP}_切换前的profile"
OLD_NAME=dsh-providers-fjy
NEW_NAME=dsh-providers-jy

[ -f "$NEW_DIR/package.json" ] || { echo "新插件目录不存在: $NEW_DIR" >&2; exit 1; }
grep -q "\"name\": \"$NEW_NAME\"" "$NEW_DIR/package.json" || { echo "新目录包名不对" >&2; exit 1; }

mkdir -p "$RBK"
cp -a "$PROFILE/package.json" "$PROFILE/cordis.patch.yml" "$PROFILE/pnpm-lock.yaml" "$RBK"/
echo "回滚点: $RBK"

python3 - "$PROFILE" "$OLD_NAME" "$NEW_NAME" "$NEW_DIR" <<'PY'
import json, re, sys, collections
profile, old, new, newdir = sys.argv[1:5]
# 1) profile/package.json：依赖键 + bundles 条目
p = f'{profile}/package.json'
d = json.load(open(p), object_pairs_hook=collections.OrderedDict)
deps = d['dependencies']
assert old in deps, f'{p} 里没有 {old}'
value = deps.pop(old)
deps[new] = f'file:{newdir}'
d['dependencies'] = collections.OrderedDict(sorted(deps.items()))
bundles = d['dsh']['profile']['bundles']
assert old in bundles, 'bundles 里没有旧包名'
bundles[bundles.index(old)] = new
json.dump(d, open(p, 'w'), ensure_ascii=False, indent=2)
open(p, 'a').write('\n')
# 2) 合成 patch：行锚点 id 不动，只改 name
q = f'{profile}/cordis.patch.yml'
s = open(q).read()
pat = re.compile(r"(- id: codearts-auth\n  name: )'?" + re.escape(old) + r"'?")
s2, n = pat.subn(r"\1'" + new + "'", s)
assert n == 1, f'patch 里匹配到 {n} 处，手工检查'
open(q, 'w').write(s2)
print('package.json 与 cordis.patch.yml 已改写')
PY

echo "--- pnpm install（会装新包、清掉旧包）---"
dsh plugin --profile web install 2>&1 | tail -15

echo "--- 校验 ---"
ls -d "$PROFILE/node_modules/$NEW_NAME" >/dev/null && echo "新包已安装: $NEW_NAME"
[ -d "$PROFILE/node_modules/$OLD_NAME" ] && echo "⚠ 旧包仍在 node_modules: $OLD_NAME" || echo "旧包已移除"
dsh --profile web --dump-config 2>/dev/null | grep -A2 "codearts-auth" || true
echo
echo "完成。现在完全重启 DSH App（不是刷新页面），新包才会生效。"
echo "回滚: $NEW_DIR/tools/rollback.sh $RBK"
