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

# ⚠️⚠️ **每个闸门都用一个一次性写入根**（真实缺陷，2026-12-08 自查发现）。
#
# 背景：派发时间线改成落盘后，18 个闸门都直接 `new AggregateAdapter(...)`，
# 而它们全在 `$HARNESS` 下共享同一个 `DSH_HOME`。实测后果：
#
#   用户诊断面板里 12 轮派发，其中 9 轮是 `combo:x`（测试造的假链路），
#   还夹着一条 `Cannot read properties of undefined (reading 'replayState')`
#   —— 那是「删掉 source 做反向验证」时留下的，被当成真实故障显示给用户。
#
# 治本有两处（本脚本只做第二处）：
#   ① 构造器默认**纯内存**，落盘路径只由装配层显式注入（已改 `aggregate-adapter.js`）；
#   ② 闸门运行环境的 `DSH_HOME` 必须是一次性目录 —— 这样哪怕以后有新的落盘点，
#      也写不进用户的真实 home。
#
# 做法：每个闸门的调用点**显式**带上这份一次性目录（不做 `export`！
# 有些闸门（`fixer-kimi` / `lead-account-pool` / `channels-tdz`）在 `cd "$JY"` 下跑、
# 自己会建临时 state 目录，`export` 出去会把它们的落点也改写 ⇒ 实测 ENOENT）。
RUN_STATE_DIR="$HARNESS/.dsh-run"
reset_run_home() { rm -rf "$RUN_STATE_DIR"; mkdir -p "$RUN_STATE_DIR"; }
reset_run_home

echo "== 1. 全量语法 =="
n=0; bad=0
while IFS= read -r f; do n=$((n+1)); node --check "$f" >/dev/null 2>&1 || { echo "  ✗ 语法错误 $f"; bad=$((bad+1)); }; done < <(find "$JY/lib" -name '*.js')
[ "$bad" = "0" ] && say "node --check ($n 个 js)" "✓" || { say "node --check ($n 个 js)" "✗ $bad 个失败"; fail=1; }

echo "== 2. 入口模块顶层求值 =="
# 必须把插件复制到隔离根下、按相对路径导入，才能解析到旁边的 @deepseek-ai peer 软链。
rm -rf "$HARNESS/dsh-providers-jy" && cp -a "$JY" "$HARNESS/dsh-providers-jy"
out=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" node --input-type=module -e "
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
# 胶囊「刷新」必须同时刷折叠态数字（用户 2026-12-19 报障：面板刷新了、胶囊没变）。
crfs=$(cd /tmp && timeout 60 node "$JY/tools/verify/capsule-refresh-sync.mjs" 2>&1 | tail -1)
case "$crfs" in *"✓"*) say "capsule-refresh-sync.mjs（刷新同步胶囊数字）" "✓";; *) say "capsule-refresh-sync.mjs（刷新同步胶囊数字）" "✗ $crfs"; fail=1;; esac
# 面板必须一整块滚动：分区各自限高会把一行字切成半行（用户 2026-12-20 报障）。
cpsc=$(cd /tmp && timeout 60 node "$JY/tools/verify/capsule-panel-single-scroll.mjs" 2>&1 | tail -1)
case "$cpsc" in *"✓"*) say "capsule-panel-single-scroll.mjs（面板整块滚动）" "✓";; *) say "capsule-panel-single-scroll.mjs（面板整块滚动）" "✗ $cpsc"; fail=1;; esac
# 尺寸抽屉重排：分组卡片 + 派生值唯一口径（用户 2026-12-20「一眼望过去都是蒙蒙的」）。
cpsl=$(cd /tmp && timeout 60 node "$JY/tools/verify/capsule-sheet-layout.mjs" 2>&1 | tail -1)
case "$cpsl" in *"✓"*) say "capsule-sheet-layout.mjs（尺寸抽屉重排）" "✓";; *) say "capsule-sheet-layout.mjs（尺寸抽屉重排）" "✗ $cpsl"; fail=1;; esac
# 余额查不到不得把整条链路打掉（用户 2026-12-20：锁屏后「当前没有可用候选」）。
abud=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/aggregate-balance-unknown-downgrade.mjs 2>&1 | tail -1)
case "$abud" in *"✓"*) say "aggregate-balance-unknown-downgrade.mjs（查不到降级放行）" "✓";; *) say "aggregate-balance-unknown-downgrade.mjs（查不到降级放行）" "✗ $abud"; fail=1;; esac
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
  out=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node "dsh-providers-jy/tools/verify/$t" 2>&1 | tail -1)
  case "$out" in PASS*) say "$t" "✓";; *) say "$t" "✗ $out"; fail=1;; esac
done
eout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/probe-ndjson-e2e.mjs 2>&1 | tail -1)
case "$eout" in PASS*) say "probe-ndjson-e2e.mjs（真实网关）" "✓";; *) say "probe-ndjson-e2e.mjs（真实网关）" "✗ $eout"; fail=1;; esac
# 账号成功通知：持久保留、可手动关闭、刷新不丢。
nout=$(timeout 30 node "$JY/tools/verify/account-notice.mjs" 2>&1 | tail -1)
case "$nout" in *✓*) say "account-notice.mjs（持久成功通知）" "✓";; *) say "account-notice.mjs（持久成功通知）" "✗ $nout"; fail=1;; esac
# 授权完成提示：占位不算成功，凭据落库后明确提示，失败也要说。
lout=$(timeout 30 node "$JY/tools/verify/login-notice.mjs" 2>&1 | tail -1)
case "$lout" in *✓*) say "login-notice.mjs（授权结果提示）" "✓";; *) say "login-notice.mjs（授权结果提示）" "✗ $lout"; fail=1;; esac
# 高级模式界面契约：收起≠作废 / 首字超时并入 / 恢复默认 / 真测上限 24。
avout=$(timeout 30 node "$JY/tools/verify/route-adv-ui.mjs" 2>&1 | tail -1)
case "$avout" in *✓*) say "route-adv-ui.mjs（高级模式界面）" "✓";; *) say "route-adv-ui.mjs（高级模式界面）" "✗ $avout"; fail=1;; esac
# 链路底部黄字提醒：最高/最低上下文与「以最低为准」+ 改参数的指路（用户 2026-12-29）。
# ⚠️ 这两条**按退出码判**，不看输出里有没有 ✓（审查发现，2026-12-30）：
#    原写法是 `case "$out" in *✓*)`，一个「先打印 ✓ 再 exit 1」的假测试会被判成通过。
#    同时把 `tail -1` 换成 `tail -3`：只取最后一行会把断言原文吃掉，
#    失败时只剩「Node.js v24.22.3」，排障得手工重跑。
if ctxout=$(timeout 30 node "$JY/tools/verify/route-ctx-hint.mjs" 2>&1); then
  say "route-ctx-hint.mjs（链路上下文提醒）" "✓"
else
  say "route-ctx-hint.mjs（链路上下文提醒）" "✗"; printf '%s\n' "$ctxout" | tail -3; fail=1
fi
# 渠道数据缓存：重进页面秒开（用户 2026-12-29）。
if chc=$(timeout 30 node "$JY/tools/verify/ch-cache.mjs" 2>&1); then
  say "ch-cache.mjs（渠道数据缓存）" "✓"
else
  say "ch-cache.mjs（渠道数据缓存）" "✗"; printf '%s\n' "$chc" | tail -3; fail=1
fi
# 总览/详情的区间合计（用户 2026-12-30：点 7 天/30 天上面总数不变、详情合计恒 80M）。
if srt=$(timeout 40 node "$JY/tools/verify/stats-range-totals.mjs" 2>&1); then
  say "stats-range-totals.mjs（区间合计）" "✓"
else
  say "stats-range-totals.mjs（区间合计）" "✗"; printf '%s\n' "$srt" | tail -3; fail=1
fi
# 跨年回归：days 不能依赖「当年 1 月 1 日」（2027-01-01 用户报障，柱状图只剩 1 根）。
if yr=$(timeout 40 node "$JY/tools/verify/year-rollover.mjs" 2>&1); then
  say "year-rollover.mjs（跨年区间不失效）" "✓"
else
  say "year-rollover.mjs（跨年区间不失效）" "✗"; printf '%s\n' "$yr" | tail -3; fail=1
fi
# 冷启动回归：uiLoading 清空 #bars 后，__feedSeries 必须重建柱子（2027-01-01 用户报障）。
if csc=$(timeout 40 node "$JY/tools/verify/cold-start-chart.mjs" 2>&1); then
  say "cold-start-chart.mjs（冷启动重建柱状图）" "✓"
else
  say "cold-start-chart.mjs（冷启动重建柱状图）" "✗"; printf '%s\n' "$csc" | tail -3; fail=1
fi
# 跨零点回归：页面加载后过了零点，接口多返回一天时必须接住（2027-01-02 巡查发现）。
if cmn=$(timeout 40 node "$JY/tools/verify/cross-midnight.mjs" 2>&1); then
  say "cross-midnight.mjs（跨零点窗口前移）" "✓"
else
  say "cross-midnight.mjs（跨零点窗口前移）" "✗"; printf '%s\n' "$cmn" | tail -3; fail=1
fi
# 自定义区间跨零点：CUSTOM_OF 存下标，窗口前移时必须跟着平移。
if crm=$(timeout 40 node "$JY/tools/verify/custom-range-midnight.mjs" 2>&1); then
  say "custom-range-midnight.mjs（自定义区间跨零点不漂移）" "✓"
else
  say "custom-range-midnight.mjs（自定义区间跨零点不漂移）" "✗"; printf '%s\n' "$crm" | tail -3; fail=1
fi
# 详情页跨零点：DS 是加载时建的固定窗口，新一天明细会被 di<0 静默丢掉（2027-01-02 巡查）。
if dcm=$(timeout 40 node "$JY/tools/verify/detail-cross-midnight.mjs" 2>&1); then
  say "detail-cross-midnight.mjs（详情页跨零点不丢明细）" "✓"
else
  say "detail-cross-midnight.mjs（详情页跨零点不丢明细）" "✗"; printf '%s\n' "$dcm" | tail -3; fail=1
fi
# 四项报障回归（肖恩余额显示 / xlh 余额低标签 / 局域网假数据 / 时间线文案）。
af2out=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 30 node dsh-providers-jy/tools/verify/aug-fixes.mjs 2>&1 | tail -1)
case "$af2out" in *✓*) say "aug-fixes.mjs（四项报障）" "✓";; *) say "aug-fixes.mjs（四项报障）" "✗ $af2out"; fail=1;; esac
# 链路诊断：派发时间线 + 四类冷却汇总 + 凭据脱敏。
rdout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 40 node dsh-providers-jy/tools/verify/route-diagnostics.mjs 2>&1 | tail -1)
case "$rdout" in *✓*) say "route-diagnostics.mjs（链路诊断面板）" "✓";; *) say "route-diagnostics.mjs（链路诊断面板）" "✗ $rdout"; fail=1;; esac
# 胶囊面板顶部的模型名不许被省略号截断（2026-12-06 用户报障）。
cmout=$(timeout 30 node "$JY/tools/verify/cap-model-line.mjs" 2>&1 | tail -1)
case "$cmout" in *✓*) say "cap-model-line.mjs（胶囊模型名不截断）" "✓";; *) say "cap-model-line.mjs（胶囊模型名不截断）" "✗ $cmout"; fail=1;; esac
# 高级模式字段「三处同改」+ 模型行换行（2026-12-06 待报障：改了显示 120）。
afout=$(timeout 30 node "$JY/tools/verify/adv-fields-wrap.mjs" 2>&1 | tail -1)
case "$afout" in *✓*) say "adv-fields-wrap.mjs（高级字段与换行）" "✓";; *) say "adv-fields-wrap.mjs（高级字段与换行）" "✗ $afout"; fail=1;; esac
# 渠道级 / 账号级首字超时：默认 60s、必须高于账号级、且真的接管派发窗口。
ctout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 40 node dsh-providers-jy/tools/verify/channel-timeout.mjs 2>&1 | tail -1)
case "$ctout" in *✓*) say "channel-timeout.mjs（两层首字超时）" "✓";; *) say "channel-timeout.mjs（两层首字超时）" "✗ $ctout"; fail=1;; esac
# 派发准备看门狗：十分钟零输出的兜底（默认 45s / 环境变量 / 超时必抛 TIMEOUT）。
wdout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 30 node dsh-providers-jy/tools/verify/prepare-watchdog.mjs 2>&1 | tail -1)
case "$wdout" in *✓*) say "prepare-watchdog.mjs（准备阶段看门狗）" "✓";; *) say "prepare-watchdog.mjs（准备阶段看门狗）" "✗ $wdout"; fail=1;; esac
# 渠道目录来源 + 强制重拉（双端点渠道只拿到一半时能看见、能救）。
csout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 30 node dsh-providers-jy/tools/verify/catalog-sources.mjs 2>&1 | tail -1)
case "$csout" in *✓*) say "catalog-sources.mjs（目录来源与重拉）" "✓";; *) say "catalog-sources.mjs（目录来源与重拉）" "✗ $csout"; fail=1;; esac
# 账号管理前端：多 script 块作用域 / HTML 转义 / 不误报接口失败。
uout=$(timeout 30 node "$JY/tools/verify/transfer-ui.mjs" 2>&1 | tail -1)
case "$uout" in *✓*) say "transfer-ui.mjs（迁移界面）" "✓";; *) say "transfer-ui.mjs（迁移界面）" "✗ $uout"; fail=1;; esac
# 账号包「从文件管理器选」：内容入口优先级 / 512 KiB 上限 / 路径入口边界不变。
pkout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 30 node dsh-providers-jy/tools/verify/transfer-file-pick.mjs 2>&1 | tail -1)
case "$pkout" in *✓*) say "transfer-file-pick.mjs（账号包选文件）" "✓";; *) say "transfer-file-pick.mjs（账号包选文件）" "✗ $pkout"; fail=1;; esac
# 账号迁移：加密包 / 预览 / 跳过 / 覆盖 / 回滚；真实 HTTP 路由另测。
tout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/account-transfer.mjs 2>&1 | tail -1)
case "$tout" in *✓*) say "account-transfer.mjs（账号迁移）" "✓";; *) say "account-transfer.mjs（账号迁移）" "✗ $tout"; fail=1;; esac
thout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/account-transfer-http.mjs 2>&1 | tail -1)
case "$thout" in PASS*) say "account-transfer-http.mjs（迁移路由）" "✓";; *) say "account-transfer-http.mjs（迁移路由）" "✗ $thout"; fail=1;; esac
# 每条链路首字超时：无首字换下一家，出首字后不误切，0 关闭。
ftout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 30 node dsh-providers-jy/tools/verify/first-token-timeout.mjs 2>&1 | tail -1)
case "$ftout" in *✓*) say "first-token-timeout.mjs（首字超时）" "✓";; *) say "first-token-timeout.mjs（首字超时）" "✗ $ftout"; fail=1;; esac
# 每账号首字预算：一个账号超时换下一个账号，全账号失败才换渠道（用户 2026-12-03 要求）。
patout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/per-account-first-token.mjs 2>&1 | tail -1)
case "$patout" in *✓*) say "per-account-first-token.mjs（每账号首字预算）" "✓";; *) say "per-account-first-token.mjs（每账号首字预算）" "✗ $patout"; fail=1;; esac
# 临时故障软降级：只排队尾不剔除，几分钟后自动恢复（用户 2026-12-03 要求）。
tdout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/transient-demotion.mjs 2>&1 | tail -1)
case "$tdout" in *✓*) say "transient-demotion.mjs（临时故障软降级）" "✓";; *) say "transient-demotion.mjs（临时故障软降级）" "✗ $tdout"; fail=1;; esac
# 适配器公共基类：四个纯委托方法不许再抄回各家（用户 2026-12-04 要求化简）。
abc=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/adapter-base-class.mjs 2>&1 | tail -1)
case "$abc" in *✓*) say "adapter-base-class.mjs（适配器基类）" "✓";; *) say "adapter-base-class.mjs（适配器基类）" "✗ $abc"; fail=1;; esac
# 「额度用尽」的冻结必须在余额恢复后自己消失（用户 2026-12-04 报障）。
qfsout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/quota-freeze-selfheal.mjs 2>&1 | tail -1)
case "$qfsout" in *✓*) say "quota-freeze-selfheal.mjs（额度冻结自愈）" "✓";; *) say "quota-freeze-selfheal.mjs（额度冻结自愈）" "✗ $qfsout"; fail=1;; esac
# 收敛后的共享判据不许再分叉（parseCredential 七合一 / 余额求和单实现）。
shout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/shared-helpers.mjs 2>&1 | tail -1)
case "$shout" in *✓*) say "shared-helpers.mjs（共享判据不分叉）" "✓";; *) say "shared-helpers.mjs（共享判据不分叉）" "✗ $shout"; fail=1;; esac
# OpenAI 兼容层四件套迁移：与改前的内联实现逐条对拍（含 image_url 透传的刻意差异）。
eqout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/compat-equivalence.mjs 2>&1 | tail -1)
case "$eqout" in *✓*) say "compat-equivalence.mjs（兼容层对拍）" "✓";; *) say "compat-equivalence.mjs（兼容层对拍）" "✗ $eqout"; fail=1;; esac
# 本地 OAuth 回调服务器的共用件：随机端口绑定与失败文案逐字不变。
lsout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/local-server-helpers.mjs 2>&1 | tail -1)
case "$lsout" in *✓*) say "local-server-helpers.mjs（本地回调服务器）" "✓";; *) say "local-server-helpers.mjs（本地回调服务器）" "✗ $lsout"; fail=1;; esac
# 死 CSS 分析器的选择器提取：前导注释里的类名不得牵连规则（2026-12-04 占位胶囊被误删）。
csout=$(timeout 60 node "$JY/tools/verify/css-selector-vs-comment.mjs" 2>&1 | tail -1)
case "$csout" in *✓*) say "css-selector-vs-comment.mjs（注释不牵连规则）" "✓";; *) say "css-selector-vs-comment.mjs（注释不牵连规则）" "✗ $csout"; fail=1;; esac
# 聚合占位胶囊：必须比真胶囊矮、文案必须短（用户 2026-12-04 报障「把输入框顶上来了」）。
pcout=$(timeout 60 node "$JY/tools/verify/pending-chip.mjs" 2>&1 | tail -1)
case "$pcout" in *✓*) say "pending-chip.mjs（占位胶囊不顶输入框）" "✓";; *) say "pending-chip.mjs（占位胶囊不顶输入框）" "✗ $pcout"; fail=1;; esac
# 账号状态标签必须说真话：额度尽 ≠ 限流、0 余额 ≠ 账号坏（用户 2026-12-03 报障）。
aslout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/account-state-labels.mjs 2>&1 | tail -1)
case "$aslout" in *✓*) say "account-state-labels.mjs（状态标签说真话）" "✓";; *) say "account-state-labels.mjs（状态标签说真话）" "✗ $aslout"; fail=1;; esac
# 面板余额必须跟着上游走，不能「重启才变」（用户 2026-12-03 报障）。
pbfout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/panel-balance-fresh.mjs 2>&1 | tail -1)
case "$pbfout" in *✓*) say "panel-balance-fresh.mjs（面板余额保鲜）" "✓";; *) say "panel-balance-fresh.mjs（面板余额保鲜）" "✗ $pbfout"; fail=1;; esac
# 「查不到余额」与「额度确认用尽」必须说清是哪一种（用户 2026-12-03 报障）。
urout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/unusable-reason.mjs 2>&1 | tail -1)
case "$urout" in *✓*) say "unusable-reason.mjs（查不到 vs 用尽）" "✓";; *) say "unusable-reason.mjs（查不到 vs 用尽）" "✗ $urout"; fail=1;; esac
qnout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 30 node dsh-providers-jy/tools/verify/quota-notice.mjs 2>&1 | tail -1)
case "$qnout" in *✓*) say "quota-notice.mjs（额度文案改道）" "✓";; *) say "quota-notice.mjs（额度文案改道）" "✗ $qnout"; fail=1;; esac
eaout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 30 node dsh-providers-jy/tools/verify/empty-answer.mjs 2>&1 | tail -1)
rvout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 40 node dsh-providers-jy/tools/verify/route-advanced.mjs 2>&1 | tail -1)
case "$rvout" in *✓*) say "route-advanced.mjs（高级模式）" "✓";; *) say "route-advanced.mjs（高级模式）" "✗ $rvout"; fail=1;; esac
case "$eaout" in *✓*) say "empty-answer.mjs（空回答改道）" "✓";; *) say "empty-answer.mjs（空回答改道）" "✗ $eaout"; fail=1;; esac
# 聚合派发：要解析 @deepseek-ai/dsh-llm（LlmError），同样在隔离根下跑。
aout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/aggregate-dispatch.mjs 2>&1 | tail -1)
case "$aout" in PASS*) say "aggregate-dispatch.mjs（聚合派发）" "✓";; *) say "aggregate-dispatch.mjs（聚合派发）" "✗ $aout"; fail=1;; esac
# 零输出改道：上游 finish=length + 正文空 ⇒ 换下一候选（而不是给用户空回复）。
zout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/zero-output-failover.mjs 2>&1 | tail -1)
case "$zout" in *✓*) say "zero-output-failover.mjs（零输出改道）" "✓";; *) say "zero-output-failover.mjs（零输出改道）" "✗ $zout"; fail=1;; esac
# 续写改道：已吐正文后失败 ⇒ 把草稿交给下一候选接着写（不中断任务）。
cout2=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/continuation-failover.mjs 2>&1 | tail -1)
case "$cout2" in *✓*) say "continuation-failover.mjs（续写改道）" "✓";; *) say "continuation-failover.mjs（续写改道）" "✗ $cout2"; fail=1;; esac
# 模型参数覆盖 → 聚合派生缓存联动（改参数后窗口交集必须重算）。
oout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/override-invalidation.mjs 2>&1 | tail -1)
case "$oout" in PASS*) say "override-invalidation.mjs（参数→缓存联动）" "✓";; *) say "override-invalidation.mjs（参数→缓存联动）" "✗ $oout"; fail=1;; esac
# 多账号冷却隔离（一个号坏不拖累同渠道其它号）。
aout2=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/account-cooldown-isolation.mjs 2>&1 | tail -1)
case "$aout2" in PASS*) say "account-cooldown-isolation.mjs（多账号冷却隔离）" "✓";; *) say "account-cooldown-isolation.mjs（多账号冷却隔离）" "✗ $aout2"; fail=1;; esac
# 浣熊临期折算（账单 expire_at）。
rcx=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/raccoon-expiry.mjs 2>&1 | tail -1)
case "$rcx" in PASS*) say "raccoon-expiry.mjs（浣熊临期）" "✓";; *) say "raccoon-expiry.mjs（浣熊临期）" "✗ $rcx"; fail=1;; esac
# 「只用临期额度」开关。
expr=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/expiry-only.mjs 2>&1 | tail -1)
case "$expr" in PASS*) say "expiry-only.mjs（只用临期）" "✓";; *) say "expiry-only.mjs（只用临期）" "✗ $expr"; fail=1;; esac
mrout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/mixed-reject-reasons.mjs 2>&1 | tail -1)
case "$mrout" in *✓*) say "mixed-reject-reasons.mjs（候选全空说真话）" "✓";; *) say "mixed-reject-reasons.mjs（候选全空说真话）" "✗ $mrout"; fail=1;; esac
# 路由链路轮转（round-robin / fallback）。
rout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/round-robin.mjs 2>&1 | tail -1)
case "$rout" in PASS*) say "round-robin.mjs（轮转策略）" "✓";; *) say "round-robin.mjs（轮转策略）" "✗ $rout"; fail=1;; esac
# 小力孩登录态兜底推理（空 apiKey 不再被剔出池）。
xout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/xlh-token-fallback.mjs 2>&1 | tail -1)
case "$xout" in PASS*) say "xlh-token-fallback.mjs（小力孩登录兜底）" "✓";; *) say "xlh-token-fallback.mjs（小力孩登录兜底）" "✗ $xout"; fail=1;; esac
xcd=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/xlh-cooldown.mjs 2>&1 | tail -1)
case "$xcd" in *✓*) say "xlh-cooldown.mjs（小力孩报错冻结）" "✓";; *) say "xlh-cooldown.mjs（小力孩报错冻结）" "✗ $xcd"; fail=1;; esac
# 目录缓存：适配器继承 LlmAdapter，同样要在隔离根下跑。
cout2=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/catalog-cache.mjs 2>&1 | tail -1)
case "$cout2" in PASS*) say "catalog-cache.mjs（目录缓存）" "✓";; *) say "catalog-cache.mjs（目录缓存）" "✗ $cout2"; fail=1;; esac
# 肖恩/小力孩工具调用透传：body 必须含 OpenAI function 信封，工具调用帧可被消费。
ttout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/toter-tools.mjs 2>&1 | tail -1)
case "$ttout" in PASS*) say "toter-tools.mjs（工具透传）" "✓";; *) say "toter-tools.mjs（工具透传）" "✗ $ttout"; fail=1;; esac
tcac=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/toter-cache.mjs 2>&1 | tail -1)
case "$tcac" in *✓*) say "toter-cache.mjs（肖恩吃共享读数）" "✓";; *) say "toter-cache.mjs（肖恩吃共享读数）" "✗ $tcac"; fail=1;; esac
tsord=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/toter-slot-order.mjs 2>&1 | tail -1)
case "$tsord" in *✓*) say "toter-slot-order.mjs（肖恩选号顺序）" "✓";; *) say "toter-slot-order.mjs（肖恩选号顺序）" "✗ $tsord"; fail=1;; esac
# 肖恩登录被限流后的退避（2026-12-10）：窗口内零请求，成功即解除。
tlb=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/toter-login-backoff.mjs 2>&1 | tail -1)
case "$tlb" in PASS*) say "toter-login-backoff.mjs（肖恩登录退避）" "✓";; *) say "toter-login-backoff.mjs（肖恩登录退避）" "✗ $tlb"; fail=1;; esac
# MonkeyCode 两站：添加账号必须有「浏览器授权」，不能只剩「粘贴 API Key」（2026-12-11 报障）。
# 源码级断言，不依赖 cordis 上下文，故在仓库目录直接跑。
mclm=$(cd "$JY" && timeout 60 node tools/verify/monkeycode-login-methods.mjs 2>&1 | tail -1)
case "$mclm" in PASS*) say "monkeycode-login-methods.mjs（猴子登录方式）" "✓";; *) say "monkeycode-login-methods.mjs（猴子登录方式）" "✗ $mclm"; fail=1;; esac
# 添加账号的 type→mode 转发（2026-12-11：点登录报 unknown provider）+ 后台登录要轮询。
acmf=$(cd "$JY" && timeout 60 node tools/verify/account-create-mode-forward.mjs 2>&1 | tail -1)
case "$acmf" in PASS*) say "account-create-mode-forward.mjs（添加账号登录模式）" "✓";; *) say "account-create-mode-forward.mjs（添加账号登录模式）" "✗ $acmf"; fail=1;; esac
# 账号卡与折叠态的到期日必须说同一批积分（0 额度旧包不许带歪日期）。
bec=$(cd "$JY" && timeout 60 node tools/verify/bucket-expiry-consistency.mjs 2>&1 | tail -1)
case "$bec" in PASS*) say "bucket-expiry-consistency.mjs（到期日口径）" "✓";; *) say "bucket-expiry-consistency.mjs（到期日口径）" "✗ $bec"; fail=1;; esac
# MonkeyCode 两站：手机上用「粘贴网页登录态」建号（浏览器窗口在虚拟屏里看不见）。
mcs=$(cd "$JY" && timeout 60 node tools/verify/monkeycode-session-add.mjs 2>&1 | tail -1)
case "$mcs" in PASS*) say "monkeycode-session-add.mjs（网页登录态建号）" "✓";; *) say "monkeycode-session-add.mjs（网页登录态建号）" "✗ $mcs"; fail=1;; esac
# MiniMax 签到端点会持续回 500（1406011050），稍后同一请求就能成功（2026-12-11 真机）。
mmr=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/minimax-claim-retry.mjs 2>&1 | tail -1)
case "$mmr" in PASS*) say "minimax-claim-retry.mjs（签到 500 重试）" "✓";; *) say "minimax-claim-retry.mjs（签到 500 重试）" "✗ $mmr"; fail=1;; esac
# 模型管理抽屉：单条开关不跳 tab / 批量按钮按 tab 显示 / 批量结果写回列表（2026-12-11）。
mmb=$(cd "$JY" && timeout 60 node tools/verify/model-mgr-bulk.mjs 2>&1 | tail -1)
case "$mmb" in PASS*) say "model-mgr-bulk.mjs（模型批量开关）" "✓";; *) say "model-mgr-bulk.mjs（模型批量开关）" "✗ $mmb"; fail=1;; esac
# 全关后仍列模型 / 通用「重新拉取目录」/ Accio 电脑版提示 / MiniMax 5 分钟补领（2026-12-12）。
clf=$(cd "$JY" && timeout 60 node tools/verify/catalog-and-login-fixes.mjs 2>&1 | tail -1)
case "$clf" in PASS*) say "catalog-and-login-fixes.mjs（目录与登录修复）" "✓";; *) say "catalog-and-login-fixes.mjs（目录与登录修复）" "✗ $clf"; fail=1;; esac
# WB 国际版：签到(25) 与 活跃(次日 30) 是两条腿；面板要把「次日活跃 30」标出来。
wbst=$(cd "$JY" && timeout 60 node tools/verify/workbuddy-settle-time.mjs 2>&1 | tail -1)
case "$wbst" in PASS*) say "workbuddy-settle-time.mjs（签到与活跃解耦）" "✓";; *) say "workbuddy-settle-time.mjs（签到与活跃解耦）" "✗ $wbst"; fail=1;; esac
# WB「今日已到账」只留合计一条腿，其余全删（2026-12-13 用户定案）。
wgt=$(cd "$JY" && timeout 60 node tools/verify/wb-granted-today.mjs 2>&1 | tail -1)
case "$wgt" in PASS*) say "wb-granted-today.mjs（今日已到账）" "✓";; *) say "wb-granted-today.mjs（今日已到账）" "✗ $wgt"; fail=1;; esac
# 余额记录不许有未声明的标识符（2026-12-13 事故：删了 limit 声明 → 全渠道积分空）。
brn=$(cd "$JY" && timeout 60 node tools/verify/balance-record-no-ref-error.mjs 2>&1 | tail -1)
case "$brn" in PASS*) say "balance-record-no-ref-error.mjs（余额记录自检）" "✓";; *) say "balance-record-no-ref-error.mjs（余额记录自检）" "✗ $brn"; fail=1;; esac
# 「今天的活跃发了没有」：只记真计入 + 带日期防跨天（2026-12-12）。
# 「今日已领」徽标不许把签到 25 与活跃 30 混成一个假合计（2026-12-12）。
# 「昨日活跃已到账」：面额 30 + 今天发放（2026-12-12）。
# 绿字位置由后端字段决定（原生界面），只能改 clm/claimStatus（2026-12-13）。
# 页面构建戳服务端注入 + 旧页面自愈（2026-12-13：改前端看不到的老问题）。
ubs=$(cd "$JY" && timeout 60 node tools/verify/ui-build-stamp.mjs 2>&1 | tail -1)
case "$ubs" in PASS*) say "ui-build-stamp.mjs（构建戳/自愈）" "✓";; *) say "ui-build-stamp.mjs（构建戳/自愈）" "✗ $ubs"; fail=1;; esac
# 到账判据的时区：formatDay 已含 UTC+8，调用点不许再叠加（2026-12-12 实际踩到）。
# 肖恩余额折算：真实剩余 = permanentQuota，单桶「剩余」，到期当日（用户 2026-12-04 定案）。
tbleft=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/toter-balance-left.mjs 2>&1 | tail -1)
case "$tbleft" in *✓*) say "toter-balance-left.mjs（肖恩余额=永久额度）" "✓";; *) say "toter-balance-left.mjs（肖恩余额=永久额度）" "✗ $tbleft"; fail=1;; esac
# 肖恩的开卡广告必须被拦住（200 + 广告 ≠ 正常回答）。
tadb=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/toter-ad-block.mjs 2>&1 | tail -1)
case "$tadb" in *✓*) say "toter-ad-block.mjs（广告被拦住）" "✓";; *) say "toter-ad-block.mjs（广告被拦住）" "✗ $tadb"; fail=1;; esac
# 凭据判据收紧后不得出现「裸访问 .access_token」⇒ TypeError 被吞成拉取失败。
cguard=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/credential-guard.mjs 2>&1 | tail -1)
case "$cguard" in *✓*) say "credential-guard.mjs（凭据守卫）" "✓";; *) say "credential-guard.mjs（凭据守卫）" "✗ $cguard"; fail=1;; esac
tecred=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/trae-empty-cred.mjs 2>&1 | tail -1)
case "$tecred" in *✓*) say "trae-empty-cred.mjs（Trae 空凭据早退）" "✓";; *) say "trae-empty-cred.mjs（Trae 空凭据早退）" "✗ $tecred"; fail=1;; esac
# Agent v3 准入头 / 16 占位工具 / SSE 翻译。
tv3=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/trae-agent-v3.mjs 2>&1 | tail -1)
case "$tv3" in *✓*) say "trae-agent-v3.mjs（Agent v3 准入与 SSE）" "✓";; *) say "trae-agent-v3.mjs（Agent v3 准入与 SSE）" "✗ $tv3"; fail=1;; esac
# 流内 4011（限流）必须有专门文案（唯一的出路是换渠道），且不得落 SERVER 被连发重试。
t4011=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/trae-4011-rate-limit.mjs 2>&1 | tail -1)
case "$t4011" in *✓*) say "trae-4011-rate-limit.mjs（4011 文案与归类）" "✓";; *) say "trae-4011-rate-limit.mjs（4011 文案与归类）" "✗ $t4011"; fail=1;; esac

# ── 2026-12-16 审查修复的三条（各自独立，见各文件头注释） ─────────────────────
# 网关请求体预算：BODY_LIMIT 要容得下图片声明，又不得大到能 OOM 手机；
# 且 content-length 预检必须写在读 body 之前。
gbb=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/gateway-body-budget.mjs 2>&1 | tail -1)
case "$gbb" in *ok*) say "gateway-body-budget.mjs（请求体预算）" "✓";; *) say "gateway-body-budget.mjs（请求体预算）" "✗ $gbb"; fail=1;; esac
# 适配器失败路径必须走宿主 logger（console.warn 宿主不落盘 ⇒ 功能静默失效）。
ahl=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/adapter-host-logger.mjs 2>&1 | tail -1)
case "$ahl" in *ok*) say "adapter-host-logger.mjs（失败路径走 logger）" "✓";; *) say "adapter-host-logger.mjs（失败路径走 logger）" "✗ $ahl"; fail=1;; esac
# 热路径落盘：device touch 节流 + 探针按 testedAt 裁剪（内存与磁盘同口径）。
hpp=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/hot-path-persist.mjs 2>&1 | tail -1)
case "$hpp" in *ok*) say "hot-path-persist.mjs（节流/裁剪）" "✓";; *) say "hot-path-persist.mjs（节流/裁剪）" "✗ $hpp"; fail=1;; esac
# 网关主密钥不得留在浏览器可见的 URL 里（地址栏/历史/截图）。
knu=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/key-not-in-url.mjs 2>&1 | tail -1)
case "$knu" in *ok*) say "key-not-in-url.mjs（密钥不进 URL）" "✓";; *) say "key-not-in-url.mjs（密钥不进 URL）" "✗ $knu"; fail=1;; esac
# 候选排序：免费优先 → 临期升序，且不再按倍率（用户 2026-12-17 要求）。
rff=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/rank-free-first.mjs 2>&1 | tail -1)
case "$rff" in *ok*) say "rank-free-first.mjs（免费优先排序）" "✓";; *) say "rank-free-first.mjs（免费优先排序）" "✗ $rff"; fail=1;; esac
# 排序切换的界面提示必须说「免费优先 → 按积分到期排序」（用户 2026-12-17 要求）。
row=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/rank-order-wording.mjs 2>&1 | tail -1)
case "$row" in *ok*) say "rank-order-wording.mjs（排序提示文案）" "✓";; *) say "rank-order-wording.mjs（排序提示文案）" "✗ $row"; fail=1;; esac
# 额度归因链：exhausted/unknown 必须分得清，且所有渠道都要能上报（用户 2026-12-17 要求）。
cat=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/cause-attribution.mjs 2>&1 | tail -1)
case "$cat" in *ok*) say "cause-attribution.mjs（额度归因链）" "✓";; *) say "cause-attribution.mjs（额度归因链）" "✗ $cat"; fail=1;; esac
# 统一命名：数据目录改名 + 自动迁移 + schema 兼容 + Fiber 名对齐（用户 2026-12-17 确认）。
niu=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/naming-unification.mjs 2>&1 | tail -1)
case "$niu" in *ok*) say "naming-unification.mjs（统一命名/迁移）" "✓";; *) say "naming-unification.mjs（统一命名/迁移）" "✗ $niu"; fail=1;; esac
# 已安装副本必须与仓库逐文件一致（2026-12-05 漏同步导致插件整个消失）。
# ⚠️ 这项测的是**装上去的那份**，不是仓库副本 —— 其余用例都发现不了这类事故。
# 排队等待可调：默认 20 秒、0=不等、链路优先于环境变量、下推 Qoder、UI 可调。
qwopt=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/queue-wait-option.mjs 2>&1 | tail -1)
case "$qwopt" in *✓*) say "queue-wait-option.mjs（排队等待可调）" "✓";; *) say "queue-wait-option.mjs（排队等待可调）" "✗ $qwopt"; fail=1;; esac
psync=$(timeout 60 node "$JY/tools/verify/profile-sync.mjs" 2>&1 | tail -1)
case "$psync" in *✓*|*⊘*) say "profile-sync.mjs（已安装副本同步）" "✓";; *) say "profile-sync.mjs（已安装副本同步）" "✗ $psync"; fail=1;; esac
tcd=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/toter-cooldown.mjs 2>&1 | tail -1)
case "$tcd" in *✓*) say "toter-cooldown.mjs（肖恩报错冻结）" "✓";; *) say "toter-cooldown.mjs（肖恩报错冻结）" "✗ $tcd"; fail=1;; esac
qnad=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/quota-notice-ad.mjs 2>&1 | tail -1)
case "$qnad" in *✓*) say "quota-notice-ad.mjs（额度广告识别）" "✓";; *) say "quota-notice-ad.mjs（额度广告识别）" "✗ $qnad"; fail=1;; esac
# 签到判定（workbuddy 国际版 10001 = 活动未开启，不是已签到）。credits.js 链上 import 了 buddy.js，故在隔离根下跑。
wout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/workbuddy-inactive.mjs 2>&1 | tail -1)
case "$wout" in PASS*) say "workbuddy-inactive.mjs（活动未开启）" "✓";; *) say "workbuddy-inactive.mjs（活动未开启）" "✗ $wout"; fail=1;; esac
# 保活对话（2026-12-10）：活跃的实质触发点是 chat_request_send 嵌进 /v2/chat/completions，
# 不是单独 /v2/report、也不是建网页会话。同一套 import 链，故同样在隔离根下跑。
wkout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/workbuddy-intl-keepalive.mjs 2>&1 | tail -1)
case "$wkout" in PASS*) say "workbuddy-intl-keepalive.mjs（保活对话）" "✓";; *) say "workbuddy-intl-keepalive.mjs（保活对话）" "✗ $wkout"; fail=1;; esac
# 2026-12-02 bug 清单修复：Kimi 组（账号/签到/UI）与 lead（account-pool）用 VM 隔离，不需隔离根依赖。
krout=$(cd "$JY" && timeout 60 node --experimental-vm-modules tools/verify/fixer-kimi-regress.mjs 2>&1 | tail -1)
case "$krout" in *"全部通过"*|*✓*) say "fixer-kimi-regress.mjs（账号/签到/UI）" "✓";; *) say "fixer-kimi-regress.mjs（账号/签到/UI）" "✗ $krout"; fail=1;; esac
lout=$(cd "$JY" && timeout 60 node tools/verify/lead-account-pool.mjs 2>&1 | tail -1)
case "$lout" in *✓*) say "lead-account-pool.mjs（封禁/标记清理）" "✓";; *) say "lead-account-pool.mjs（封禁/标记清理）" "✗ $lout"; fail=1;; esac
g3out=$(cd "$JY" && timeout 120 node --experimental-vm-modules tools/verify/fixer-glm3-regress.mjs 2>&1 | tail -1)
case "$g3out" in *"16/16"*) say "fixer-glm3-regress.mjs（网关/SSE 16 组）" "✓";; *) say "fixer-glm3-regress.mjs（网关/SSE 16 组）" "✗ $g3out"; fail=1;; esac
# 用量明细真的能渲染（2026-12-08：跨块 ROUTES 引用让整页空白的真实事故）。
udr=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/usage-detail-renders.mjs 2>&1 | tail -1)
case "$udr" in *✓*) say "usage-detail-renders.mjs（用量明细渲染/折叠）" "✓";; *) say "usage-detail-renders.mjs（用量明细渲染/折叠）" "✗ $udr"; fail=1;; esac
# 日志 → 调用记录单开一页（2026-12-08：两个容器 + 每次调用一行 + 链路归属 + 折叠）。
clp=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/call-log-pane.mjs 2>&1 | tail -1)
case "$clp" in *✓*) say "call-log-pane.mjs（调用记录两页）" "✓";; *) say "call-log-pane.mjs（调用记录两页）" "✗ $clp"; fail=1;; esac
# 包体积（2026-12-10 用户报障：1.9.3 起包忽然大 600KB，是 tools/ 被打进去了）。
pw=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 120 node dsh-providers-jy/tools/verify/package-weight.mjs 2>&1 | tail -1)
case "$pw" in *✓*) say "package-weight.mjs（包体积/tools 不进包）" "✓";; *) say "package-weight.mjs（包体积/tools 不进包）" "✗ $pw"; fail=1;; esac
# 覆盖表只拉一次（2026-12-10：1.7.19 引入的无限循环，用户逐版本二分定位）。
ovl=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/overrides-fetch-loop.mjs 2>&1 | tail -1)
case "$ovl" in *✓*) say "overrides-fetch-loop.mjs（覆盖表不循环）" "✓";; *) say "overrides-fetch-loop.mjs（覆盖表不循环）" "✗ $ovl"; fail=1;; esac
# 被盖住即停手（2026-12-09 保留下来的净收益改动：切到对话时停轮询与重绘）。
pidle=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/page-idle-while-covered.mjs 2>&1 | tail -1)
case "$pidle" in *✓*) say "page-idle-while-covered.mjs（被盖住即停手）" "✓";; *) say "page-idle-while-covered.mjs（被盖住即停手）" "✗ $pidle"; fail=1;; esac
# 页面传输开销（2026-12-09：字体独立可缓存 + gzip 68%）。
# 页面里每个 <script> 必须能解析：压注释时删掉 /* 开头会让整页脚本全挂（2027-01-02 亲历）。
usyn=$(cd "$JY" && timeout 60 node tools/verify/ui-script-syntax.mjs 2>&1 | tail -1)
case "$usyn" in *✓*) say "ui-script-syntax.mjs（页面脚本可解析）" "✓";; *) say "ui-script-syntax.mjs（页面脚本可解析）" "✗ $usyn"; fail=1;; esac
upay=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/ui-payload.mjs 2>&1 | tail -1)
case "$upay" in *✓*) say "ui-payload.mjs（页面开销/gzip）" "✓";; *) say "ui-payload.mjs（页面开销/gzip）" "✗ $upay"; fail=1;; esac
# 渠道官网链接（2026-12-08 用户要求：各渠道最底下加上官网）。
chp=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/channel-homepage.mjs 2>&1 | tail -1)
case "$chp" in *✓*) say "channel-homepage.mjs（渠道官网）" "✓";; *) say "channel-homepage.mjs（渠道官网）" "✗ $chp"; fail=1;; esac
# loomy/raccoon 每账号首字预算真的生效（2026-12-08 报障：「两个号 19 秒该 38 秒就跳，却等满 59 秒」）。
lsb=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/loomy-send-budget.mjs 2>&1 | tail -1)
case "$lsb" in *✓*) say "loomy-send-budget.mjs（每账号首字预算）" "✓";; *) say "loomy-send-budget.mjs（每账号首字预算）" "✗ $lsb"; fail=1;; esac
# 派发时间线必须落盘（2026-12-08：没重启、记录却莫名消失 ⇒ 100 轮存盘 + 满了自动顶）。
dtp=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/dispatch-trace-persist.mjs 2>&1 | tail -1)
case "$dtp" in *✓*) say "dispatch-trace-persist.mjs（时间线落盘）" "✓";; *) say "dispatch-trace-persist.mjs（时间线落盘）" "✗ $dtp"; fail=1;; esac
# 目录内容没变就不广播（2026-12-08 用户要求「改 B」：切模型卡十几秒的根因之一）。
cbd=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/catalog-broadcast-dedup.mjs 2>&1 | tail -1)
case "$cbd" in *✓*) say "catalog-broadcast-dedup.mjs（内容没变不广播）" "✓";; *) say "catalog-broadcast-dedup.mjs（内容没变不广播）" "✗ $cbd"; fail=1;; esac
# 诊断时间线折叠（2026-12-08 用户要求：诊断里连续成功也要折成抽屉，像调用记录那样）。
dtf=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/diag-trace-fold.mjs 2>&1 | tail -1)
case "$dtf" in *✓*) say "diag-trace-fold.mjs（诊断时间线折叠）" "✓";; *) say "diag-trace-fold.mjs（诊断时间线折叠）" "✗ $dtf"; fail=1;; esac
# 冷帧链路名 + 每日本机/局域网拆分（2026-12-08）。
cnls=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/combo-name-and-lan-split.mjs 2>&1 | tail -1)
case "$cnls" in *✓*) say "combo-name-and-lan-split.mjs（链路名/局域网拆分）" "✓";; *) say "combo-name-and-lan-split.mjs（链路名/局域网拆分）" "✗ $cnls"; fail=1;; esac
# 动态冷却 + 账号级预算全路径 + 肖恩会话缓存 + 渠道卡冷却显示（2026-12-07）。
cdu=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/cooldown-and-upstream.mjs 2>&1 | tail -1)
case "$cdu" in *✓*) say "cooldown-and-upstream.mjs（动态冷却/上游压力）" "✓";; *) say "cooldown-and-upstream.mjs（动态冷却/上游压力）" "✗ $cdu"; fail=1;; esac
# 读到余额 0 要显示「额度用尽」+ 候选构成（8 个成员为什么只进了 6 个）。
zbc=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/zero-balance-and-candidates.mjs 2>&1 | tail -1)
case "$zbc" in *✓*) say "zero-balance-and-candidates.mjs（余额0/候选构成）" "✓";; *) say "zero-balance-and-candidates.mjs（余额0/候选构成）" "✗ $zbc"; fail=1;; esac
# 准备阶段预热（2026-12-07：发消息卡十几秒 ⇒ 后台把准备提前做好）。
pwout=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/prepare-prewarm.mjs 2>&1 | tail -1)
case "$pwout" in *✓*) say "prepare-prewarm.mjs（准备阶段预热）" "✓";; *) say "prepare-prewarm.mjs（准备阶段预热）" "✗ $pwout"; fail=1;; esac
# 渠道列表循环里的「声明先于使用」（2026-12-06：adapter 的 TDZ 让超时兜底静默失效、模型数反而变 0）。
tdzout=$(cd "$JY" && timeout 60 node tools/verify/channels-tdz.mjs 2>&1 | tail -1)
case "$tdzout" in *✓*) say "channels-tdz.mjs（渠道循环声明顺序）" "✓";; *) say "channels-tdz.mjs（渠道循环声明顺序）" "✗ $tdzout"; fail=1;; esac
alog=$(cd /tmp && timeout 120 node "$JY/tools/verify/apply-probe.mjs" "$JY/lib/client/jet-hub.js" 2>&1 | grep '指纹' | sed 's/.*指纹: //')
# ⚠️ 基线随「行为真的有变」而升级，必须写明理由（否则这个闸门只会逼人改数字）：
#   v1.5.0 → v2.0.3（2026-12-09）：主面板注册改为 `JetHubMainPanelWithLayout` +
#   `inject: () => ({ rpcCall, layout })`，用于让账号中枢知道自己是否被会话页替换。
#   逐条比对过 apply 日志：**行为事件与顺序完全一致**，指纹变化只来自行号位移
#   （新增代码把 rpcCall 从 5334 行推到 5449 行）。
base=$(grep '指纹' "$JY/tools/verify/baseline/apply-log.v2.0.3.txt" 2>/dev/null | sed 's/.*指纹: //' || echo ebcdce2d4d43acec)
[ -z "$base" ] && base=ebcdce2d4d43acec
[ "$alog" = "$base" ] && say "apply 行为指纹" "✓ $alog" || { say "apply 行为指纹" "✗ $alog (期望 $base)"; fail=1; }

# 链路诊断：恢复冷却（全部 / 单渠道）+「正在排序」顺序表（2026-12-13 用户要求）。
rdo=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/diag-cooldown-reset-order.mjs 2>&1 | tail -1)
case "$rdo" in *✓*) say "diag-cooldown-reset-order.mjs（恢复冷却/正在排序）" "✓";; *) say "diag-cooldown-reset-order.mjs（恢复冷却/正在排序）" "✗ $rdo"; fail=1;; esac
# 模型开关落库后必须广播目录变更（2026-12-13 报障：选择器要重启才更新）。
mtb=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/model-toggle-broadcast.mjs 2>&1 | tail -1)
case "$mtb" in *✓*) say "model-toggle-broadcast.mjs（模型开关广播）" "✓";; *) say "model-toggle-broadcast.mjs（模型开关广播）" "✗ $mtb"; fail=1;; esac
# 商汤签到现在要过人机验证 ⇒ 必须如实说「去点」，不能糊「无法确认」（2026-12-13 报障）。
rdc=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/raccoon-daily-claim-status.mjs 2>&1 | tail -1)
case "$rdc" in *✓*) say "raccoon-daily-claim-status.mjs（商汤签到状态）" "✓";; *) say "raccoon-daily-claim-status.mjs（商汤签到状态）" "✗ $rdc"; fail=1;; esac
# peer 范围必须覆盖声称支持的每个 DSH 运行时（2026-12-14 报障：远端 0.3.0-rc.1
# 上插件整包被跳过、显示「不支持运行」—— 兼容判定只看 manifest，写漏一个版本就装不上）。
# ⚠️ 本闸门读的是 package.json 本身，所以要在 $JY 下跑（不是 $HARNESS）。
prr=$(cd "$JY" && timeout 30 node tools/verify/peer-range-covers-runtime.mjs 2>&1 | tail -1)
case "$prr" in *ok*) say "peer-range-covers-runtime.mjs（运行时范围覆盖）" "✓";; *) say "peer-range-covers-runtime.mjs（运行时范围覆盖）" "✗ $prr"; fail=1;; esac
# 选择器只列有账号的渠道 + 停用后即时刷新 + 脚本错误自愈（2026-12-14 用户三条要求）。
pars=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/picker-account-refresh-scripterr.mjs 2>&1 | tail -1)
case "$pars" in *✓*) say "picker-account-refresh-scripterr.mjs（选择器/停用刷新/错误自愈）" "✓";; *) say "picker-account-refresh-scripterr.mjs（选择器/停用刷新/错误自愈）" "✗ $pars"; fail=1;; esac
# 渠道「只连接、不领取」（2026-12-14 用户要求：与冻结、停用模型三件互不覆盖）。
ccd=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/channel-claim-disabled.mjs 2>&1 | tail -1)
case "$ccd" in *✓*) say "channel-claim-disabled.mjs（只连接不领取）" "✓";; *) say "channel-claim-disabled.mjs（只连接不领取）" "✗ $ccd"; fail=1;; esac
# 商汤：设备号自动派生（存量+新增账号都覆盖）+ 多账号错开发请求（2026-12-14）。
rds=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/raccoon-device-and-stagger.mjs 2>&1 | tail -1)
case "$rds" in *✓*) say "raccoon-device-and-stagger.mjs（设备号/错开请求）" "✓";; *) say "raccoon-device-and-stagger.mjs（设备号/错开请求）" "✗ $rds"; fail=1;; esac
# 占位小球可调（2026-12-13 用户要求：点那颗球就能改大小，别再顶输入框）。
pcs=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/pending-chip-size.mjs 2>&1 | tail -1)
case "$pcs" in *✓*) say "pending-chip-size.mjs（占位小球可调）" "✓";; *) say "pending-chip-size.mjs（占位小球可调）" "✗ $pcs"; fail=1;; esac
# 真胶囊（显示积分/余额那颗）可调（2026-12-17 用户要求：它也顶输入框，改成可调大小）。
cps=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/cap-pill-size.mjs 2>&1 | tail -1)
case "$cps" in *✓*) say "cap-pill-size.mjs（积分胶囊可调）" "✓";; *) say "cap-pill-size.mjs（积分胶囊可调）" "✗ $cps"; fail=1;; esac
# 抽屉返回层级：选择器/诊断关闭回到路由链路（2026-12-18 用户报障）。
drb=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/drawer-back.mjs 2>&1 | tail -1)
case "$drb" in *✓*) say "drawer-back.mjs（抽屉返回层级）" "✓";; *) say "drawer-back.mjs（抽屉返回层级）" "✗ $drb"; fail=1;; esac
# 展开面板内按钮配色（2026-12-18 用户报障：签到按钮是纯白，跟深色卡片不搭）。
cbt=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/capsule-button-theme.mjs 2>&1 | tail -1)
case "$cbt" in *✓*) say "capsule-button-theme.mjs（面板按钮配色）" "✓";; *) say "capsule-button-theme.mjs（面板按钮配色）" "✗ $cbt"; fail=1;; esac
# 字节（TRAE）对话身份：必须发 15 位设备号 + 64 位机器指纹（2026-12-18 用户报障）。
tci=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 60 node dsh-providers-jy/tools/verify/trae-chat-identity.mjs 2>&1 | tail -1)
case "$tci" in *✓*) say "trae-chat-identity.mjs（TRAE 对话身份）" "✓";; *) say "trae-chat-identity.mjs（TRAE 对话身份）" "✗ $tci"; fail=1;; esac
# TRAE 4011 同账号退避重试 + 冷却收紧（2026-12-19 用户报障「时通时不通」）。
trr=$(cd "$HARNESS" && HOME="$HARNESS" DSH_HOME="$HARNESS/.dsh" DSH_JET_HUB_STATE_DIR="$RUN_STATE_DIR" timeout 90 node dsh-providers-jy/tools/verify/trae-4011-retry.mjs 2>&1 | tail -1)
case "$trr" in *✓*) say "trae-4011-retry.mjs（4011 退避重试）" "✓";; *) say "trae-4011-retry.mjs（4011 退避重试）" "✗ $trr"; fail=1;; esac
# UI 转义审计（2026-12-21 三轮排查：模型名/昵称/上游文案拼 innerHTML 与 onclick）。
ues=$(cd "$JY" && timeout 30 node tools/verify/ui-escape-audit.mjs 2>&1 | tail -1)
case "$ues" in *✓*) say "ui-escape-audit.mjs（UI 转义审计）" "✓";; *) say "ui-escape-audit.mjs（UI 转义审计）" "✗ $ues"; fail=1;; esac
# import 副作用守卫（2026-12-21 三轮排查实锤事故：import 迁移脚本直接改了用户数据）。
ims=$(cd "$HARNESS" && timeout 120 node dsh-providers-jy/tools/verify/import-has-no-side-effects.mjs 2>&1 | tail -1)
case "$ims" in *✓*) say "import-has-no-side-effects.mjs（import 不写盘）" "✓";; *) say "import-has-no-side-effects.mjs（import 不写盘）" "✗ $ims"; fail=1;; esac
# 检查更新 + 一键更新（2026-12-20 用户要求，参考 dsh-xdpool）。
upd=$(cd "$JY" && timeout 60 node tools/verify/update-check.mjs 2>&1 | tail -1)
case "$upd" in *✓*) say "update-check.mjs（检查更新/一键更新）" "✓";; *) say "update-check.mjs（检查更新/一键更新）" "✗ $upd"; fail=1;; esac
utg=$(cd "$JY" && timeout 60 node tools/verify/update-tgz-install.mjs 2>&1 | tail -1)
case "$utg" in *✓*) say "update-tgz-install.mjs（tgz更新/按钮状态）" "✓";; *) say "update-tgz-install.mjs（tgz更新/按钮状态）" "✗ $utg"; fail=1;; esac
car=$(cd "$JY" && timeout 60 node tools/verify/capsule-active-refresh.mjs 2>&1 | tail -1)
case "$car" in *✓*) say "capsule-active-refresh.mjs（活跃渠道联动刷新）" "✓";; *) say "capsule-active-refresh.mjs（活跃渠道联动刷新）" "✗ $car"; fail=1;; esac
ael=$(cd "$JY" && timeout 60 node tools/verify/account-expiry-lock.mjs 2>&1 | tail -1)
case "$ael" in *✓*) say "account-expiry-lock.mjs（账号精确到期/锁轮）" "✓";; *) say "account-expiry-lock.mjs（账号精确到期/锁轮）" "✗ $ael"; fail=1;; esac
uon=$(cd "$JY" && timeout 60 node tools/verify/update-open-notice.mjs 2>&1 | tail -1)
case "$uon" in *✓*) say "update-open-notice.mjs（打开弹更新提示）" "✓";; *) say "update-open-notice.mjs（打开弹更新提示）" "✗ $uon"; fail=1;; esac
# 「前往更新」按钮：更新提醒里点它 → postMessage → 宿主 openBundle 跳插件详情页（2027-01-02）。
ujd=$(cd "$JY" && timeout 60 node tools/verify/update-jump-detail.mjs 2>&1 | tail -1)
case "$ujd" in *✓*) say "update-jump-detail.mjs（更新提醒跳插件详情页）" "✓";; *) say "update-jump-detail.mjs（更新提醒跳插件详情页）" "✗ $ujd"; fail=1;; esac
nus=$(cd "$JY" && timeout 60 node tools/verify/no-undef-scope.mjs 2>&1 | tail -1)
case "$nus" in *✓*) say "no-undef-scope.mjs（未声明变量引用）" "✓";; *) say "no-undef-scope.mjs（未声明变量引用）" "✗ $nus"; fail=1;; esac
cpo=$(cd "$JY" && timeout 60 node tools/verify/capsule-pool-current-only.mjs 2>&1 | tail -1)
case "$cpo" in *passed*) say "capsule-pool-current-only.mjs（胶囊刷新targets与currentOnly）" "✓";; *) say "capsule-pool-current-only.mjs（胶囊刷新targets与currentOnly）" "✗ $cpo"; fail=1;; esac
bcl=$(cd "$JY" && timeout 60 node tools/verify/badge-cache-linkage.mjs 2>&1 | tail -1)
case "$bcl" in *passed*) say "badge-cache-linkage.mjs（胶囊三层缓存联动穿透）" "✓";; *) say "badge-cache-linkage.mjs（胶囊三层缓存联动穿透）" "✗ $bcl"; fail=1;; esac
act60=$(cd "$JY" && timeout 60 node tools/verify/active-state-60s.mjs 2>&1 | tail -1)
case "$act60" in *passed*) say "active-state-60s.mjs（60秒真活跃窗口与标签保持）" "✓";; *) say "active-state-60s.mjs（60秒真活跃窗口与标签保持）" "✗ $act60"; fail=1;; esac
ccb=$(cd "$JY" && timeout 60 node tools/verify/credits-chart-bipolar.mjs 2>&1 | tail -1)
case "$ccb" in *passed*) say "credits-chart-bipolar.mjs（积分正负零轴柱状图）" "✓";; *) say "credits-chart-bipolar.mjs（积分正负零轴柱状图）" "✗ $ccb"; fail=1;; esac
echo
[ "$fail" = "0" ] && echo "全部通过。" || echo "有失败项，先别提交，检查上面 ✗。"
exit "$fail"
