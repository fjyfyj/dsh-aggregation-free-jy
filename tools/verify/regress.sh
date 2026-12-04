#!/usr/bin/env bash
# 服务端回归自检：不碰线上安装，用 /tmp/verify-root 的隔离依赖跑。
# 每拆一刀服务端巨型文件后跑一遍，确认模块能加载、网关能起、没有新增死代码。
set -uo pipefail
JY=/root/workspace/dsh-providers-jy
HARNESS=/tmp/verify-root
fail=0
say() { printf '%-46s %s\n' "$1" "$2"; }

if [ ! -d "$HARNESS/node_modules" ]; then
  echo "✗ 隔离依赖目录 $HARNESS 不存在（重启手机会清空 /tmp），请先重建"
  echo "  重建方法见 交接说明.md 末尾"
  exit 2
fi

echo "== 1. 全量语法 =="
n=0; bad=0
while IFS= read -r f; do n=$((n+1)); node --check "$f" >/dev/null 2>&1 || { echo "  ✗ 语法错误 $f"; bad=$((bad+1)); }; done < <(find "$JY/lib" -name '*.js')
[ "$bad" = "0" ] && say "node --check ($n 个 js)" "✓" || { say "node --check ($n 个 js)" "✗ $bad 个失败"; fail=1; }

echo "== 2. 入口模块顶层求值 =="
# 必须把插件复制到隔离根下、按相对路径导入，才能解析到旁边的 @deepseek-ai peer 软链。
rm -rf "$HARNESS/dsh-providers-jy" && cp -a "$JY" "$HARNESS/dsh-providers-jy"
out=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" node --input-type=module -e "
const m = await import('./dsh-providers-jy/lib/index.js');
const exp = Object.keys(m).sort().join(',');
console.log('OK|' + exp);
" 2>&1 | tail -1)
case "$out" in
  OK\|*) say "import lib/index.js" "✓ 导出: ${out#OK|}";;
  *) say "import lib/index.js" "✗ $out"; fail=1;;
esac

echo "== 3. 服务端死代码规模（应与基线 49 行持平）=="
dead=$(node "$JY/tools/verify/dead-code-server.mjs" 2>&1 | head -1)
say "死代码扫描" "$dead"

echo "== 4. 客户端 bundle 回归 =="
cout=$(cd /tmp && timeout 120 node "$JY/tools/verify/load-client.mjs" "$JY/lib/client/jet-hub.js" 2>&1 | tail -1)
[ "$cout" = "RESULT: OK" ] && say "客户端 bundle 求值" "✓" || { say "客户端 bundle 求值" "✗ $cout"; fail=1; }
# 胶囊存在性：apply 必须走到底、conversation.input.right 槽位必须注册。
# 2026-12-04 真机事故：apply 第一行的样式注入一旦抛错，会静默吞掉后面**全部**槽位注册，
# 表现为胶囊和展开面板一起消失，而 bundle 求值本身照样「OK」—— 只有这条能挡住。
capout=$(cd /tmp && timeout 60 node "$JY/tools/verify/capsule-slot.mjs" "$JY/lib/client/jet-hub.js" 2>&1 | tail -1)
case "$capout" in *"✅"*) say "capsule-slot.mjs（输入框胶囊在）" "✓";; *) say "capsule-slot.mjs（输入框胶囊在）" "✗ $capout"; fail=1;; esac
# 自动签到开关的回执：点了必须有提示（用户 2026-12-04）。
canout=$(cd /tmp && timeout 60 node "$JY/tools/verify/capsule-auto-notice.mjs" 2>&1 | tail -1)
case "$canout" in *"✓"*) say "capsule-auto-notice.mjs（开关点了有提示）" "✓";; *) say "capsule-auto-notice.mjs（开关点了有提示）" "✗ $canout"; fail=1;; esac
# 死 CSS：STYLES 里不许再有「选择器中的类名在 JS 区零引用」的规则（1.7.71 已清零）。
cssout=$(timeout 60 node "$JY/tools/verify/dead-css-rules.mjs" "$JY/lib/client/jet-hub.js" 2>&1 | tail -1)
case "$cssout" in
  "RESULT: dead=0 lines=0") say "dead-css-rules.mjs（无死 CSS）" "✓";;
  *) say "dead-css-rules.mjs（无死 CSS）" "✗ $cssout"; fail=1;;
esac
# 死声明：从 apply/inject/name 出发够不到的顶层声明（客户端 bundle 专用，
# 服务端 dead-code-server 对这份 esbuild 产物完全失效）。基线 0。
jsdeclout=$(timeout 60 node "$JY/tools/verify/dead-js-decls.mjs" "$JY/lib/client/jet-hub.js" 2>&1 | tail -1)
case "$jsdeclout" in
  "RESULT: dead=0 lines=0") say "dead-js-decls.mjs（无死声明）" "✓";;
  *) say "dead-js-decls.mjs（无死声明）" "✗ $jsdeclout"; fail=1;;
esac

echo "== 5. 真测能力 / 进度（行为用例）=="
# 前三组只依赖 node 内置模块，直接跑；最后一组起真实网关、要解析 @deepseek-ai peer，
# 故必须在隔离根下、按相对路径导入（与第 2 步同一个副本）。
for t in capability-probe.mjs capability-probe-concurrency.mjs probe-progress.mjs toter-cookie.mjs account-error-render.mjs rate-limit-ui.mjs kv-wrap.mjs claim-inactive-hint.mjs; do
  out=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node "dsh-providers-jy/tools/verify/$t" 2>&1 | tail -1)
  case "$out" in PASS*) say "$t" "✓";; *) say "$t" "✗ $out"; fail=1;; esac
done
eout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/probe-ndjson-e2e.mjs 2>&1 | tail -1)
case "$eout" in PASS*) say "probe-ndjson-e2e.mjs（真实网关）" "✓";; *) say "probe-ndjson-e2e.mjs（真实网关）" "✗ $eout"; fail=1;; esac
# 账号成功通知：持久保留、可手动关闭、刷新不丢。
nout=$(timeout 30 node "$JY/tools/verify/account-notice.mjs" 2>&1 | tail -1)
case "$nout" in *✓*) say "account-notice.mjs（持久成功通知）" "✓";; *) say "account-notice.mjs（持久成功通知）" "✗ $nout"; fail=1;; esac
# 授权完成提示：占位不算成功，凭据落库后明确提示，失败也要说。
lout=$(timeout 30 node "$JY/tools/verify/login-notice.mjs" 2>&1 | tail -1)
case "$lout" in *✓*) say "login-notice.mjs（授权结果提示）" "✓";; *) say "login-notice.mjs（授权结果提示）" "✗ $lout"; fail=1;; esac
# 账号管理前端：多 script 块作用域 / HTML 转义 / 不误报接口失败。
uout=$(timeout 30 node "$JY/tools/verify/transfer-ui.mjs" 2>&1 | tail -1)
case "$uout" in *✓*) say "transfer-ui.mjs（迁移界面）" "✓";; *) say "transfer-ui.mjs（迁移界面）" "✗ $uout"; fail=1;; esac
# 账号迁移：加密包 / 预览 / 跳过 / 覆盖 / 回滚；真实 HTTP 路由另测。
tout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/account-transfer.mjs 2>&1 | tail -1)
case "$tout" in *✓*) say "account-transfer.mjs（账号迁移）" "✓";; *) say "account-transfer.mjs（账号迁移）" "✗ $tout"; fail=1;; esac
thout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/account-transfer-http.mjs 2>&1 | tail -1)
case "$thout" in PASS*) say "account-transfer-http.mjs（迁移路由）" "✓";; *) say "account-transfer-http.mjs（迁移路由）" "✗ $thout"; fail=1;; esac
# 每条链路首字超时：无首字换下一家，出首字后不误切，0 关闭。
ftout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 30 node dsh-providers-jy/tools/verify/first-token-timeout.mjs 2>&1 | tail -1)
case "$ftout" in *✓*) say "first-token-timeout.mjs（首字超时）" "✓";; *) say "first-token-timeout.mjs（首字超时）" "✗ $ftout"; fail=1;; esac
# 每账号首字预算：一个账号超时换下一个账号，全账号失败才换渠道（用户 2026-12-03 要求）。
patout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/per-account-first-token.mjs 2>&1 | tail -1)
case "$patout" in *✓*) say "per-account-first-token.mjs（每账号首字预算）" "✓";; *) say "per-account-first-token.mjs（每账号首字预算）" "✗ $patout"; fail=1;; esac
# 临时故障软降级：只排队尾不剔除，几分钟后自动恢复（用户 2026-12-03 要求）。
tdout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/transient-demotion.mjs 2>&1 | tail -1)
case "$tdout" in *✓*) say "transient-demotion.mjs（临时故障软降级）" "✓";; *) say "transient-demotion.mjs（临时故障软降级）" "✗ $tdout"; fail=1;; esac
# 适配器公共基类：四个纯委托方法不许再抄回各家（用户 2026-12-04 要求化简）。
abc=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/adapter-base-class.mjs 2>&1 | tail -1)
case "$abc" in *✓*) say "adapter-base-class.mjs（适配器基类）" "✓";; *) say "adapter-base-class.mjs（适配器基类）" "✗ $abc"; fail=1;; esac
# 「额度用尽」的冻结必须在余额恢复后自己消失（用户 2026-12-04 报障）。
qfsout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/quota-freeze-selfheal.mjs 2>&1 | tail -1)
case "$qfsout" in *✓*) say "quota-freeze-selfheal.mjs（额度冻结自愈）" "✓";; *) say "quota-freeze-selfheal.mjs（额度冻结自愈）" "✗ $qfsout"; fail=1;; esac
# 收敛后的共享判据不许再分叉（parseCredential 七合一 / 余额求和单实现）。
shout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/shared-helpers.mjs 2>&1 | tail -1)
case "$shout" in *✓*) say "shared-helpers.mjs（共享判据不分叉）" "✓";; *) say "shared-helpers.mjs（共享判据不分叉）" "✗ $shout"; fail=1;; esac
# OpenAI 兼容层四件套迁移：与改前的内联实现逐条对拍（含 image_url 透传的刻意差异）。
eqout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/compat-equivalence.mjs 2>&1 | tail -1)
case "$eqout" in *✓*) say "compat-equivalence.mjs（兼容层对拍）" "✓";; *) say "compat-equivalence.mjs（兼容层对拍）" "✗ $eqout"; fail=1;; esac
# 本地 OAuth 回调服务器的共用件：随机端口绑定与失败文案逐字不变。
lsout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/local-server-helpers.mjs 2>&1 | tail -1)
case "$lsout" in *✓*) say "local-server-helpers.mjs（本地回调服务器）" "✓";; *) say "local-server-helpers.mjs（本地回调服务器）" "✗ $lsout"; fail=1;; esac
# 死 CSS 分析器的选择器提取：前导注释里的类名不得牵连规则（2026-12-04 占位胶囊被误删）。
csout=$(timeout 60 node "$JY/tools/verify/css-selector-vs-comment.mjs" 2>&1 | tail -1)
case "$csout" in *✓*) say "css-selector-vs-comment.mjs（注释不牵连规则）" "✓";; *) say "css-selector-vs-comment.mjs（注释不牵连规则）" "✗ $csout"; fail=1;; esac
# 聚合占位胶囊：必须比真胶囊矮、文案必须短（用户 2026-12-04 报障「把输入框顶上来了」）。
pcout=$(timeout 60 node "$JY/tools/verify/pending-chip.mjs" 2>&1 | tail -1)
case "$pcout" in *✓*) say "pending-chip.mjs（占位胶囊不顶输入框）" "✓";; *) say "pending-chip.mjs（占位胶囊不顶输入框）" "✗ $pcout"; fail=1;; esac
# 账号状态标签必须说真话：额度尽 ≠ 限流、0 余额 ≠ 账号坏（用户 2026-12-03 报障）。
aslout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/account-state-labels.mjs 2>&1 | tail -1)
case "$aslout" in *✓*) say "account-state-labels.mjs（状态标签说真话）" "✓";; *) say "account-state-labels.mjs（状态标签说真话）" "✗ $aslout"; fail=1;; esac
# 面板余额必须跟着上游走，不能「重启才变」（用户 2026-12-03 报障）。
pbfout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/panel-balance-fresh.mjs 2>&1 | tail -1)
case "$pbfout" in *✓*) say "panel-balance-fresh.mjs（面板余额保鲜）" "✓";; *) say "panel-balance-fresh.mjs（面板余额保鲜）" "✗ $pbfout"; fail=1;; esac
# 「查不到余额」与「额度确认用尽」必须说清是哪一种（用户 2026-12-03 报障）。
urout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/unusable-reason.mjs 2>&1 | tail -1)
case "$urout" in *✓*) say "unusable-reason.mjs（查不到 vs 用尽）" "✓";; *) say "unusable-reason.mjs（查不到 vs 用尽）" "✗ $urout"; fail=1;; esac
qnout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 30 node dsh-providers-jy/tools/verify/quota-notice.mjs 2>&1 | tail -1)
case "$qnout" in *✓*) say "quota-notice.mjs（额度文案改道）" "✓";; *) say "quota-notice.mjs（额度文案改道）" "✗ $qnout"; fail=1;; esac
eaout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 30 node dsh-providers-jy/tools/verify/empty-answer.mjs 2>&1 | tail -1)
rvout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 40 node dsh-providers-jy/tools/verify/route-advanced.mjs 2>&1 | tail -1)
case "$rvout" in *✓*) say "route-advanced.mjs（高级模式）" "✓";; *) say "route-advanced.mjs（高级模式）" "✗ $rvout"; fail=1;; esac
case "$eaout" in *✓*) say "empty-answer.mjs（空回答改道）" "✓";; *) say "empty-answer.mjs（空回答改道）" "✗ $eaout"; fail=1;; esac
# 聚合派发：要解析 @deepseek-ai/dsh-llm（LlmError），同样在隔离根下跑。
aout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/aggregate-dispatch.mjs 2>&1 | tail -1)
case "$aout" in PASS*) say "aggregate-dispatch.mjs（聚合派发）" "✓";; *) say "aggregate-dispatch.mjs（聚合派发）" "✗ $aout"; fail=1;; esac
# 零输出改道：上游 finish=length + 正文空 ⇒ 换下一候选（而不是给用户空回复）。
zout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/zero-output-failover.mjs 2>&1 | tail -1)
case "$zout" in *✓*) say "zero-output-failover.mjs（零输出改道）" "✓";; *) say "zero-output-failover.mjs（零输出改道）" "✗ $zout"; fail=1;; esac
# 续写改道：已吐正文后失败 ⇒ 把草稿交给下一候选接着写（不中断任务）。
cout2=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/continuation-failover.mjs 2>&1 | tail -1)
case "$cout2" in *✓*) say "continuation-failover.mjs（续写改道）" "✓";; *) say "continuation-failover.mjs（续写改道）" "✗ $cout2"; fail=1;; esac
# 模型参数覆盖 → 聚合派生缓存联动（改参数后窗口交集必须重算）。
oout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/override-invalidation.mjs 2>&1 | tail -1)
case "$oout" in PASS*) say "override-invalidation.mjs（参数→缓存联动）" "✓";; *) say "override-invalidation.mjs（参数→缓存联动）" "✗ $oout"; fail=1;; esac
# 多账号冷却隔离（一个号坏不拖累同渠道其它号）。
aout2=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/account-cooldown-isolation.mjs 2>&1 | tail -1)
case "$aout2" in PASS*) say "account-cooldown-isolation.mjs（多账号冷却隔离）" "✓";; *) say "account-cooldown-isolation.mjs（多账号冷却隔离）" "✗ $aout2"; fail=1;; esac
# 浣熊临期折算（账单 expire_at）。
rcx=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/raccoon-expiry.mjs 2>&1 | tail -1)
case "$rcx" in PASS*) say "raccoon-expiry.mjs（浣熊临期）" "✓";; *) say "raccoon-expiry.mjs（浣熊临期）" "✗ $rcx"; fail=1;; esac
# 「只用临期额度」开关。
expr=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/expiry-only.mjs 2>&1 | tail -1)
case "$expr" in PASS*) say "expiry-only.mjs（只用临期）" "✓";; *) say "expiry-only.mjs（只用临期）" "✗ $expr"; fail=1;; esac
mrout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/mixed-reject-reasons.mjs 2>&1 | tail -1)
case "$mrout" in *✓*) say "mixed-reject-reasons.mjs（候选全空说真话）" "✓";; *) say "mixed-reject-reasons.mjs（候选全空说真话）" "✗ $mrout"; fail=1;; esac
# 路由链路轮转（round-robin / fallback）。
rout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/round-robin.mjs 2>&1 | tail -1)
case "$rout" in PASS*) say "round-robin.mjs（轮转策略）" "✓";; *) say "round-robin.mjs（轮转策略）" "✗ $rout"; fail=1;; esac
# 小力孩登录态兜底推理（空 apiKey 不再被剔出池）。
xout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/xlh-token-fallback.mjs 2>&1 | tail -1)
case "$xout" in PASS*) say "xlh-token-fallback.mjs（小力孩登录兜底）" "✓";; *) say "xlh-token-fallback.mjs（小力孩登录兜底）" "✗ $xout"; fail=1;; esac
xcd=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/xlh-cooldown.mjs 2>&1 | tail -1)
case "$xcd" in *✓*) say "xlh-cooldown.mjs（小力孩报错冻结）" "✓";; *) say "xlh-cooldown.mjs（小力孩报错冻结）" "✗ $xcd"; fail=1;; esac
# 目录缓存：适配器继承 LlmAdapter，同样要在隔离根下跑。
cout2=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/catalog-cache.mjs 2>&1 | tail -1)
case "$cout2" in PASS*) say "catalog-cache.mjs（目录缓存）" "✓";; *) say "catalog-cache.mjs（目录缓存）" "✗ $cout2"; fail=1;; esac
# 肖恩/小力孩工具调用透传：body 必须含 OpenAI function 信封，工具调用帧可被消费。
ttout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/toter-tools.mjs 2>&1 | tail -1)
case "$ttout" in PASS*) say "toter-tools.mjs（工具透传）" "✓";; *) say "toter-tools.mjs（工具透传）" "✗ $ttout"; fail=1;; esac
tcac=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/toter-cache.mjs 2>&1 | tail -1)
case "$tcac" in *✓*) say "toter-cache.mjs（肖恩吃共享读数）" "✓";; *) say "toter-cache.mjs（肖恩吃共享读数）" "✗ $tcac"; fail=1;; esac
tsord=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/toter-slot-order.mjs 2>&1 | tail -1)
case "$tsord" in *✓*) say "toter-slot-order.mjs（肖恩选号顺序）" "✓";; *) say "toter-slot-order.mjs（肖恩选号顺序）" "✗ $tsord"; fail=1;; esac
# 肖恩余额折算：真实剩余 = permanentQuota，单桶「剩余」，到期当日（用户 2026-12-04 定案）。
tbleft=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/toter-balance-left.mjs 2>&1 | tail -1)
case "$tbleft" in *✓*) say "toter-balance-left.mjs（肖恩余额=永久额度）" "✓";; *) say "toter-balance-left.mjs（肖恩余额=永久额度）" "✗ $tbleft"; fail=1;; esac
# 肖恩的开卡广告必须被拦住（200 + 广告 ≠ 正常回答）。
tadb=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/toter-ad-block.mjs 2>&1 | tail -1)
case "$tadb" in *✓*) say "toter-ad-block.mjs（广告被拦住）" "✓";; *) say "toter-ad-block.mjs（广告被拦住）" "✗ $tadb"; fail=1;; esac
# 凭据判据收紧后不得出现「裸访问 .access_token」⇒ TypeError 被吞成拉取失败。
cguard=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/credential-guard.mjs 2>&1 | tail -1)
case "$cguard" in *✓*) say "credential-guard.mjs（凭据守卫）" "✓";; *) say "credential-guard.mjs（凭据守卫）" "✗ $cguard"; fail=1;; esac
tecred=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/trae-empty-cred.mjs 2>&1 | tail -1)
case "$tecred" in *✓*) say "trae-empty-cred.mjs（Trae 空凭据早退）" "✓";; *) say "trae-empty-cred.mjs（Trae 空凭据早退）" "✗ $tecred"; fail=1;; esac
# 已安装副本必须与仓库逐文件一致（2026-12-05 漏同步导致插件整个消失）。
# ⚠️ 这项测的是**装上去的那份**，不是仓库副本 —— 其余用例都发现不了这类事故。
psync=$(timeout 60 node "$JY/tools/verify/profile-sync.mjs" 2>&1 | tail -1)
case "$psync" in *✓*|*⊘*) say "profile-sync.mjs（已安装副本同步）" "✓";; *) say "profile-sync.mjs（已安装副本同步）" "✗ $psync"; fail=1;; esac
# Qoder 排队：先换号别死等 / 默认 visible 不静默 / 上限 3 分钟（用户 2026-12-05 报障）。
qqrot=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/qoder-queue-rotate.mjs 2>&1 | tail -1)
case "$qqrot" in *✓*) say "qoder-queue-rotate.mjs（排队换号）" "✓";; *) say "qoder-queue-rotate.mjs（排队换号）" "✗ $qqrot"; fail=1;; esac
tcd=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/toter-cooldown.mjs 2>&1 | tail -1)
case "$tcd" in *✓*) say "toter-cooldown.mjs（肖恩报错冻结）" "✓";; *) say "toter-cooldown.mjs（肖恩报错冻结）" "✗ $tcd"; fail=1;; esac
qnad=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/quota-notice-ad.mjs 2>&1 | tail -1)
case "$qnad" in *✓*) say "quota-notice-ad.mjs（额度广告识别）" "✓";; *) say "quota-notice-ad.mjs（额度广告识别）" "✗ $qnad"; fail=1;; esac
# 签到判定（workbuddy 国际版 10001 = 活动未开启，不是已签到）。credits.js 链上 import 了 buddy.js，故在隔离根下跑。
wout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" timeout 60 node dsh-providers-jy/tools/verify/workbuddy-inactive.mjs 2>&1 | tail -1)
case "$wout" in PASS*) say "workbuddy-inactive.mjs（活动未开启）" "✓";; *) say "workbuddy-inactive.mjs（活动未开启）" "✗ $wout"; fail=1;; esac
# 2026-12-02 bug 清单修复：Kimi 组（账号/签到/UI）与 lead（account-pool）用 VM 隔离，不需隔离根依赖。
krout=$(cd "$JY" && timeout 60 node --experimental-vm-modules tools/verify/fixer-kimi-regress.mjs 2>&1 | tail -1)
case "$krout" in *"全部通过"*|*✓*) say "fixer-kimi-regress.mjs（账号/签到/UI）" "✓";; *) say "fixer-kimi-regress.mjs（账号/签到/UI）" "✗ $krout"; fail=1;; esac
lout=$(cd "$JY" && timeout 60 node tools/verify/lead-account-pool.mjs 2>&1 | tail -1)
case "$lout" in *✓*) say "lead-account-pool.mjs（封禁/标记清理）" "✓";; *) say "lead-account-pool.mjs（封禁/标记清理）" "✗ $lout"; fail=1;; esac
g3out=$(cd "$JY" && timeout 120 node --experimental-vm-modules tools/verify/fixer-glm3-regress.mjs 2>&1 | tail -1)
case "$g3out" in *"16/16"*) say "fixer-glm3-regress.mjs（网关/SSE 16 组）" "✓";; *) say "fixer-glm3-regress.mjs（网关/SSE 16 组）" "✗ $g3out"; fail=1;; esac
alog=$(cd /tmp && timeout 120 node "$JY/tools/verify/apply-probe.mjs" "$JY/lib/client/jet-hub.js" 2>&1 | grep '指纹' | sed 's/.*指纹: //')
base=$(grep '指纹' "$JY/tools/verify/baseline/apply-log.v1.5.0.txt" 2>/dev/null | sed 's/.*指纹: //' || echo ebcdce2d4d43acec)
[ -z "$base" ] && base=ebcdce2d4d43acec
[ "$alog" = "$base" ] && say "apply 行为指纹" "✓ $alog" || { say "apply 行为指纹" "✗ $alog (期望 $base)"; fail=1; }

echo
[ "$fail" = "0" ] && echo "全部通过。" || echo "有失败项，先别提交，检查上面 ✗。"
exit "$fail"
