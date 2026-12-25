# 变更记录

## 2.5.22 — 2026-12-26

- **修复「今日不再提醒」误压后续新版本**：原先只记录日期，导致「今天对旧版本点了今日不再提醒，后来出了新版本也不提醒」。
  现在记录「日期 + 当时对应的版本号」，**只对被点的那个版本今天不再提醒**；一旦线上出了新版本号，当天立即恢复提醒（重启 DSH 也不受影响）。

## 2.5.21 — 2026-12-25

- **一键更新改为下载 Release 正式安装包 `.tgz` 安装**（原 `github:仓库#tag` 由 pnpm 拉仓库源码，实测 `codeload` 常超时断流）。
  - 多通道轮换（国内加速镜像优先 + GitHub 直连兜底），curl 下载带低速掐断（连续 6 秒低于 20KB/s 自动换连接重试）。
  - **官方 SHA-256 + 字节数强校验**（摘要从官方 `api.github.com` 获取，防第三方镜像篡改）+ 包内版本号核对；失败保留原配置并回退。
- **修复更新按钮状态显示**：点「一键更新」后保持同一按钮显示「正在更新中…」并置灰（原先会跳回「检查更新」置灰）；完成后显示「已更新」置灰，重启 DSH 后恢复。

## 2.5.20 — 2026-12-25

- **修复「更新插件后第一次打开不弹更新详情」**：改为按「已通知过的版本」判断升级，升级后第一次打开必弹一次简介；
  点「知道了」落盘记录，重启插件、重启 DSH 都不再弹，直到下一个新版本。
- **更新简介新增兜底**：GitHub Release 拉不到或还没发版时，自动读取 CHANGELOG 对应版本段落，不再出现空白详情。
- **公告与更新简介拉取改为稳妥双源并发**：jsDelivr 与 GitHub raw 并发请求，CDN 旧缓存不会拖慢或盖住新公告；更新简介与公告均有本地缓存兜底，网络波动/断网时也能显示。
- **已更新简介的只弹一次判据兼容旧状态文件**，修复「升级后首次不弹」与「新装误弹」。

## 2.5.19 — 2026-12-24

### 重要修复（2.5.19 崩溃事故）

- **修复 2.5.19 公告定时器里误写 `bridge`（`apply` 中无此变量，实际叫 `uiBridge`）**：
  导致引擎重启 30 秒定时器触发时 `ReferenceError: bridge is not defined`，引擎进程退出（code 1）。
- 新增全量守卫 `tools/verify/no-undef-scope.mjs`：用 acorn 对 `lib/` 全部模块做词法作用域分析，
  任何未声明变量引用（含闭包/定时器回调内部）直接判回归失败（已用本次 `bridge` bug 反向验证能抓到）。

### 通知公告与版本简介

- **更新提醒里附新版本简介**：`checkForUpdate` 从 GitHub Release `body` 提取纯文本摘要
  （`summarizeReleaseBody`：去图片/HTML/链接地址、限长 700 字），更新弹窗直接展示。
- **更新完成后第一次打开弹一次「已更新到 vX」简介**：只弹一次，点「知道了」落盘
  `lastSeenVersion` 到后端 `notice-state.json`；**重启插件、重启 DSH 都不再弹**，
  直到下一个新版本。新装用户首次初始化不弹。
- **投递公告（读仓库 `notice.json`）**：仓库根目录新增 `notice.json`
  （`id` / `title` / `content`）。插件启动 30 秒拉第一次、之后每 30 分钟定时拉
  （jsDelivr 优先，失败退 GitHub raw，30 分钟缓存）。
  出现与本地 `lastNoticeId` 不同的非空 `id` ⇒ 弹一次公告；点「知道了」落盘 `lastNoticeId`，
  **重启插件、重启 DSH 都不再弹**，直到投递新 `id` 的公告。空 `id` 表示无公告。
- 已读/静音状态**全部由后端文件保存**，不再依赖 `localStorage`（跨源不共享、清缓存会丢）。
- 三种弹窗共用一个组件按优先级依次弹出：**投递公告 → 更新后简介 → 新版本提醒**。
- 新增网关接口 `GET /notices`、`GET /notices/version-notes`、`POST /notices/ack`。

## 2.5.18 — 2026-12-24

### 胶囊与链路文案修正

- **胶囊面板第二行改为「该渠道正在用的真实模型」**（用户报障：「使用链路时……只显示 combo:1」）。
  - 聚合适配器新增 `activeTarget()` 与 `activeModelByModel`：提交候选时同时记下 `target.realId`；
    候选失败回滚时**渠道与模型一起回滚**。
  - `aggregate.activeProvider` 端点回 `{ provider, model }`。
  - 聚合场景下拿不到真实模型时**不显示**，不再退回印出 `combo:xxx` 内部 id。
- **链路卡片副标题「命中」改为「首选」**，模型改用展示名（`dfmodel` → `DeepSeek-Flash`）：
  原文案会被误读成「本轮真正命中了它」，而它其实只代表第一步。

### 打开插件时弹更新提示

- 面板打开时自动检查新版本，发现新版本弹出提示：
  指引前往「DSH 插件 → 管理本插件组件与介绍」处更新。
- 支持勾选**「今日不再提醒」**（按本地日期记，勾选并点「已知晓」后今日内不再弹）；
  未勾选只点「已知晓」则本次关闭、下次仍提醒。
- 检查失败 / 无新版本静默不弹。
- 新增网关接口 `GET /update/check`（复用 `update-check` 的 10 分钟缓存）与守卫
  `tools/verify/update-open-notice.mjs`。

## 2.5.17 — 2026-12-21

**三轮全面排查：修 9 处真实缺陷（含 1 处高危），新增 3 条回归闸门。**

### 高危

- **`migrate-ofm-accounts.js` import 即执行**：该脚本原先裸调 `main()`，
  任何人 `import` 它都会立刻对真实用户数据跑一次 OFM 账号迁移。
  实测发生：给当前账号池写进 12 个迁移账号、并改写 `.credentials.yaml`
  （靠脚本自留的 `.bak-迁移前-*` 才逐字节恢复）。
  ⇒ 加 main 守卫，只有 `node lib/migrate-ofm-accounts.js` 直接运行才执行。
  ⇒ 新增闸门 `tools/verify/import-has-no-side-effects.mjs`：在一次性 `DSH_HOME`
  下 import 全部模块，前后比对文件指纹，任何写盘立刻红。

### 安全

- **UI 三处未转义的外部输入**（模型 ID / 账号昵称 / 上游错误文案直接拼 `innerHTML`）。
  新增全局 `window.__esc`；顺带把页面里三份转义实现统一成一份
  （原来两处局部 `esc` 的转义集合都不含引号）。
- **`onclick` 里的 JS 字符串上下文**：链路成员的「参数」入口原来只用
  `replace(/'/g, ...)`，双引号仍能闭合属性、反斜杠能吃掉转义 ⇒ 改走
  `JSON.stringify` + HTML 转义。
- 新增闸门 `tools/verify/ui-escape-audit.mjs`。

### 数据一致性 / 并发

- **固定临时文件名 ×2**（`points-ledger.js` / `capability-probe.js`）：多 profile 并发写
  会互相覆盖，落盘可能是别人的半截数据 ⇒ 改为 `<path>.<pid>.<uuid>.tmp` + 原子 rename
  （与 `records-ledger` / `jet-hub-store` 的既有写法对齐）。
- **一键更新并发无互斥**：`update.install` 是公开 RPC，两个页面同时点会各备份、
  各改 `package.json`、各跑一次 pnpm ⇒ 加进程内互斥。
- **更新备份无限累积**：每次更新在 profile 里留一份 `.bak-update-*`，从不清理
  ⇒ 只保留最近 3 份。
- **非 semver tag 被当成新版本**（如 `nightly-build`）⇒ 生成无法安装的更新提示。
  已改为校验失败即报错。

### 可见性（台账 P4 / P6）

- **档位降级完全静默**：界面选 high、实际发的是上游默认，哪里都看不出来
  ⇒ 三个降级分支各加一条日志，**下发行为不变**。
- **模型名后缀误导**：`· toter` 会被读成「这次用了 toter」，实际只是首选
  ⇒ 改为 `· 首选 toter`。

### 其他

- 3 处 `catch {}` 改为留痕（`autoclaw-oauth.js`）。
- README 模型数「551」改为「500+」（实测网关 242 条、健康接口 174，随上游变动）。
- `CHANGELOG.md` 移出发布包（417KB，占包体积约 9%，无任何代码/闸门读它）。
  ⚠️ `tools/pack.sh` 是手写 tar，不走 `files` 白名单 ⇒ 必须显式 `--exclude`。
- 删除 6 个无对应源码的 devDependencies（`vitest` / `typescript` / `esbuild` /
  `tsx` / `cross-env` / `@types/node`：仓库里没有 tsconfig、没有测试文件、
  没有 test 脚本，这些名字只出现在注释里）。

### 说明

`delay`（4 处）与 `cookieOf` / `cookieFrom`（各 2 处）经核查**实现并不等价**
（有的带 signal 中止、有的允许注入 sleep、有的有 `Math.max(0, ms)` 保护；
cookie 解析各自调用本模块的 normalize），故**未合并**。

## 2.5.16 — 2026-12-20

**插件详情页卡片新增「检查更新 / 一键更新」。**

参考 dsh-xdpool 的 update-check / update-install 实现：

- **检查更新**：匿名请求 GitHub `releases/latest`，与 `package.json` 的 version 比对，结果缓存 10 分钟；卡片打开时自动查一次，也可点「检查更新」强制重查。
- **一键更新**：发现新版本时卡片上出现「一键更新」按钮 → 后台定位 profile 目录 → 备份 `package.json` / `pnpm-lock.yaml` → 把本插件依赖 spec 改成 `github:fjyfyj/dsh-aggregation-free-jy#v<latest>` → 跑 `pnpm install` → 失败自动回滚。
- **重启提示**：更新成功后提示「完全重启 DSH 后生效」（插件无法自己重启宿主进程）。
- 新增 `lib/update-check.js`，RPC 新增 `update.check` / `update.install`；新闸门 `tools/verify/update-check.mjs`。
- 顺手压缩 `docs/screen*.jpg`（880K → 396K），包体积回到闸门阈值以内。

## 2.5.15 — 2026-12-20

**面板改成一整块滚动；尺寸抽屉按四组重排且显示与实际一致；聚合链路「余额查不到」不再一票否决。**

### 一、胶囊面板改成一整块滚动

用户：「我只要调那个尺寸之后，它的那个显示字体就会有一些地方遮挡起来……你可以把它弄成一整块面板吗？」

**根因**：「其他渠道列表」与「账号明细 / 签到结果」各有一个**按缩放折算过的固定高度**
（`--capv-body-h` / `--capv-sec-h`），而字号是固定 px。缩放调小 ⇒ 可视区变矮、字宽不变
⇒ 一行字被切成只剩底部一截。

**改法**：内部分区一律 `overflow: visible`，只留 `.dim-jh-capPanel` 一个滚动容器；
面板高度上限改成按「固定部分 + bodyH」算并夹在 `240px / 62vh / 560px`。
新闸门 `capsule-panel-single-scroll.mjs`。

### 二、尺寸抽屉按四组重排

用户：「一眼望过去都是蒙蒙的，都不知道是调啥，哪个该怎么调？而且它显示的也与它实际的不符。」

旧版把 6 个滑杆 + 3 个档位组平铺成一条长龙，且派生值在三个地方各算一遍、
行数还按 `bodyH / 26` 瞎估。现在：

- 分成 **预设 / 面板尺寸 / 两颗胶囊 / 保存** 四组，各带编号与标题；
- 每个可调项是独立卡片：名字 + 当前值 + 滑杆 + 上下限 + 一句解释；
- 所有派生值走唯一的 `capSummary()`，与客户端 `wrapPopover` 的算法逐项对齐
  （实测默认 292×242、拉满 374×242、最小 189×240 三档完全一致）；
- 顶部设置页小字与保存回执也读同一口径。

新闸门 `capsule-sheet-layout.mjs`（含真跑 `capSummary` 与客户端口径对账）。

### 三、聚合链路「余额查不到」不再一票否决

用户：「通常是在我关手机的时候……报错：7 家渠道全是『余额查不到』。」

**根因**：探测有自己的 **8 秒硬预算**（`EXPIRY_PROBE_BUDGET_MS`），而 App 从后台恢复到
前台的头几秒网络栈还在重建 ⇒ 探针在预算内拿不到任何结果 ⇒ 全折算成 `UNUSABLE`
⇒ 候选表空。更糟的是 `UNUSABLE` 还会被缓存 60 秒（`EXPIRY_CACHE_TTL_MS`）。

注意**不是网络断了**（模型调用本身通），是「探针没等到结果」被当成了「这家不能用」。

**改法**：`balance-unknown` 降级成 `NEVER` —— **可当选、排最后**（与
`buddy-balance-selector.js` 2026-11-04 修过的同型问题同一取向）。
`exhausted`（确认用尽）与 `no-account`（没账号）**仍剔除**，那是确定事实。
降级留痕 `balance-downgraded`，面板/报错能看出这轮是按猜的排的。
环境变量 `DSH_AGGREGATE_EXPIRY_UNKNOWN=reject` 可切回旧行为做对照。

新闸门 `aggregate-balance-unknown-downgrade.mjs`。回归 129 项全过。


## 2.5.14 — 2026-12-19

**排队默认等待收紧到 20 秒；修「胶囊刷新了、数字不变」；介绍文档全部重写。**

### 一、排队等待默认值 2 分钟 → 20 秒

用户：「把那个排队默认等待时间改成 20 秒。」

`normalizeQueueWaitTimeoutMs` 的 `DEFAULT` 与 Qoder 适配器的
`DEFAULT_QUEUE_TIMEOUT_MS` 同步改成 `20_000`，界面缺值回退、恢复默认按钮、
高级模式提示文案一并改。0 = 不等、上限 30 分钟这两条语义不变。

理由：排队期间渠道**不产出任何帧**，界面只显示「思考中」，与卡死完全同形。
等 20 秒还排不上就该换下一个候选，而不是让用户干等。

### 二、胶囊「刷新」不同步折叠态数字（用户报障）

> 「明明插件里面它的那个积分余额已经刷新了，但是这个胶囊的积分余额却还没刷新，
>   我点展开后的面板的刷新按钮，它也不变。」

**根因**：胶囊里有两份数据源 ——

| 位置 | 来源 | 缓存 |
|---|---|---|
| 折叠态数字 + 面板「当前渠道」大字 | `usage.badge` → `usageBadge` 的 `TtlCache` | **120 秒** |
| 面板「全池 / 其他渠道」列表 | `usage.pool` | 每次实时读内存 |

`usage.pool` 的 `force` 分支只更新了第二份（所以提示确实写着「已真拉 N 个渠道」），
徽标那份缓存一字节没动 ⇒ 用户看到最大的那个数字**纹丝不动**。

**修法**：

1. `force` 且真拉成功后，对每个有启用账号的渠道再走一次
   `usageBadge.read(id, { force: true })`（**复用徽标自己的实现**，不另写余额查询）；
2. 补刷后用 `buildCapsulePool` **重算合计**，否则「当前渠道变了、全池还是旧数」；
3. 前端 `refreshAll` 补上 `read.current()`，让折叠态与面板同时更新；
4. 预算仍是 25 秒，没有放宽。

新闸门 `capsule-refresh-sync.mjs`。

### 三、介绍文档重写

`README.md`、`docs/DETAIL.zh.md`、`docs/DETAIL.md`、两个 `locale/*.json` 的
`meta.description` 全部重写：功能按场景分章、交互（点击开面板 / 长按换字号）
写清楚、使用入门五步、已知限制改成正面表述。回归 126 项全过。


## 2.5.13 — 2026-12-19

**积分胶囊再小两档、进度条去掉、面板配色补全；字节渠道 4011 的真实成因与处置。**

### 一、积分胶囊档位下探到 7–11（默认 7）

用户：「最小的好像跟原来那个一样，我怕把输入框顶上去，应该能往小的弄」。
`capsule.pillFz` 从 9–11 扩到 **7–11**，默认落到 7；10 = 原来的大小。

### 二、真测进度条整个删掉

用户：「它还是不动的……太粗太宽了，去掉吧」。只保留「x/y（刚测完 某模型）」文字进度
与逐项明细（成功写成功、失败把原因写全）。

### 三、展开面板内不再有宿主白底

用户三次报障逐层深入：签到按钮 → 签到详情整块 → 那个关闭签到详情的小「×」。
面板里所有带 `--dsw-alias-bg-*` 的控件全部改成卡片配色（按钮、签到分区、
自动签到状态块、关闭按钮、偏好分段控件、渠道下拉框含 option）。
新闸门 `capsule-button-theme.mjs`。

### 四、选择器 / 诊断打叉回到路由链路

不再退回总览页；`closeModelPicker` 与新增的 `closeRouteDiag` 都按来源抽屉回退，
遮罩点击同样如此。新闸门 `drawer-back.mjs`。

### 五、字节（TRAE）4011 的真相

用户：「有时成功、有时不成功，有时弹 4011，是插件的问题还是上游的问题？」

**实测对照（真实账号，逐项隔离）**：

| 实验 | 结果 |
|---|---|
| `deepseek-v4.1-flash-1214` 发往 `chat_v3` | 成功 |
| 同一模型发往 `solo_work_lite` | 4001（该模型只在 chat_v3 的目录里） |
| 另一个模型 `deepseek-v4.1-flash` 同样跑 6 次 | 也有 1 次 4011 |
| 30 秒间隔连发 6 次 | 仍 3 次 4011（不是按分钟计的配额） |
| 普通体 / Max 模式体交替各 8 次 | 5/8 与 6/8，无显著差异 |
| **4011 之后原地重试** | **4–8 秒内恢复**（0.4s 失败 → 4.6s 成功） |

⇒ 4011 是上游随机的短时拒绝，与模型名、请求体形态、请求频率都无关。
**但插件把它放大成了一分钟黑障**：旧行为一命中就写 60 秒冷却 + 换号，两个账号
都被标记后，用户整整一分钟里每次请求都直接失败在「所有账号均在限流中」。

**修法**：

1. 4011 且未产出任何内容时，先在**同一账号**上退避重试 3 次（1.5s / 3s / 4.5s）；
2. 三次都失败才走原来的换号 + 冷却；
3. `soft-rate` 冷却从 60s 收紧到 **10s**（实测 4–8 秒恢复）。

新闸门 `trae-4011-retry.mjs`（含运行时：4011 → 同账号重试 → 成功且不写冷却）。

### 六、聚合分组名改成「顺序可调」

用户：「聚合（跨渠道临期优先）不太准确，应该改成可调顺序，因为并不是所有都是临期优先」。
`providerInfo().name` 改为 **聚合（跨渠道 · 顺序可调）**，两处报错提示同步。


## 2.5.12 — 2026-12-18

**字节（TRAE）渠道修好：对话身份改成官方客户端那套派生格式。**

### 用户报障

> 「我又把我最原先接触的 OFM dsh-our-free-model 那个插件下回来了，我发现它上面的
>   字节渠道可以正常的发消息，正常使用……我这个插件的字节渠道还是用不了，
>   你去参照一下他那个插件的那个字节是怎么做的。」

### 根因（对照 OFM 3.1.3 实测）

对话请求头里的身份原来直接发凭据里存的 **32 位 hex** `device_id` / `machine_id`；
而上游要的是官方客户端形态：`X-Device-Id` **15 位纯数字**、`X-Machine-Id` **64 位 hex**。
形态不对时上游一律回流内 `code=4011`（原文 "requests have exceeded the rate limit"），
看起来像限流 —— 于是换号、换模型、换通道、跨日全都无效（2.5.3 当初的结论就是被这个误导）。

OFM 的 `traeChatDeviceId` / `traeChatMachineId` 正是把凭据值**派生**成这两种形态。

### 实测证据

两个 TRAE 账号 × 同一模型 × 交替发：**旧头 4/4 全部 4011；新头 4/4 全部正常出字**。
另用本插件自己的 `TraeAdapter` 真实跑了一遍对话，正常收到 reasoning/text 块。

### 改动

- `lib/trae.js`：新增 `traeChatDeviceId` / `traeChatMachineId`（按 uid 确定性派生，
  已是合法形态则原样透传）；`traeSOLOHeaders` 改用它们。
- 签到头（`traeUgHeaders` / `traeCheckinHeaders`）**保持不变** —— 那是实测能签到成功的形态。
- 4011 文案更正：从「换账号/换模型都无效」改成「已按官方格式派生身份；仍出现通常是真限流」。
- 新闸门 `trae-chat-identity.mjs`（含透传、确定性、签到头不变、适配器真的调用）。

### 另外看到的（OFM 里有、本插件没有，等用户决定要不要）

- 模型排队（`isQueued` / `model_queued`）识别：上游排队时 OFM 会识别成「排队中」并带 retry 提示。
- 超大体请求裁剪：`TRAE_MAX_REQUEST_BYTES`（28MB）时按体积把历史图片替换成占位文本。
- 请求体固定带 `context_window_size` / `prompt_max_tokens` / 按会话的 `session_id`。


## 2.5.11 — 2026-12-18

**修抽屉返回层级 + 真测明细写全。**

### 一、选择器 / 诊断打叉回到路由链路，不再退回总览

用户报障：路由链路 → 点某条链路的某一步（或点添加模型）进「选择模型」，
不选直接点右上角打叉 ⇒ 退回总览页；点「诊断」再打叉 ⇒ 同样退回总览页。

根因：`pickModel` 与 `openRouteDiag` 第一步都调 `closeSheets()`，把底下的
`routeSheet` 一并关掉；关闭时 `querySelectorAll('.sheet.show')` 只剩自己，
关闭分支走 `closeSheets()` ⇒ 回到总览。

- `pickModel` 记下 `__sheetBack = { id: 'routeSheet' }`；`closeModelPicker`
  无论打叉 / 遮罩 / 选完，都重新 show `routeSheet` 并重画链路。
- `openRouteDiag` 记下 `__diagBack`；新增 `closeRouteDiag` 收起诊断、停掉
  5 秒轮询、重新 show `routeSheet`；诊断抽屉的打叉按钮与遮罩点击都走它。
- 新闸门 `tools/verify/drawer-back.mjs`。

### 二、真测连通 / 真测能力的进度与明细

用户反馈：进度条又宽又长；成功只写「连通成功」，失败的详情没写出来。

- **进度条整个删掉**（用户 2026-12-18 二次反馈「它还是不动的…太粗太宽了，去掉吧」）：
  只保留一句「x/y（刚测完 某模型）」的文字进度 + 逐项明细。
- 进度区新增**逐项明细**：每个模型一行，成功写「✓ 渠道 · 模型 连通成功/能力通过」，
  失败写「✗ 渠道 · 模型 连通失败/能力未通过：完整原因」（允许换行、不截断）。
- 明细在链路表重画后仍保留（`window.PROBE_STATE`），下一次开测才清空。
- 网关 `/models/probe-real`、`/models/probe-capabilities` 里残留的 `slice(0, 8)`
  改成 24，与前端 `PROBE_MAX=24` 和后端实现一致（否则 9 步以上链路只测前 8 个）。
- `probe-progress.mjs` 补断言：逐项明细、成功/失败标记、失败原因完整。

### 三、展开面板里所有白底块都压平（不只是按钮）

用户：「展开后那个签到、全部渠道签到，按钮为什么是白色的？不应该是和面板相同配色吗？」

根因：面板是固定深色卡片（`.dim-jh-capPanel`，`--capv-*` 变量），签到按钮却用宿主 token
（`--dsw-alias-bg-layer-2` 等）—— 浅色主题下就是近白底。原来只覆盖了圆角和 `:hover`。

- `.dim-jh-capPanel .dim-jh-badgeAction` 整套改成卡片配色：半透明白底 + 卡片描边 + `--capv` 字色，
  与「刷新」按钮同一套；
- 「全部渠道签到」作为主操作给品牌蓝半透明底，仍在卡片色系内；
- 用户第二次报障「**不只是按钮，它们下面那个签到详情整个背景也是白的**」⇒ 把面板内
  所有带宿主底色（`--dsw-alias-bg-*`）的块统一压平：签到分区（含签到详情回执）、
  自动签到状态块、订阅额度 / 订阅套餐行。面板内不再出现任何宿主白底；
- 用户第三次报障「那个**关闭签到详情的小 ×** 还是白的」⇒ 关闭按钮、偏好分段控件、
  渠道下拉框（含展开后的 option）也整套换成卡片配色；现在面板里不再有宿主白底控件；
- 新闸门 `capsule-button-theme.mjs`（按钮 / 白底块 / 关闭按钮 / 分段控件 / 下拉框）。

### 四、积分胶囊再小两档

用户：长按调胶囊尺寸，「最小的好像跟原来那个一样，我怕它把输入框顶上去，应该能往小的弄」。

- `capsule.pillFz` 档位从 9–11 扩到 **7–11**（7 最小 / 10 = 原来的大小 / 11 比原来大），
  默认从 9 改到 **7**；长按循环 7 → 8 → 9 → 10 → 11 → 7。
- 设置页同一组按钮、同一份字段；`cap-pill-size.mjs`、`pending-chip-size.mjs` 同步改判据。


## 2.5.10 — 2026-12-18

**修两处：长按胶囊其实没在调尺寸（被误限成「只能在插件里调」）；换档回执被截断改成浮动提示框。**

### 一、长按能直接调尺寸了

根因：`UsageBadgeActive` 没有从 props 解构 `writeCapsule`，`typeof writeCapsule !== "function"`
恒为真 ⇒ 长按永远走「尺寸要在插件里调：当前 N 号」分支，既不本地换档也不落库。
补上解构后长按（或桌面右键）当场轮换 9 / 10 / 11 号字，先本地生效再写 `usage.capsuleSize`，
失败回滚并提示。插件设置页的三档按钮照旧可用。

### 二、回执从同行文字改成浮动提示框

用户报障：长按后胶囊旁边那行字被截断（「尺寸要在插件里调：…」）。
- 删掉 `.dim-jh-dockNotice` 同行截断回执；
- 新增 `.dim-jh-capToast`：portal 到 `document.body`、fixed 定位、居中在输入框上方，
  允许换行不设省略号，`pointer-events: none`，不占输入行宽度、不顶输入框；
- 占位小球与真胶囊共用这个提示框；成功提示「胶囊 N 号」，失败提示「没存上：…」。

闸门 `cap-pill-size.mjs` 补断言：必须解构 `writeCapsule`、必须有 `renderCapToast`、
不得残留 `.dim-jh-dockNotice`。


## 2.5.9 — 2026-12-17

**积分胶囊也能调大小了；修好插件详情页的「详细声明无效」。**

### 用户报障

> 「那个显示分积分的胶囊……现在连那个积分显示的胶囊好像也是挺大的，把它也改成
>   可以改大小的那种吧，可以改尺寸那种，因为在我另个手机，那个显示积分的那个胶囊，
>   它还是一样把那个输入框顶上去了。」
> 「本机插件里面的那个插件介绍，它显示那个插件介绍的详细声明无效……在我这个手机和
>   另个手机都是一样。」

### 一、积分胶囊（`.dim-jh-cap`）可调尺寸

2.5.8 只把占位小球（「聚合 · 待发」）做成可调，真胶囊仍写死 `height:22px` +
`font-size:10px` ⇒ 同一台机器上「小的可调、大的依旧顶框」。

- 后端新增 `capsule.pillFz`（9–11，= 字号 px，默认 **9**；10 是原来的大小）。
  与占位小球的 `dockH`（7–10）**分开存**：两件东西可能同时出现，共用一档会互相连动。
- 聊天界面**点胶囊展开面板**（主操作保持原样），**长按 / 右键换档**（9 → 10 → 11 → 9 循环）；
  先本地生效再落库，失败回滚并给回执。
- CSS：真胶囊基类删掉写死的 `height`，子元素（`capVal` / `capUnit` / `capDot` / `gap`）
  一律用 `em` 跟父级字号走 —— 否则缩档只有外框变、字不变，宽度照样顶框。
- 插件设置页新增「积分胶囊大小」三档按钮，与后端同一份字段。
- 新闸门 `tools/verify/cap-pill-size.mjs`；`pending-chip.mjs` 里「真胶囊应保留 22px」
  那条旧断言随本次改动作废，改成「真胶囊也不许写死 height + 子元素用 em」。

### 二、插件详情「详细声明无效」

根因：`locale/zh.json` 的 `meta.detail` 指向 `docs/DETAIL.zh.md`（`en.json` 指向
`docs/DETAIL.md`），但**这两个文件从未存在** ⇒ DSH 读详情文档时抛
`DetailFailure: docs/DETAIL.zh.md, named by meta.detail, does not exist`，
插件详情页就显示「详细声明无效」。两台手机都装了同一个包，所以一样报。

- 新增 `docs/DETAIL.zh.md` 与 `docs/DETAIL.md`（面向用户的功能、安装、使用提示）。
- `tools/pack.sh` 不再排除 `docs/`：之前注释写着「docs 不进包」，会把 detail 文件
  一起丢掉，哪怕补了文件新装的用户还是报同一个错。实测 2.5.9 包内含两份 DETAIL。
- 已用 DSH 自己的 `readPackageDocument` 对已安装副本验证：能读出 `docs/DETAIL.zh.md`。


## 2.5.8 — 2026-12-17

**统一命名：一个插件只留一个名字（`dsh-aggregation-free-jy`），并自动迁移旧数据目录。**

### 用户报障

> 「我的这个插件好像搞了很多个名字，在仓库里面看，都不知道这插件到底叫啥名。」
> 「数据目录也改成那个名字，但别把之前的数据弄丢了。」

改名前插件有 **9 套名字**：包名 `dsh-aggregation-free-jy`、界面品牌 `JY First!`、
fiber 名 `codearts-auth`、patch 行 id `codearts-auth`、数据目录 `jet-hub/`、
schema 前缀两套（`dsh-providers-fjy/*` 与 `dsh-codearts-auth/*`）、设备 key 前缀 `fjy-`、
环境变量 `DSH_JET_HUB_*`。

### 改动

| 项 | 旧 | 新 |
|---|---|---|
| Cordis fiber 名 | `codearts-auth` | `dsh-aggregation-free-jy`（与包名一致） |
| 日志前缀 | `[codearts-auth]` | `[dsh-aggregation-free-jy]` |
| 数据目录 | `$DSH_HOME/jet-hub/` | `$DSH_HOME/dsh-aggregation-free-jy/` |
| schema 前缀 | `dsh-providers-fjy/*` / `dsh-codearts-auth/*` | `dsh-aggregation-free-jy/*` |
| 备份格式 | `dsh-codearts-auth/backup` | `dsh-aggregation-free-jy/backup`（旧格式仍接受） |
| 环境变量 | `DSH_JET_HUB_STATE_DIR` | `DSH_AGGREGATION_FREE_JY_STATE_DIR`（旧名继续生效） |
| 作者 | `fjy` | `fjyfyj` |

**保留不改**：界面品牌 `JY First!`（用户决定）；patch 行 id `codearts-auth`
（跨 patch 引用锚点，改了已安装用户的 `cordis.patch.yml` 会对不上）；
设备 key 前缀 `fjy-`（已发出去的 key 会失效）；内部 `Symbol.for` 键。

### 数据不丢（用户最担心的事）

- **首次启动自动迁移**：新目录不存在、旧目录存在时，把旧目录**复制**到新目录
  （`cpSync` 到临时目录再 `rename` 原子完成；失败清掉半截临时目录并退回旧目录读取，
  不会留下半截新目录让下次误判「已迁移」）。
- 旧目录 `jet-hub/` **原样保留**，不删任何数据 ⇒ 可随时回滚。
- 迁移幂等：新目录已存在就什么都不做；新目录已有数据时**不会被旧数据覆盖**。
- schema 读取兼容旧前缀（`capability-probes.json` 是唯一校验 schema 的 store，
  已显式兼容两套旧前缀；其余 store 本就读得宽松）。备份导入接受旧格式。

### 闸门

新增 `tools/verify/naming-unification.mjs`（4 组判据）：常量值；**真跑迁移**
（复制内容一致、旧目录保留、无残留临时目录、幂等、新目录不被覆盖、全新安装）；
schema 新旧兼容 + 写出新前缀；源码约束（必须 cpSync + rename）。
反向自检：去掉迁移复制 → 红；把目录名改回 `jet-hub` → 红。

### 回归

全量 **120 项通过**，`apply` 行为指纹 `4e8a95a6d3ee248e` 不变。

## 2.5.7 — 2026-12-17

**修复「额度确认用尽」与「查不到」的归因链（3 个真问题）。**

### 实测发现

1. `aggregate-adapter.js` 的 `rejectedWhy` 映射只认 `unknown` / `no-account`，
   **把 `lastReasonOf` 明确上报的 `exhausted` 丢掉了**（落到默认值）。
2. 同一个 `no-balance` 两处文案**相反**：拒绝原因说「额度已确认用尽（余额为 0）」，
   诊断标签说「查不到额度（可能已用尽）」。且拿不到归因时默认落 `no-balance`
   ⇒ 把「不知道」说成「确认用尽」。
3. `reportCause` 只接到了 buddy 系 / lobsterai / trae / qoder 四家，其余 8 家
   （accio、loomy、xlh、raccoon、codearts、zcode、officeace、modelscope）
   的折算原语在查询失败时直接 `catch` 返回 `UNUSABLE` ⇒ 探针看不到异常，一律判成
   `exhausted`。实测 accio 的 token 已过期（`NOT_LOGIN`），却被标成「额度已确认用尽」。

### 改法

- adapter 映射：`exhausted → no-balance`、`unknown → balance-unknown`、
  `no-account → no-account`；**默认改 `balance-unknown`**（拿不到归因不谎称用尽）。
- 标签表与面板文案统一：`no-balance` = 「额度已确认用尽（余额为 0）」，
  `balance-unknown` = 「余额查不到（不是额度用尽）」。
- 探针：`accountCause !== 'exhausted'` 一律按 `unknown` 处理（没上报成因也算查不到）。
- 所有折算原语补上 `reportCause`：loomy / xlh / toter / raccoon / accio / codearts /
  officeace / modelscope / marvis / autoclaw / monkeycode / baizhi / astudio /
  minimax / zcode / magicrew，并在 `provider-expiry.js` 全部透传。
- 新增闸门 `cause-attribution.mjs`（4 段判据 + 源码普查），反向自检通过。

### 回归

全量 **119 项通过**，`apply` 行为指纹 `4e8a95a6d3ee248e` 不变。

## 2.5.6 — 2026-12-17

**链路排序切换的界面提示同步成「免费优先 → 按积分到期排序」。**

### 报障

> 「你上面做的那个搞那个免费模型优先的，在你切换到那个到期积分优先的时候，
>   它产出那个提示你加一个免费优先，然后到按积分到期排序。」

2.5.5 把排序改成「免费优先 → 临期升序」并删掉了倍率判据，但界面上的提示还停在旧口径：
切换排序的 toast 写「自动挑快过期的先用」，幸运儿卡片写「同档再挑便宜的」。
提示与真实行为分叉 —— 用户照着提示理解，看不到免费优先这一层。

### 改法

| 位置 | 旧 | 新 |
|---|---|---|
| 切换排序 toast | 「…改为：自动挑快过期的先用」 | 「…改为：**免费优先 → 按积分到期排序**」 |
| 幸运儿卡片（已开启） | 「按『临期升序』排…同档再挑便宜的」 | 「按『**免费优先 → 按积分到期排序**』排…」 |
| 幸运儿开关 toast | 「按临期升序选号（越早作废先用）」 | 「按『免费优先 → 按积分到期排序』选号…」 |
| 排序按钮标签 | 「快过期优先」 | 「**免费→到期优先**」 |
| 幸运儿 note | 「…同档挑便宜的那家」 | 「…免费优先，再按积分到期排序」 |
| `index.js` 操作日志 | 「按临期升序选号，越早作废先用」 | 「免费优先 → 按积分到期排序选号」 |

顺手把 `raccoon-product.js` 里那条「倍率兜底」的历史注释补了一句说明：
倍率已不参与排序，但 `priceFactorFromName` 仍用于**判定免费**（返回 0 ⇒ 免费），
所以「兜底表写基线」的约定照旧成立。

### 闸门

新增 `tools/verify/rank-order-wording.mjs`，五段判据：切换 toast / 幸运儿卡片 /
幸运儿 toast 都必须含「免费优先」与「按积分到期排序」；用户可见文案不得再出现
「同档再挑便宜的」；按钮标签必须体现免费优先。**先剥注释再匹配**（文案在字符串里，
注释里的历史说明不算）。

反向自检：把 toast 改回旧文案 → 红；把幸运儿卡片改回旧文案 → 红。

### 回归

全量 **118 项通过**，`apply` 行为指纹 `4e8a95a6d3ee248e` 不变。

## 2.5.5 — 2026-12-17

**链路排序改成「免费优先 → 临期升序」，并移除跨渠道比倍率。**

### 报障

> 「你那个插件里面写的是，优先使用免费的模型，然后再到临期积分，然后再到久一点的积分。
> 但是好像我在链路里面使用的时候，你好像不会优先使用免费模型，就是我那个链路里
> 有一个免费的模型，但是好像都不是先从用它开始的。」
>
> 「我也不需要倍率升序，我只需要按临期积分，然后免费的有优先就行。因为每个渠道商的
> 积分倍率、它所消耗积分的标准都不一样，所以说我不要求按积分升序。」

### 实测：两条独立的成因

1. **比较器里根本没有「免费」这一档。** `rankCandidates` 是
   `a.expiry !== b.expiry ? a.expiry - b.expiry : a.price - b.price`
   —— 临期在前，倍率只是**同档临期内的兜底**。而链路建池时 `price` 被**硬编码成 0**
   （`aggregate-adapter` 的 `pool = combo.models.map(...)`），所以倍率兜底在链路上
   恒等 ⇒ **「免费优先」在链路里从来就没生效过**。
2. **就算排对了也会被压回末尾。** `#applyRankCache` 在 `rankCandidates` 之后还要
   按「天」归并重排一次（`withDayGrouping` 的稳定序逻辑），而免费模型通常
   `expiry = NEVER` ⇒ 命中「跨天时 `never` 永远排最后」那条规则。

用户那条链路正是这个形态：「Deepseek 4.1 Flash lian」（`order: expiry`，10 个成员），
其中 `workbuddy / deepseek-v4.1-flash` 的展示名是 `Deepseek-V4.1-Flash · x0.00→免费`，
排在候选序第 8 位。

### 修法

- **`rankCandidates` 新增第二判据「免费优先」**（`candidate.free === true` 排最前），
  临期降为第三判据；**删除倍率判据**（返回 0，交给稳定排序）。
- **`#applyRankCache` 的两条比较器各自加一份「免费优先」**：缓存命中分支与
  「按天归并」分支。这是必需的 —— 只改 `rankCandidates` 不足以让免费排第一
  （反向自检实测：去掉按天归并那条后，实际顺序是
  `["buddy","workbuddy","raccoon"]`，免费仍被压到最后）。
- **新增 `freeModelIdsOf(provider)`**：回查各渠道目录判定哪些模型免费。判据是
  `isFree === true` 或 `priceFactorFromName(name) === 0`（后者覆盖
  `· x0.00→免费`、`· 免费` 两种真实形态）。带 10 分钟缓存 + 2 秒独立预算。
- **拿不到目录时不猜免费**：失败沿用上一次的集合（没有就空集）⇒ 这一轮只是
  「不优先它」，绝不会把收费模型当免费先烧。

### 为什么倍率该删（不只是「没用」）

各家的「1 积分」不是同一种货币：buddy 的 1 点与实际扣费口径、WorkBuddy 的活动倍率、
Raccoon 的永久/临期分档都不同。把它们的 `x{倍率}` 放在一起比大小是**跨货币比价**，
得到的「便宜」没有意义 —— 用户这次的判断是对的。`price` 字段仍保留在候选上供徽标展示，
只是不再参与排序。

### 闸门

新增 `tools/verify/rank-free-first.mjs`，四段判据：

1. `rankCandidates` 纯函数行为（免费压过「今天到期」的付费；倍率不影响顺序；
   同为免费仍按临期；`UNUSABLE` 照旧剔除）；
2. **端到端**跑 `candidatesFor`，确认 `targets[0]` 就是免费渠道；
3. 目录读不出来时不得猜成免费；
4. 源码里不得再有按倍率排序的残留（**先剥注释再匹配** —— 不剥会把解释性注释误判）。

反向自检：删掉 `rankCandidates` 的免费判据 → 红；删掉「按天归并」的免费判据 → 红
（实测顺序 `["buddy","workbuddy","raccoon"]`）。

⚠️ 第一版闸门用的是假 provider 名（`paid1`/`freec`），它们不在
`WIRED_EXPIRY_PROVIDERS` 白名单 ⇒ 全部折算成 `NEVER` ⇒ 压根不走跨天比较，
删掉按天归并的免费判据**仍然全绿**。改用真名（`buddy`/`workbuddy` 在白名单内、
`raccoon` 不在）才复现出真实形态 —— 这是反向自检抓到的第六次假绿。

### 回归

全量 **117 项通过**，`apply` 行为指纹 `4e8a95a6d3ee248e` 不变。

## 2.5.4 — 2026-12-16

**一轮只读代码审查发现的 6 条问题，全部修完并各自配了闸门与反向自检。**

审查结论：**没有严重级问题**（数据丢失 / 永久死状态 / 竞态覆盖 / 鉴权绕过四类都
已有代际校验或串行链保护）。下面 6 条是中等与轻微级，逐条列出修法与被推翻的原判断。

### ① 网关请求体上限 300 MiB 会在手机上 OOM

`BODY_LIMIT` 原为 300 MiB —— 它是为容下 `maxMessageImageBytes = 200 MiB` 反推出来的。
但 `readJson` 的峰值内存是请求体的 **2~3 倍**（`Buffer.concat` 一份 + `toString('utf8')`
的 UTF-16 字符串一份 + 解析对象一份），300 MiB ⇒ 峰值 0.9~1.2 GB，足以把 DSH 进程
直接 OOM。而 `size > limit` 是**边读边判**的 ⇒ 上限本身就是内存峰值的硬约束。

- `BODY_LIMIT` 300 MiB → **80 MiB**
- `maxMessageImageBytes` 200 MiB → **48 MiB**（base64 形态 64 MiB + 16 MiB 余量）
- `readJson` 增加 `content-length` 预检：声明超大 body 时在读之前就回 413

闸门 `gateway-body-budget.mjs` 三段判据（够用 / 有界 / 预检在 `on('data')` 之前）。
反向自检：改回 300 MiB → 红；图片改回 200 MiB → 红；删掉预检 → 红。

### ② 网关主密钥留在浏览器可见的 URL 里

`jet-hub.js` 以 `?api=...&key=<主密钥>` 注入 iframe，而 `/ui/*` 免鉴权、302 还把 `key`
原样复制进 `Location`。该 key 同时是 `/v1/*` 的 Bearer 与 `/dsh/*` 的 `X-Device-Key`，
进 URL 就等于进地址栏、历史记录、WebView back-forward 缓存和任何一次截图。

`zhishu.html` 读完参数后 `history.replaceState` 把 `key` 从地址栏抹掉，值仍存
localStorage，功能不变；`api` 保留（用户要能看见连的是哪台）。
闸门 `key-not-in-url.mjs` 四条判据，反向自检：删掉 replaceState → 红。

> ⚠️ **未完成的部分**：一次性短时票据（key 不出现在 URL、改由加载后 postMessage 注入）
> 要同时改客户端注入和页面两处，风险大于收益，**本次不做**。上面这条只消除了
> 「用户可见的 URL」这一层暴露。

### ③ 适配器失败路径只有 `console.warn`，宿主不落盘

`buddy-adapter.js` 11 处、`lobsterai-adapter.js` 4 处。其中两条后果最重：

- `updateModelRateLimit` 写失败 ⇒ 冷却没落盘 ⇒ 该账号**照旧被反复选中**，每轮重撞；
- `markAccountPolicyBlocked` 写失败 ⇒ 封禁标记没落盘 ⇒ 该号继续被派发。

而这两种情况在日志界面里**一个字都没有**，只剩 stdout。改法：工厂从 `ctx.logger`
透传 logger，适配器统一走 `this.warn`（无 logger 时退回 console，**不静默丢日志**）；
`markPolicyBlockedAccount` 是模块级函数、拿不到 `this`，改为由调用方显式传入。

闸门 `adapter-host-logger.mjs`：源码断言 + **真跑一遍**（假 logger 驱动 `warn`，
断言两条调用都到达 logger、detail 被带上）。反向自检：删掉 logger 透传 → 红。

### ④ 设备 key 命中时每次请求都同步写盘

`touchDevice` → `save()` 走 `mkdirSync` + `writeFileSync` + `renameSync`（**同步 I/O**），
而它是在网关请求路径上以 `void ... .catch()` 调的 ⇒ 局域网设备每发一个请求就在
**流式响应中途**同步阻塞一次事件循环；并发下两个 `save` 各写 tmp 再 rename，
后到者覆盖先到者。

改为 **30 秒落盘节流**：`lastAt` / `ip` 每次都更新内存（`load()` 立刻可见），
同一设备 30 秒内只真正写一次盘。设备增删改走 `save()`，不受节流影响。
最坏情况是进程在窗口内崩溃丢掉这段时间的 `lastAt` —— 纯展示字段，不影响鉴权。

### ⑤ 能力探测的 500 条裁剪按「首次探测」顺序，淘汰的是重测过的条目

`Object.entries(rows).slice(-MAX_ROWS)` 按**插入**顺序截断，而 `rows[key] = row`
对已存在的键**不改变位置** ⇒ 重测过的条目仍排在最早位置，超 500 条时**先被淘汰**，
磁盘上留下的反而是更老的条目；同时内存 `rows` 不裁剪，`list()` 返回已淘汰条目，
重启后用户看到「凭空少一批」。

改为按 `testedAt` 排序取最新 500 条，并且**先裁内存再生成落盘对象**，两份口径一致。

### ⑥ 同一批 provider 的 `stop()` 被重复执行两遍

两个 `ctx.effect` 各调一次同样的 21 行 `stop()`（第二块注释自称「保留旧的」）。
当前各家 `stop()` 恰好幂等，故无可见故障；但任何一家将来把 `stop()` 改成「关资源」
就会在卸载时被调用两次。**删除第二块 22 行**。

### 回归

全量 **114 项通过**，`apply` 行为指纹 `4e8a95a6d3ee248e` 不变。

## 2.5.3 — 2026-12-15

**字节（TRAE）：流内 4011 如实说明成因，不再报成「额度不足」。**

### 报障

> 「字节渠道一调用就显示 401，改一下。」

给到一份社区总结，说根因是插件生成的 `device_id` / `machine_id` 位数与官方客户端不符
（官方 15 位 + 64 位，插件 16 位 + 32 位），服务端据此判非法并回 4011。

### 实测：那条结论不成立（至少不是本插件当前状态下的成因）

直接打上游 `POST https://trae-api-cn.mchost.guru/api/agent/v3/llm_utils_chat`，
两个真实账号 × 逐个变量：

| 变量 | 结果 |
|---|---|
| 原样（`X-Device-Id` 32 hex + `X-Machine-Id` 32 hex） | 流内 `{"code":4011}` |
| 去掉 `X-Device-Id` | 同 |
| 去掉 `X-Machine-Id` | 同 |
| 两者都去掉 | 同 |
| 随机 32 hex | 同 |
| **15 位数字 device + 64 hex machine**（社区说对的形态） | 同 |
| UUID v4 形态 | 同 |
| 换 `function`（`solo_work_lite` / `solo_agent_remote` / `solo_work_remote` / 空） | 同 |
| 换模型（`deepseek-V3` / `glm-5.3` / `glm-5.3-flash` / `mimo-v2.6-flash` / `qwen-3.5` / `kimi-k2.5` / `Doubao-Seed-2.0-Code`） | 同 |
| 换 UA（`Trae/0.1.52` / Electron 形态 / Mozilla 形态） | 同 |
| 换账号（`trae-07c7de74` / `trae-d393a11f`） | 同 |
| 间隔 20 秒 / 40 秒后单发一次 | 同 |
| 跨整点（23:59 → 次日 00:01） | 同 |
| **token 续期**（ExchangeToken） | **200 正常** |

两条关键含义：

1. **不是设备号问题**：把两个 ID 换成社区说的「正确形态」结果一字不变；
2. **不是账号失效、也不是当日额度**：同一秒里续期接口正常，且跨过零点第一条请求
   仍然 4011（0011 才被判成额度类的是 `4008`）。

社区另有两帖同形态且已有官方回帖：官方错误码文档把 4011 写成「AI 问答今日用量已达
上限，次日再试」，但两帖都实测跨 3 天不恢复、额度面板仍有余额，官方只能答「属个例，
请邮件核查」。⇒ 这是**上游账号维度的限流标记**，本插件既无法验证其解除条件，也
没有可靠手段绕过。

### 改了什么（不改设备号 —— 没有证据支持，改了是在赌）

1. **4011 有自己的文案**：说明「换账号、换模型、换 SOLO 通道都无效，跨日也未必
   恢复；请先把模型切到别的渠道」。旧实现连专门文案都没有，用户只看到一句上游原文。
2. **对外 error code 不再假报额度**：流内可换号错误的三个抛出点（无账号池 / 轮换
   预算用尽 / 没有下一个账号）旧实现一律 `QUOTA_EXCEEDED`，把上游原文明说的
   `rate limit` 翻译成「额度不足」—— 用户于是去签到、去换号、去等重置，而这三件
   事实测全都无效。新增 `exhaustedRotateErrorCode()`：`soft-rate` → `RATE_LIMIT`，
   其余保持原值不动。
3. **流内 4011 不落 `SERVER`**：`SERVER` 会被 harness 判成可重试并连发 5 次，
   限流期间越重试越难恢复（`dsh-connect-trae` issue #33 实测同形态）。

### 闸门

新增 `trae-4011-rate-limit.mjs`，三段判据各自独立：

- 文案存在且给出「换到别的渠道」这条唯一出路，且**不得**说成额度问题；
- `streamErrorCode(4011) === 'RATE_LIMIT'`（不得落 `SERVER`）；
- **真跑一遍**：用假 fetch 喂一帧 `event:error` 4011，断言抛出的 `LlmError`
  文案含 `code=4011`、含出路、且 `code === 'RATE_LIMIT'`。

三条反向自检各自能单独变红（4011 → SERVER / 删掉文案分支 / 抛出点改回硬编码
`QUOTA_EXCEEDED`），实测都红。全量回归见下。

## 2.5.2 — 2026-12-14

**商汤：补稳定设备号 + 多账号错开发请求。**

### 用户要求

> 「把 1.2 给做了，但是不要只做 12，要让之后如果我添加账号进去，它也会自动加上，
>   而不是只有你做了才加上。」

两条都做了，第 ① 条刻意选了**派生**方案，就是为了满足「以后新加的账号自动带上」。

### ① 稳定设备号 `X-Client-Device-ID`

实测依据：上游对每日 300 分按**账号风险分**发放 —— 同一天、同一份代码、同一组请求头、
同一个出口 IP，两个商汤账号跑同一轮，一个自动到账（`client_type: web`，账单可查），
另一个被要求过阿里云滑块。而账单里所有 `daily_grant` 的 `client_type` 都是 `web`，
说明上游**没有**把「插件」写进记录，它只是决定对谁索要验证码。

一个「没有任何设备身份、却能读出你积分」的请求天然更可疑。真实客户端总带一个稳定
设备号（官方 Web 包 `layout-*.js`：`client_device_id: crypto.randomUUID()`，跨会话不变）。

**为什么是派生而不是「首次随机生成再存盘」**：

| | 派生（本次做法） | 随机 + 存盘 |
| --- | --- | --- |
| 新账号 | 读到就有，**零写入钩子** | 要保证每条新增路径都记得写 |
| 老账号 | 凭据里没字段也算得出来 | 需要一次性迁移脚本 |
| 跨机/重装 | 同一账号同一个号 | 换机就变（更像「一号飘在很多设备上」） |

派生源优先 `user_id`（登录即固定、跨机不变），退回 `phone`、再退回 `nickname`；
都没有时返回 `undefined`，**不发该头**（与官方 Web 端一致，它的 deviceId 就是空串）。
输出摆成 UUID v4 形态，与 `crypto.randomUUID()` 同形 —— 换个形状本身就是指纹。

落盘两条路都覆盖：

- **新账号**：`raccoon-authorize.js` / `raccoon-oauth.js` 构造凭据时展开
  `raccoonCredentialIdentity()`，凭据 JSON 里直接看得见 `device_id`；
- **存量账号**：`raccoon-auth.js` 的续期路径顺手回填（那是老账号唯一会经过的地方）。

`raccoonHeaders()` 走的是**派生值**而不是只读 `credential.device_id` —— 这是本条的
关键：只读字段的话，只要没被写过就永远没有，正好是用户担心的「只有你做了才加上」。

### ② 多账号错开请求

`credits.claimAll` 的账号循环里插入 **4~9 秒随机间隔**：

- 第 0 个账号**不等**（用户点了按钮就该立刻有反应）；
- 遵守整轮截止时刻：剩余预算 ≤ 15 秒就不等（宁可看起来像并发，也不能把整轮拖到宿主 RPC 超时）；
- 随机抖动而非固定值（等间隔的节奏本身就是指纹）；
- `deps.now` / `deps.sleep` 可注入，闸门不必真等。

### 闸门

新增 `raccoon-device-and-stagger.mjs`：验派生是纯函数（同号同值 / 异号异值 / UUID v4 形态 /
已有的优先 / 无源不编造）、验「新账号与存量账号都自动带上」、验间隔的位置与三条护栏。

四条反向自检：设备号退回只读字段 / 第 0 个账号也等 / 不遵守截止时刻 / 构造凭据不写设备号
—— 都必须变红，实测都红。全量 **111 项通过**。

## 2.5.1 — 2026-12-14

**新增渠道开关「只连接、不领取」。**

### 用户要求

> 「在各个渠道的卡片那里再加一个按钮，就是只连接不领取的吧。
>   关掉之后就不自动领取，但是还继续连接着。
>   现在不是有个按钮是只领取，但是不使用它的模型吗？再加一个只连接不领取的。」

### 这是第四个渠道级开关，没有改现成的任何一个

| 开关 | 连接/续期 | 自动领取 | 模型路由 |
| --- | --- | --- | --- |
| 卡片右上（停用此渠道的模型） | ✓ | ✓ | ✗ |
| 管理渠道 → 冻结 | ✗ | ✗ | ✗ |
| 模型管理里关某个模型 | ✓ | ✓ | 部分 ✗ |
| **新增：只连接、不领取** | ✓ | **✗** | ✓ |

合并任意两个都会让用户失去一种组合，所以字段、网关分支、界面控件三者都独立。

### 落盘

- 账号池新增 `claimDisabledCache` + `claimDisabledFor()` / `setClaimDisabled()`；
- store schema 加 `claimDisabled`，**复用 `sanitizeProviderClosed`** 清洗（只认显式 `true`，
  三处归一化都补上）——两张表是同一类布尔开关表，写两份判据迟早分叉；
- 老文档没有该键 ⇒ 空表（= 全都照常领取），与升级前行为一致。

### 自动领取

`auto-checkin` 在**调 `claim` 之前**查注入的 `isClaimDisabled(provider)`（判据由装配层
从账号池读，与卡片同一份状态），命中就跳过并记「只连接不领取」。

⚠️ 刻意**不进** `unretryable`：那是「上游有代价、本轮永远别领」，而本开关是用户随时会改的
意图 —— 塞进去会让「同一轮内改了也要等下一轮」生效。

⚠️ 与既有的 `isAutoCheckinExcluded`（zcode 那种要拉浏览器过 captcha 的）**分成两段**，
不合并成一个判据。

### 界面

渠道卡片「账号」行下面多一行「自动领取」+ 开关：

- **勾上 = 照常领取**（正向语义，比「勾上 = 不领取」好懂）；
- 关掉后副标题变「只连接 · 不自动领取」，并写明「账号仍连接续期、模型照常参与路由，
  手动点一键领取仍然可用」——不写清副作用，用户不敢点；
- 失败回滚勾选状态，不留假成功；
- **不重拉整页**：本开关不改模型目录，重拉只会让卡片白闪一下。

### 闸门

新增 `channel-claim-disabled.mjs`（8 段，含「四件互不覆盖」的验收）。
三条反向自检：去掉自动领取跳过 / 让 bridge 顺带动 `providerClosed` / 两个开关共用同一个
DOM 控件 —— 都必须变红，实测都红。全量 **110 项通过**。

## 2.5.0 — 2026-12-14

**删掉「国际版补一发网页会话」，并把活跃报告改成实话。**

### 用户要求

> 「网页会话那个不会得的，不要把它弄成兜底了，删了吧。报告也改了。」

### 为什么删（实测，不是猜）

拿到权威接口后逐条验证（本机 `fjy54188` / `fjyfyj`，共 6 次真请求，含官方头部形态）：

| 手段 | 结果 |
| --- | --- |
| `POST /v2/chat/completions`（保活对话） | HTTP 200 + 真 SSE 回答，但 `checkin-activity-status` 恒回 `active:false`、`daily_credit:0` |
| `POST /console/as/conversations/`（网页会话） | 建成会话，但状态一直卡 `CREATING`；热图当天 `score` 仍为 0 |
| 短时间连发 | 直接 400 `11128 request illegal`，`displayTips.zh`：「这次调用没通过渠道校验，可能不是官方客户端发出的」 |

对照历史热图，只有**当天出现 `completed` 会话**或**签到端点回 `ok`** 的日子才有分
（12-10 / 12-11 / 12-12），12-13 两样都没有 ⇒ `score` 0 ⇒ 今天没有 30 分。

⇒ 网页会话既不算活跃，又会在账号里留一堆卡在 `CREATING` 的 `Hi` 会话，**整条链路删除**。

### 删了什么

- `lib/workbuddy-intl-activity.js`：`createWorkBuddyIntlWebSession`、
  `WORKBUDDY_INTL_WEB_CONVERSATION_PATH`、按天去重的 `webSessionSentOn` 三件套、
  面板开关 `webSessionOption` / `setIntlWebSessionEnabled` / `intlWebSessionState`、
  环境变量 `DSH_WORKBUDDY_INTL_WEB_SESSION`，以及 `keepWorkBuddyIntlActivity` 里那一支。
- `lib/auto-checkin.js`：`intlWebSession` 字段（含 `DEFAULT` / 归一化 / 落盘 / `setIntlWebSession`）。
  旧 `auto-checkin.json` 里残留该字段会被**静默忽略**（归一化不再读它），不报错。
- `lib/index.js` + `lib/jet-hub-rpc.js`：`/autocheckin` 的 `intlWebSession` 分支。
- `lib/ui/zhishu.html`：签到设置里那行开关与它那段说明。

### 报告改了

保活对话原本回 `保活对话已发出并读完（chat_request_send 随对话计入）` ——
那句「随对话计入」是错的。现在四种结局都带 `· 上游不计活跃`：

```
保活对话已发出并读完 · 上游不计活跃
保活对话已发出（读取超时，未等到结束标记）· 上游不计活跃
保活对话已发出（读取流时中断，未等到结束标记）· 上游不计活跃
```

`credited` 字段的语义也在注释里更正为「这次对话本身有没有真的跑起来」，
不再表示「计入活跃」。

### 保留

保活对话**保留**（默认开）。它现在拿不到活跃，但留着是为了上游恢复时能立刻生效；
`DSH_WORKBUDDY_INTL_KEEPALIVE=0` 仍可关掉。

### 闸门

`workbuddy-intl-keepalive.mjs` 第 7 段重写：现在验「任何结局都不许再打建会话端点」+
「报告必须带『上游不计活跃』」，并做了反向自检（把旧文案改回去必须红）。
`fixer-kimi-regress.mjs` 的「低危D」改用 `enabled` 作多字段载体。
全量 **109 项通过**。

## 2.4.9 — 2026-12-14

四条改动（用户 2026-12-14 一次提了四件事）。

### ① 选择模型时不再列出「没有账号」的渠道

> 「我在添加链路的时候，能不能在选择模型那里，不要把我没有账号的渠道放上去。
>   现在它选择模型那里，它的那个渠道都是我未冻结的。」

判据原先只有 `frozen` ⇒ 没冻结但**根本没加过账号**的渠道照样列出来，选中后
发一条消息才发现「没有可用账号」被跳过。现在选择器读 `window.ACC`，一个账号都没有的
渠道不列，底下写一行「另有 N 个渠道没配账号」—— 不静默藏。

例外两条：当前这一步就在这个渠道上（否则选不动、还会以为渠道丢了）；
还没接接口（演示数据阶段没有真实账号可言）。

「加一步」自动挑模型的 `pickUnusedModel` 用同一判据，不再自动塞一个注定被跳过的成员。

### ② 渠道卡「停用此渠道」关掉后，链路那边立刻跟着变

> 「我把那个按钮关了之后，它能不能就在那个路由链路、选模型那里，把那几个模型…
>   变成灰色，或者说划一条横线…而且你要注意点，要让它关了之后就刷新一遍。」

原来只 `refreshAll(true)`（重拉 `/channels`）—— 打开着的链路面板不会重画，
打开着的选择器也不会重新过滤。

现在收尾里三条都走：`refreshRoutesPicker()` 重拉链路数据、`__rerenderRoutes()` 重画
链路面板、选择器正开着时 `repaintModelPicker()` 就地换内容。

⚠️ 就地重画**不重开** `pickModel`：它第一步就是 `closeSheets()`，会把底下那条
链路抽屉一起收掉，用户接着选就找不到路。为此把选择器的分组构建抽成 `mpBuildBody()`，
两处共用一套判据。

### ③ 诊断「冷却状态」没开始用链路也列出用不了的成员

> 「在还没开始使用模型的时候，就把那些在此链路中已经不可用的列出来在冷却状态那里，
>   因为它本来就是要跳过的，但是我没开始用链路的时候，它不会显示。」

冷却表（失败 / 零输出 / 首字超时 / 软降级）只在「叫过它、它答坏了」之后才有值，
所以「渠道关了 / 没账号 / 额度没了」这些成员**第一次用之前完全看不见**。

`#orderSnapshotOf` 现在除冷却表外还读两处：

1. **候选构成记账**（`candidateAudit`）：余额类原因只有它说得清；
2. **纯本地判据**（新增）：`providerClosedFor` + `listAccountsByProvider`，
   零网络零时序 ⇒ 面板一开就能答「渠道关了 / 没有可用账号」。

冷却表优先（它有准确到期时刻），其次派发记账，最后本地判据。
新增 `ORDER_UNAVAILABLE_LABELS` 统一这些原因的文案；闸门反向普查
`rejectedWhy.set(..., { kind: 'X' })`，漏一种标签会红。

「冷却状态」页另起一段「这条链路里现在用不了的 N 个成员」—— 这一段**没有**「恢复」
按钮：渠道关闭 / 没账号不吃冷却，放个点不动的按钮就是谎报。

### ④ 「正在排序」里用不了的划线变灰、堆到底下

> 「正在排序那里，不可以用的也给它画一条横线变灰或者什么之类的，然后把它堆在底下。」

不可用行 `text-decoration: line-through` + `opacity: .55`，原因标签那行**不划线**
（否则把解释也划掉了，读不清）。有到期时刻的照旧显示「还要等多久 + 恢复」；
渠道关闭 / 没账号这类**不会自己恢复**的，如实写「不会自己恢复，要手动处理」，不给「恢复」。

### ⑤ 自检那条「脚本错误」不再粘着不走

> 「它有时候老是会弹出脚本错误…实际上用一点事没有…我去里面把那个保存并检测程序跑过
>   一遍之后，它又显示正常了。」

根因就是这个现象本身：全局 `error` / `unhandledrejection` 兜底点亮顶部红字后
**没有人负责熄灭**，只有下次 `setBar(...)`（保存并检测 → `bootLive`）才被覆盖。
页面里任何一处漏 catch 的拒绝（抽屉切换、被盖住时停掉的轮询、一次被 abort 的 fetch）
都会点亮它。

改成：

- **只提醒，不改健康判据**：`apiDot` 不再被染成 `bad`。那一格表示「接口连不连得上」，
  被一次无关的脚本异常染红等于谎报。错误改用独立的 `!` 角标。
- **会自己退场**：12 秒后自动恢复成最后一次 `setBar` 写的真实状态；
- `setBar` 每次写状态条都会通知 `__noteHealthyBar`，红字立刻让位；
- 同一错误 3 秒内去重；`AbortError` 与图片/样式加载失败不算脚本错误。

### 闸门

新增 `picker-account-refresh-scripterr.mjs`（①②④ 三件，含反向自检），
`diag-cooldown-reset-order.mjs` 扩到 13 段（加诊断三件）。
全量 **109 项通过**。每一条新断言都做过反向自检（把改动去掉必须变红）。

## 2.4.8 — 2026-12-14

**修：DSH 0.3.0-rc.1 上插件整包不加载（显示「不支持运行」）。**

### 用户报障

> 「远端 K80 至尊的引擎已经升级成 V0.3.0-rc.1 了，我那个插件在那个手机上显示不支持运行。」

启动日志原文：

```
dsh: skipping profile bundle "dsh-aggregation-free-jy": Error: Plugin
dsh-aggregation-free-jy@2.4.7 is incompatible with dsh 0.3.0-rc.1:
requirements {"@deepseek-ai/dsh-commands":"^0.1.2-rc.1 || … || ^0.2.2-rc.1", …}
… Exact-version exemption: not active.
```

### 根因

不是运行期错误，是**加载前的兼容判定**（`@deepseek-ai/dsh-app-boot` 的
`evaluatePluginCompatibility`）：`engines.dsh` 优先，否则逐个检查
`@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` 的 peer 范围，任一不满足就**整包跳过**。

本插件没写 `engines.dsh`，所以判定完全由 3 条 peer 决定；旧范围
（`… || ^0.2.2-rc.1`）不包含 `0.3.0-rc.1` ⇒ 0.3.0 上一定装不上。
同批被跳过的还有 4 个别的插件，机制相同。

### 0.3.0-rc.1 的适配核对（不是「放开范围试试看」）

把 `@deepseek-ai/dsh-llm` / `dsh-credentials` / `dsh-commands` / `cordis` /
`schemastery` 的 0.3.0-rc.1（cordis 4.2.0 / schemastery 3.20.0）从 npm 拉下来
逐符号比对：

- **本插件 import 的全部符号仍然导出**：`LlmAdapter` / `LlmError` / `HarnessError` /
  `AdapterRegistrationHandle` / `CONTEXT_WINDOW_EXCEEDED_CODE` / `EMPTY_RESPONSE_CODE` /
  `ReasoningEffortId` / `ToolCallId` / `ProviderRequestId` / `attributionHeaders` /
  `contentHasImage` / `createUserMessage` / `isContextWindowExceededError` /
  `isQuotaExceededError` / `credentialRef` / cordis `Service`。
- **`LlmAdapter` 抽象面未变**：`stream` 仍是唯一抽象方法；新增的
  `imageRequestPricing` / `imageRequestTarget` 都有默认实现，本插件不需要实现。
- **`ctx.llm` 用到的方法都在**：`registerAdapter` / `listModels` / `listProviders` /
  `resolveModelInfo` / `stream`；`registerAdapter` 的签名与 `providerInfo` 校验
  （`id === provider`、`name` 非空）一字未改。
- **`registerConfigurableProviders` 仍存在**（本插件只在注释里提到它，不调用）。

### 改动

- `peerDependencies` + `devDependencies` 的 3 条 dsh 范围尾部加 ` || ^0.3.0-rc.1`；
- 新增闸门 `tools/verify/peer-range-covers-runtime.mjs`：按宿主**实际**的判定规则
  （`engines.dsh` 独裁 / 否则逐条 peer）校验声明支持的每个运行时都被覆盖，
  并反向确认没核对过的 `0.4.x` **不会**被范围顺便带进来。
  它读 `package.json`，所以写漏一个版本会在本地变红，而不是等用户装机报「不支持运行」。

### 已知边界

`^0.3.0-rc.1` 按 semver 天然覆盖 `0.3.1` 这类补丁版（这是这条范围自身的承诺）；
跨到 `0.4.x` 必须先核对 API 再改 `SUPPORTED_RUNTIMES`，否则闸门会红。

## 2.4.7 — 2026-12-13

**修：占位小球「怎么调都没变化」—— 上一版调错了维度（高度 → 宽度）。**

### 用户实测反馈

> 「点它显示那个尺寸变化大，好像没多大变化呀。大小好像都没变，而且在我这个手机看，
>   是比原来的大了一些，原来只是小小一个扁小球，现在变成肥肥一个大球…在另一个手机上，
>   它还是一样顶开那个框，不管我怎么改变尺寸，好像大小都不变…应该把它弄得短一点，
>   它就不会顶到左边的东西，导致输入框往上顶了。」

### 上一版错在哪（2.4.6）

把高度做成可调：14 / 18 / 22px。两个错都被他当场抓到：

1. **22 比原来的 18 更大** —— 「原来只是小小一个扁小球，现在变成肥肥一个大球」；
2. **顶框的成因不是高度，是宽度**。那颗球在输入框左边那一列，一宽就把输入框挤到
   下一行；改高度在那台机器上**看不出任何变化** —— 正是他说的「不管怎么改大小都不变」。

### 现在怎么做

- 档位改成**整体缩小**：字号 10 / 9 / 8 / 7，内边距与色点同步收；
- CSS **不再写 height**，高度由内容撑开 ⇒ 缩字号自然变矮、变窄（宽度才是关键）；
- **只小不大**：不再有任何一档比原来更肥；
- 默认 **7 号**（最小档）—— 顶框是明确的故障，默认就该偏向不顶；
- 存量值 14 / 18 / 22 会被夹进 7–10，不会照旧撑大；
- 点球仍然当场生效 + 回执（「缩到 8 号」），存失败回滚。

### ⚠️ 顺手修掉一个真的会让「改了没反应」的坑

`readCapsule` / `writeCapsule` 取返回值的路径写错了（`rpcCall` 已经
`unwrapRpcResult` 过一层，`{ capsule }` 在顶层，不是 `value.capsule`）。
后果是每次进界面都读回 `null` ⇒ 回到默认档 ⇒ 看起来「调了没保存」。

### 验证

`pending-chip-size.mjs` 与 `pending-chip.mjs` 都按新契约重写：

- 档位是字号 10/9/8/7，**不许**再出现 22；
- 基类**不许**写死 `height`（钉死后缩字号也不会变矮）；
- 样式必须落到 `fontSize` 并内联挂到那颗球上；
- 存量 22 会被夹成 10；
- 设置页档位与客户端同一组。

反向验证过：把 `fontSize` 换成固定值，闸门立刻红。

## 2.4.6 — 2026-12-13

**加：「聚合 · 待发」那颗小球可调大小 —— 点它一下换一档。**

### 用户要求（原话）

> 「它在这个手机是正常不会把那个输入框顶起来的，但是在另一个手机它又会把它顶起来。
>   他说可不可以把它弄成可调的，点击那个小球的时候就可以调那个小球的大小…
>   我更倾向于直接在对话框那里点那个小球就可以调整大小了。」

还确认了范围：**只有**「聚合 · 待发」这一颗会顶，显示渠道积分那颗不会。

### 为什么不能「再调一个固定值」

输入区那一行的高度由**最高的子元素**决定。同一份 CSS 在不同屏幕密度 / 系统字号
缩放下算出来的实际像素不同 ⇒ 写死 18px 在一台机器上正好不越界、在另一台就越界。
任何固定值都注定有一台不对，只能让用户在**出问题的那台**上就地调。

### 怎么做

1. **聊天界面**：直接点那颗球 —— 在 14 / 18 / 22px 三档之间轮换，当场生效，
   旁边飘一句「小球 14px」的回执（2.6 秒后自动消失）。
   - 先本地生效再落库：调完立刻看得出输入框还顶不顶；
   - 存失败**回滚**并提示，不显示一个没存上的尺寸；
   - 没做「先弹面板再选」—— 窄屏上浮层本身就可能顶到输入区，同一个坑。
2. **插件设置页**：胶囊设置里多一段「占位小球高度」三档按钮，写同一个字段，
   当场落库（不用等「保存」）。

### 存哪儿

`ui-settings.json` 的 `capsule.dockH`（14–22，默认 18）。

⚠️ **不存 localStorage**：网页端（8326）与聊天界面是两个源，localStorage 不共享 ——
这正是 `capsule` 当初搬到后端的理由，这里沿用同一条纪律。

新增 RPC `usage.capsuleSize`（读 / 写这一个字段），装配层提供 `saveUiSettings`
（归一化与落盘都在 `ui-settings` 里，不在调用点自己拼）。

### 验证

- 新闸门 `pending-chip-size.mjs`：默认 18、14/22 边界、越界夹回、NaN 回落、
  取整；点球先本地后落库、失败回滚、三档固定值；客户端夹取与后端同源；
  RPC 与设置页字段一致。
  **反向验证过**：把「先本地生效」那行删掉，闸门立刻红。
- 老闸门 `pending-chip.mjs` 相应更新：高度现在由内联 style 覆盖，
  基类里的 height 只是兜底，判据改成「兜底 ≤22 + 有夹取函数 + 有内联覆盖」。

## 2.4.5 — 2026-12-13

**修：商汤（Raccoon）签到 — 上游改成人机验证领取，插件得如实说，别再糊「无法确认」。**

### 用户报障

> 「我刚刚去手机上才发现我积分没领，然后我点领了一下，然后它就领了我那个 5150 的账号。
>   然后你看一下另一个账号，它能领吗？我在插件里面领不了，点那个一键领取，没领上。」

### 查到的事实

上游账单（`points/v2/bills`）逐条核对：

| 日期 | Olivia (8280) | Chloe (5150) |
|---|---|---|
| 12-13 | ❌ | ✅ 300（用户在手机上点的） |
| 12-09 ~ 12-12 | ❌ | ❌ |
| 12-08 | ✅ | ✅ |

即 **12-09 起两个账号一天都没领到**，而插件每天报的都是
「每日积分结算已触发，但余额与账单都读不到，无法确认是否到账（稍后自动重试）」。

### 根因：上游 12-09 改了领取协议

```
GET  /api/web/office/v3/setting_info
     → daily_point_claim: { enabled:true, status:'claimable'|'claimed', points }
     → point_grant_popups: []        ← 不再自动发积分
POST /api/web/points/v2/daily-claim/prepare  → { claim_token, points }
POST /api/web/points/v2/daily-claim  { claim_token, captcha_param }
```

实测（Olivia 真实 token）：

| 请求 | 结果 |
|---|---|
| 不带 `captcha_param` | `100000 request_body_error` |
| 乱填 | `1000201 captcha_invalid` |

`captcha_param` 来自阿里云滑块，**插件不做任何绕过** —— 那违反上游条款、会导致封号，
而且是每天都在变、永远修不完的坑。

旧代码只看「余额差 / 账单 / popup」三条，改协议后**三条全部落空**，于是永远落进
那句含糊的兜底文案。用户以为在等，其实要他去点。

### 修

`claimRaccoonDailyCheckin` 现在**先读上游自己怎么说**：

| 上游状态 | 插件返回 |
|---|---|
| `daily_point_claim.status === 'claimable'` | `inactive` + **`actionRequired: true`**：明说「要过人机验证，请去点一下」 |
| `status === 'claimed'` | `already-claimed`：「已领取 300（上游已确认，账单可能延迟）」 |
| 字段缺失 / 形状不认识 | 退回原来的余额差 / 账单判据（老版本、活动未开时行为不变） |

`actionRequired` 是既有机制（Qoder「未开通」用的同一个字段），UI 会把它渲染成
一条醒目提示，不用改前端。

### 验证

新闸门 `raccoon-daily-claim-status.mjs`：

- `claimable` ⇒ `inactive` + `actionRequired` + `coversToday:false`，且文案**不含**
  「无法确认」、必须提到「人机验证」与「领取」；
- `claimed` ⇒ `already-claimed` + `coversToday:true`；
- 没有 `daily_point_claim` 时照旧走余额差（反向验证过：把新分支关掉，闸门立刻红）；
- 形状不认识（`'weird'` / `123` / 字符串 / `null` / 数组）**不得**误判成 `claimable`；
- 源码里不许出现硬编码 `captcha_param`、geetest、bypass 之类痕迹（红线写死在闸门里）。

## 2.4.4 — 2026-12-13

**调：链路诊断的三个按钮归位。**

### 用户要求（原话）

> 「在诊断里面把恢复所有冷却放在冷却状态那里，然后把那个清空记录放在那个调用记录那里，
>   然后那个刷新按钮就弄成一行长的，像那个现在的恢复所有冷却一样。」

### 改动

| 按钮 | 之前 | 现在 |
|---|---|---|
| 刷新 | 和「清空记录」并排各占一半 | **通栏一整行**（面板本来每 5 秒自动刷，这个只是「等不及」用） |
| 恢复所有冷却 | 常驻顶栏，三个分页都看得见 | 只在**冷却状态**页 |
| 清空记录 | 和刷新并排 | 只在**派发时间线**页（它清的正是时间线） |

「正在排序」页没有全局动作 —— 每行自己有「恢复」。

### 实现

新增 `rdRenderActions()`：每次 `rdRender` 都按当前分页重画操作条，
切页时按钮跟着换，不留上一页的。两个动作的确认框仍在 `rdResetAll` / `rdClear` 内部。

### 验证

`diag-cooldown-reset-order.mjs` 补了位置断言：冷却页**不许**出现「清空记录」、
时间线页**不许**出现「恢复所有冷却」、刷新那一行**不许**夹别的按钮。

## 2.4.3 — 2026-12-13

**修：插件里开关模型，对话框的模型选择器不更新，要重启才看得到。**

### 用户报障

> 「有一个问题，我在插件里面开启和关闭模型，在模型选择器这里没有显示，
>   重启后它才会显示在模型选择器里。」

### 根因

插件面板的模型开关走 `PATCH /channels/:id/models/:model` →
`bridge.setModel()`，而它**只写盘、不发事件**：

```js
async setModel(channelId, modelId, enabled) {
    await pool.setModelDisabled(channelId, modelId, enabled === false);
    return { ok: true, enabled: enabled !== false };   // ← 到此为止
}
```

选择器读的是宿主的 `ModelCatalogDirectory`，它把 `modelCatalog` 的结果缓存进一个
`status === 'ready'` 就**短路返回**的 store，只在 `llm/adapters-updated` 这类宿主事件上
才重读。于是开关确实落库了，选择器却一直显示旧目录 —— 只有重启（store 重建）才对。

同一件事有**三处**写入点：

| 写入点 | 谁在用 | 之前有没有广播 |
|---|---|---|
| RPC `model.setDisabled` | 设置页逐条开关 | 有 |
| RPC `provider.setEnabled` | 供应商级总开关 | 有 |
| **`bridge.setModel`** | **插件面板的模型抽屉** | **没有** ← 用户踩的就是这条 |

### 修

1. `setModel` 写盘成功后 `broadcastCatalogChanged(ctx)`，并顺带
   `invalidateCatalogCache(channelId)`（与 RPC 同口径，别让用户再等满 20 分钟目录 TTL）。
2. 新闸门 `tools/verify/model-toggle-broadcast.mjs` 做**派生式普查**：扫全部
   `pool.setModelDisabled` / `setModelDisabledMany` / `setProviderClosed` /
   `clearDisabledModels` 调用点，要求每个附近都有广播 —— 不按行号点名，
   以后再加写入点也会被拦下。
   - 反向验证过：把广播删掉，闸门立刻红。
   - 启动自检 `reconcileOnBoot` **按函数边界豁免**（那时还没有客户端、广播无处可去）。

### ⚠️ 记在这里的教训

这已经是「同一个语义有三处写入点、只接了两处」的第 N 次（上一次是
`provider.setEnabled` 的目录失效漏接）。**新增任何改目录可见性的写入路径，都必须同时
接广播 + 失效**，否则症状一模一样：用户改完看不见，重启才对。

## 2.4.2 — 2026-12-13

**加：链路诊断里的「恢复冷却」与「正在排序」表。**

### 用户要求（原话）

> 「你在那个链路诊断的那个冷却详情那里…加一个恢复按钮，点一下可以恢复所有渠道的冷却。
>   然后在每个冷却的后面也加一个恢复按钮，就只恢复这个渠道的冷却，就是重置吧。
>   然后你在那个诊断里面加一个按钮，加一个显示栏，就是显示正在排序…跟随那个排序表变化，
>   如果某个模型某个渠道它被冻结了，就把它排序在最下面…有冷却的话加上它那个冻结的
>   冷却时间。如果是正常排序在下面的话，那就没有。」

### 新增

1. **恢复所有冷却** —— 冷却状态页顶部一个按钮，清空四张表（失败 / 零输出 /
   首字超时 / 临时降级）。以前卡住的冷却只能重启 App（那些表是纯内存）。
2. **每行自己的恢复** —— 冷却列表每一行后面一个「恢复」，只清**这一个候选**
   （渠道 + 模型）；后端接口还支持只给 `provider`（该渠道下所有模型）。
3. **正在排序** —— 第三个分页，按**实际派发顺序**列出候选：
   - 顺序取自 `dispatch` 里记下的 `lastOrder`（轮转 / 锁座 / 临时降级之后的真实顺序），
     没有派发记录时退回临期排序缓存，再退回成员声明序；
   - 被冻结的候选**排在最下面**，带冷却类型（失败冷却 / 零输出 / 首字超时 / 临时降级）
     和「还要等 X」；正常候选**不带**时间；
   - 每一行也能单独恢复。

### 后端

- `AggregateAdapter.resetCooldowns({provider?, model?})` —— 清四张表，
  **顺带作废 `choiceCache`**（否则清完冷却 60 秒内仍按旧候选发，按钮看起来是坏的）。
- `AggregateAdapter.diagnostics()` 新增 `order` 字段：`{at, source, strategy,
  total, frozenCount, rows:[{provider, model, state, kind?, label?, untilMs?, remainMs?}]}`。
- `POST /routes/diagnostics` 新增 `{resetCooldown:true, provider?, model?}`，
  回 `{reset:{provider, cleared, rows}}`。**空串不做「全部」**（前端传空值必须折算成
  `undefined`，别把「只恢复这家」静默升级成「恢复所有」）。
- 分页子标题多了「候选 N 个」。

### ⚠️ 踩过的坑（写在这里免得下次再犯）

- 顺序**必须在 `dispatch` 里记**，不能记在 `candidatesFor`：那里只是排序规则的产物，
  轮转 / 锁座 / 降级都会在后面改最终序，记早了面板就和实际派发对不上。
- 前端**不许再排一次**：`rdOrderHtml` 只照后端 `rows` 逐行画。
- 冷却列表原来的进度条写的是 `100 - x/x*0`（恒 100%），顺手改成「剩余 ÷ 最长剩余」。

### 验证

- 新闸门 `tools/verify/diag-cooldown-reset-order.mjs`：真跑 `resetCooldowns`
  （只清一家 / 清全部 / 空表不乱清缓存）、真跑 `diagnostics()` 的 `order`
  （冻结排最后、正常不带时间、孤儿成员消失、不指定链路不给 order），并核对界面三个入口
  与接口字段真的接上了。

## 2.4.1 — 2026-12-13

**修：2.4.0 清理时误删了 `const limit = …` —— 全渠道积分读不出来。**

### 用户报障

> 「我靠，你给我删了啥？你逗我呢？现在全部统计都有问题了，它那个每个渠道的积分都不能
>   正常显示，我点刷新它显统计有问题。」

### 根因

2.4.0 做「只保留今日到账合计」的清理时，把这两行一起删了：

```js
const limit = Number(balance?.limit);   // ← 被删
const used  = Number(balance?.used);    // ← 也被删
```

而下面还在用：

```js
...(Number.isFinite(limit) ? { quotaLimit: limit } : {}),
```

⇒ `buildAccountBalanceRecord` 一执行就抛
`ReferenceError: limit is not defined` ⇒ **每个渠道的余额记录都建不出来**
⇒ 面板上所有渠道积分全是空，「刷新」直接报「统计有问题」。

实测确认：`/dsh/stats/overview` 回
`{"code":"INTERNAL","msg":"limit is not defined"}`。

### 修法

把两行加回去，并加一道闸门防复发。

### 闸门

新增 `balance-record-no-ref-error.mjs`：把 `buildAccountBalanceRecord` 的函数体
**真跑一遍**（`new Function` + 最小 balance），断言

- 不抛 `ReferenceError`；
- `quotaLimit` / `quotaUsed` 都透出；
- `grantedTodayTotal` 算得出今日发放合计。

⚠️ 「删代码块」最容易漏的就是**声明**：这次是 `limit`，下次可能是别的。
真跑一遍比列名字可靠 —— 少一个声明就立刻红。

## 2.4.0 — 2026-12-13

**简：只保留「今日已到账」这一条，其余全删。**

### 用户原话

> 「算了，还是别改了，改半天改不好，只要把今日领的加上就行，把没用的都删了吧。」

### 最终形态

面板上只有两处，与「签到 / 活跃」的区分、说明文案全部不要了：

- 徽标（原来显示「无可领 / 已领取」那个位置）：**`+N`**
- 展开后「今日已领额度」那一行：**`今日已到账 N 分`**

`N` = 余额包里**发放时刻落在今天**的包面额之和（签到 25 与活跃 30 都算进来）。
判据仍是 `cycleStartTime`（实测逐秒对得上 `CreateTime`）—— 上游发活跃额度
**没有任何通知**，只能这样算。

### 删掉的东西

| 删掉 | 原因 |
|---|---|
| `activeGrantToday` / `intlActivityArrived` | 「昨日活跃已到账」那条腿，用户不要 |
| `workBuddyIntlActivityToday` + `activitySentOn` 进程内记账表 | 「今天对话发没发」那条腿，用户不要 |
| `accountUids`（为那张表专门解析的 uid） | 随那张表一起去掉 |
| 独立小字 `.acc-intl-act` / `.acc-arrived` 及其样式 | 信息已并进「已领额度」那一行 |
| 「含昨日活跃 30」「今日对话已发出/未计入」等说明 | 用户明确不要那些说明 |
| 6 个相关闸门（wb-activity-today / wb-activity-arrived / wb-claim-badge / wb-active-bucket-label / wb-granted-field / wb-arrived-tz） | 它们守的是已删掉的形态 |

### 保留的守卫

- 只在**签到确实没领到**（`clm === 0`）时把 `clm` 设成这个合计 ⇒ 不与签到**重复计数**
  （25 已领 + 30 已到账 = 55 是错的）；
- `claimStatus` 一并置 `ok`，否则原生界面仍显示「无可领」。

### 闸门

新增 `wb-granted-today.mjs`（合并了原先 6 个）：只产出合计这一条腿、
死代码不许复活、前端只写「今日已到账 N 分」、不许与签到相加。

## 2.3.8 — 2026-12-13

**修：直接改真正产出那句文案的那一条分支 —— 判据去掉页面时钟。**

### 用户指路（这次是对的）

> 「你能找到这个字样吗？`30 积分 · 本插件今日已到账` 看一下它触发的条件是什么样的。
>   看可不可以替换掉触发的字样。如果是在后端的话，那就给它改后端。如果是在前端的话，
>   那就改前端呀。」

### 字样在哪

**前端**，`lib/ui/zhishu.html` 的 `a.clm > 0` 分支：

```js
el.querySelector('.kv-clm').textContent = sentToday
  ? (… + ' 积分（签到）· 活跃另 30 分次日到账，不计入这个数')
  : (… + ' 积分 · 本插件今日已到账' + …);
```

### 为什么一直走 else

`sentToday` 的判据是

```js
a.intlActivity.day === window.__wbToday && a.intlActivity.sent === true
```

`window.__wbToday` 是**页面加载那一刻**算的、跨零点不重算 ⇒ 页面开着过零点后
它永远过期 ⇒ `sentToday` 恒 false ⇒ 永远输出旧文案。

**我之前一直在别处加新块、没去动这条真正产出文案的分支** —— 方向错了。

### 改法

这条分支的判据换成**只用后端现成状态**：

- `a.intlActivity.sent === true` → 今天对话已发出；
- `a.intlActivityArrived === true` → 昨天那笔活跃今天到账了；

三条文案分别是：

```
+30 签到   / 30 积分（签到）· 活跃另 30 分次日到账，不计入这个数
+30 活跃   / 30 积分（含昨日活跃 30）· 今日对话未计入，点签到可补发
+30        / 30 积分 · 本插件今日已到账
```

**不再有任何页面时钟参与判据。**

顺带把 2.2.5~2.3.7 期间加的**独立小字**（`.acc-intl-act`）与其样式一并撤掉 ——
信息已并进「已领额度」那一行，两处重复反而乱。

### 闸门

- `wb-claim-badge.mjs`：这条分支不许出现 `__wbToday`，必须有 `sent` 与 `arrived` 两个
  判据与三条文案；
- `wb-activity-today.mjs`：同样禁止 `__wbToday`，要求「含昨日活跃 30」与
  「今日对话未计入」两条文案都在，并断言独立小字与其样式已撤干净。

## 2.3.8 — 2026-12-13

**修：直接改产生「30 积分 · 本插件今日已到账」的那一条分支 —— 判据去掉页面时钟。**

### 用户指路（这次是对的）

> 「你能找到这个字样吗？`30 积分 · 本插件今日已到账` 看一下它触发的条件是什么样的。
>   看可不可以替换掉触发的字样。如果是在后端的话，那就给它改后端。如果是在前端的话，
>   那就改前端呀。」

### 字样在哪

**前端**，`lib/ui/zhishu.html` 第 4347 行，`a.clm > 0` 这个分支：

```js
el.querySelector('.kv-clm').textContent = sentToday
  ? (… + ' 积分（签到）· 活跃另 30 分次日到账，不计入这个数')
  : (… + ' 积分 · 本插件今日已到账' + …);
```

### 为什么一直走 else

`sentToday` 的判据是

```js
a.intlActivity.day === window.__wbToday && a.intlActivity.sent === true
```

`window.__wbToday` 是**页面加载那一刻**算的、跨零点不重算 ⇒ 页面开着过零点后
它永远过期 ⇒ `sentToday` 恒 false ⇒ 永远输出旧文案。

**我之前一直在别处加新块、没去动这条真正产出文案的分支** —— 方向错了。

### 改法

这条分支的判据换成**只用后端现成状态**：

- `a.intlActivity.sent === true` → 今天对话已发出；
- `a.intlActivityArrived === true` → 昨天那笔活跃今天到账了；

三条文案分别是：

```
+30 签到      / 30 积分（签到）· 活跃另 30 分次日到账，不计入这个数
+30 活跃      / 30 积分（含昨日活跃 30）· 今日对话未计入，点签到可补发
+30           / 30 积分 · 本插件今日已到账
```

**不再有任何页面时钟参与判据。**

### 闸门

- `wb-claim-badge.mjs`：这条分支不许出现 `__wbToday`，必须有 `sent` 与 `arrived` 两个
  判据与三条文案；
- `wb-activity-today.mjs`：同样禁止 `__wbToday`，并要求「含昨日活跃 30」与
  「今日对话未计入」两条文案都在。

## 2.3.7 — 2026-12-13

**改：今日到账合计改成「渲染结束后延后覆盖」，不再依赖分支顺序。**

### 用户截图证明页面是新的

`设置 → 自检` 里显示 **`build 2.3.6`** ⇒ 页面确实是当前版本，不是缓存问题。
但账号卡那行仍显示旧文案。

### 结论与改法

不再猜「是不是哪个分支把文字又改回去了」——把覆盖动作**排到整段渲染之后**：

```js
apply();              // 立刻写一次
setTimeout(apply, 0); // 再写一次（分支已经跑完，最终值一定是这份）
```

- 徽标：`+N`（`a.intlGrantedToday`）；
- 展开那行：`今日已到账 N 分（含昨日活跃 30）· 今日对话已发出/未计入…`；
- 整段包在 `try{}catch{}` 里 —— 覆盖逻辑自己出错不能连累卡片渲染。

### 闸门

`wb-activity-today.mjs`：判据改成 `var g = Number(a.intlGrantedToday)`，
并要求存在 `setTimeout(apply, 0)` 这次延后覆盖。

## 2.3.6 — 2026-12-13

**修：页面 HTML 被 WebView 缓存 —— 没带版本号时 302 到带 `v=` 的 URL。**

### 用户的原话

> 「说真的，就改这个字段很难吗？…你之前不是都能改那个字吗？怎么现在改不了了？」

「之前能改的那个字」是**后端字段**（`claimNote`），它对数据刷新天然生效。
而「30 积分 · 本插件今日已到账」这句是 **HTML 里写死的**（`fmtPts(a.clm)+' 积分 · 本插件今日已到账'`）
⇒ 只有页面重新加载才会变。而用户「关掉 App 再开」后仍是旧文案 ⇒ 说明 **HTML 本体被缓存**。

### 改法

`/ui/zhishu.html` 若**没带** `?v=<当前版本>`：

```
302 → /ui/zhishu.html?api=…&key=…&v=2.3.6
```

- 保留 `api` / `key`（否则页面拿不到网关地址与钥匙）；
- `cache-control: no-store` 跟着这条 302；
- 新 URL 对 WebView 是**另一个地址** ⇒ 缓存自然失效，拿到最新 HTML。

这比依赖 `no-cache` 可靠：部分 Android WebView 对它并不严格。

### 闸门

`ui-build-stamp.mjs` 增加：必须判断 `v` 是否等于当前版本、必须 302、必须保留 `api` 参数。

## 2.3.5 — 2026-12-13

**修根因：页面「构建戳」从此由服务端注入，旧页面会自己刷新一次。**

### 为什么老「改了前端没效果」

页面里原有一枚手写戳：

```js
window.JY_UI_BUILD = '1.7.18';   // 从 1.7.18 之后没人再改过
```

它本该用来分辨「功能没做」和「页面没刷」，结果自己先烂了。于是连着几轮，
我改完前端只能让用户「关掉再打开」，而**根本没法确认**他看到的是哪一版。

### 改法

1. **服务端注入**：`/ui/zhishu.html` 响应时读 `package.json` 的 `version`，替换页面里的
   占位戳 ⇒ 戳永远等于插件版本，不会再忘记改。
2. **页面自愈**：加载后拉一次 `/dsh/health`（带 `X-Device-Key`），把后端 `version`
   与自己的戳比：

   - 不一致 ⇒ 说明这个 WebView 跑的是旧页面 ⇒ **自动 `location.reload()` 一次**；
   - 用 `sessionStorage['jy-ui-build-reloaded-<版本>']` 记住「本版本已刷过」，
     避免刷新循环。

3. `/dsh/health` 增加 `version: PLUGIN_VERSION`。

### 闸门

`ui-build-stamp.mjs`：服务端必须从 package.json 注入、页面里的戳必须是 `unknown` 占位、
**不许**再出现写死版本号、自愈逻辑必须带「已刷过」标记与设备 Key、health 必须带 version。

## 2.3.4 — 2026-12-13

**改：绿字 `+30` 保留，展开那行补回「含昨日活跃 30」与「今日对话已发出」。**

### 用户反馈

> 「还得有那个字段提醒呀，提醒它是昨日活跃得到的，然后还有像之前一样显示那个今日活跃，
>   对话已发，怎么现在就直接变成只显示本插件已领取 30 积分了呀。」

绿字 `+30` 已经出来了（`clm` 走通），但展开那行落到了旧的固定文案
「30 积分 · 本插件今日已到账」，来源和「今天对话发没发」都丢了。

### 改法

`intlGrantedToday > 0` 时，展开那行改成：

```
今日已到账 30 分（含昨日活跃 30）· 今日对话未计入，点签到可补发
```

- `（含昨日活跃 30）` 由 `intlActivityArrived` 决定；
- 后半句由 `intlActivity.sent` 决定：已发 → 「今日对话已发出，明日到账」；
  未计入 → 「今日对话未计入，点签到可补发」。

### 闸门

`wb-activity-today.mjs`：展开文案必须含「含昨日活跃 30」，
且必须保留「今日对话已发出 / 未计入」这条状态。

## 2.3.3 — 2026-12-13

**修：绿字改成改后端字段（`clm` / `claimStatus`），不再指望页面 JS。**

### 我之前的判断错了

用户连着几次问：「你改那个网页页面的时候，它不是会立即生效吗？」

回头看证据，很明确：

| 改动类型 | 是否在界面上看得到 |
|---|---|
| 后端文本（`claimNote`） | **每次都立刻看到** |
| `zhishu.html` 里的渲染逻辑 | **一次都没生效过** |

⇒ 账号卡是**原生界面**按后端字段画的，网页那套改动到不了那里。
我之前一直在改网页，方向就错了 —— 这是我反复「写了没效果」的真正原因。

### 改法

绿字（「无可领 / +25 / 已领取」那个位置）由 `clm` + `claimStatus` 决定，所以：

签到**没**领到、但今天有活跃到账时（`clm === 0` 且 `grantedTodayTotal > 0`）：

- `clm = 到账合计`（今天发放的包面额之和）
- `claimedToday = true`
- `claimStatus = 'ok'` ⇒ 原生界面画成 **`+30`**

⚠️ **只补 `clm === 0` 的情况**：签到领到 25 时 `clm` 已经是 25，再补就成了
25+30=55 的**重复计数**（那 30 已经在余额里、也在 `grantedTodayTotal` 里）。

⚠️ `claimNote` 同时写「今日已到账 N 分 · 昨日活跃 +30 已到账」，让展开后能看清来源。

## 2.3.2 — 2026-12-13

**加固：今日到账数字同时写进 `claimNote` —— 页面没重载也能看到。**

### 为什么还要再加一层

2.3.1 把绿字改成「今日到账合计」，但那是**客户端 JS** 渲染的：页面不重载，
徽标就还是旧的「无可领」。而后端已经给了 `intlGrantedToday: 30`（当场验过）。

`claimNote` 是**后端文本**，页面再旧也会显示 —— 所以两边都写：

```
今日已到账 30 分 · 昨日活跃 +30 已到账
```

### 判据

- `grantedTodayTotal` > 0 ⇒ 加「今日已到账 N 分」；
- `activeGrantToday === true` ⇒ 再加「昨日活跃 +30 已到账」；
- 两者都无 ⇒ `claimNote` 原样，不编。

## 2.3.1 — 2026-12-13

**改：绿字直接显示「今日已到账」合计（签到 + 活跃），不再依赖任何通知。**

### 用户的分析（对的）

> 「它获得活跃额度不会发那个通知…到点之后就自动出现在账号里面，然后导致你的那个判断
>   机制一直出错。要不那个绿色的字就显示，今日已领取的额度吧。也包括签到的，也包那个
>   活跃额度的。把它们加在一起。既然它不会在后端发通知…那你就自己识别呗。」

上游发活跃额度**确实没有任何通知 / 回调** —— 我的判据一直是「读余额包自己算」，
但输出放在了单独一行小字上，位置反复出错。用户的方案更稳：**直接改绿字本身**。

### 改法

后端新增 `grantedTodayTotal`：遍历余额包，把 **`cycleStartTime` 落在今天**的包
按面额（`total`，不是 `remaining`）求和 —— 25（签到）与 30（活跃）都会被算进来。
`cycleStartTime` 就是发放时刻（实测逐秒对得上 `CreateTime`）。

前端：`intlGrantedToday > 0` 时

- 徽标（原来显示「无可领」那个位置）→ **`+N`**（绿色）
- 展开后「今日已领额度」→ `今日已到账 N 分（签到 + 活跃，按发放时刻统计）· 含昨日活跃 30`

没有到账就保留原来的「无可领 / 未领取」，**不编数字**。

⚠️ 独立那行 `acc-arrived` 小字**已撤掉**（信息进绿字了，两处重复反而乱）。

### 闸门

`wb-activity-today.mjs`：徽标必须用 `intlGrantedToday`、必须显示 `+N`、
展开文案必须写「签到 + 活跃」、**不许**再出现 `__wbToday` 闸门；
另断言 `acc-arrived` 那一行已撤掉。

## 2.3.0 — 2026-12-13

**修：「昨日活跃 +30 已到账」这次挂到「无可领」那个徽标正下方。**

### 用户指出的关键点

> 「它那个显示无可领的地方，不就是和显示已领的积分的那个是一样的地方吗？
>   你找不到那个地方给它加上去吗？」

对。那个位置就是 `.acc-side` 里的 `.acc-claim`（显示「无可领 / 已领取 / +25」的那个元素）。
前两次我都挂错了：

| 版本 | 挂在哪 | 为什么看不到 |
|---|---|---|
| 2.2.5 | `.acc-body` | 那块在 `.acc-detail` 里，默认 `display:none`，只有点开卡片才展开 |
| 2.2.8 前 | 同上 + 用 `__wbToday` 当闸门 | 页面跨零点后 `__wbToday` 还是昨天，条件恒假 |

### 现在的做法

在 `.acc-side`（与「无可领」同一列）里，紧跟徽标追加一行：

```
115
积分
无可领
昨日活跃 +30 已到账     ← 这行
```

- 判据只有 `a.intlActivityArrived === true`（后端由余额包算出来的，与日期无关）；
- **没有任何日期闸门**；
- 绿色小字、允许换行右对齐（右列窄）。

另外 2.2.9 已经把同一句拼进 `claimNote`，所以展开卡片后「今日已领额度」那行也会带上 ——
**折叠、展开两个位置都能看到**。

### 闸门

`wb-activity-today.mjs` 增加：到账那行必须挂 `.acc-side`、必须用 `.acc-arrived` 类、
**不许**出现 `__wbToday` 闸门，并必须有对应样式。

## 2.2.9 — 2026-12-13

**改：「昨日活跃 +30 已到账」也写进 `claimNote` —— 展开后「今日已领额度」那一行，不依赖页面版本。**

### 用户报障（第三次）

> 「它怎么还是没有显示小字在下面呀？那个小字的接口是啥呀？为什么你老是接不上呢？
>   他那个账号那里就没有显示领取多少多少昨日的活跃额度，他就显示未领取。」

### 定位

后端一直是对的（`curl /dsh/channels` 当场看到 `intlActivityArrived: true`），
问题都出在**前端那行小字**上：先是挂到了折叠态看不见的 `.acc-body`（2.2.7 修），
再是拿「页面加载时刻的今天」当闸门、跨零点恒假（2.2.8 修）。

但用户每改一次都要等页面重载才看得到，中间一直是「无可领」这个**上游状态**在说话。

### 改法

把到账信息**拼进 `claimNote`**（`shapeAccount` 的产物）：
展开账号卡后「今日已领额度」那一行原本显示的就是

```
签到活动未开启 · 保活对话已发出并读完（chat_request_send 随对话计入）
```

现在会在后面接上 ` · 昨日活跃 +30 已到账`。

这条是**后端给的文本**，前端只是原样渲染 ⇒ 不依赖页面版本、也不依赖任何前端改动。

⚠️ 只在 `activeGrantToday === true` 时拼；没有底稿时用「今日无签到额度」起头，
绝不写「已到账」来凑。

### 闸门

`wb-activity-arrived.mjs` 增加一条：后端必须把到账拼进 `claimNote`，且缺失底稿时
要有一句可读的开头。

## 2.2.8 — 2026-12-13

**修：「昨日活跃已到账」还是不显示 —— 跨零点后页面里的「今天」是旧的。**

### 用户报障

> 「它还是没有显示呀，到新的一天了…它那个活跃已经到账了，但是它没有显示在那个应该在的
>   那个位置，那个绿色的小字下面显示已昨日活跃额度已到账，那个字样没有啊！」

### 根因

```js
if(a.intlActivity && a.intlActivity.day && a.intlActivity.day === window.__wbToday){ … }
```

`window.__wbToday` 是**页面加载那一刻**算出来的、跨零点不会重算。
用户 00:17 看的时候页面还是 23:xx 打开的 ⇒ `__wbToday` 仍是 `2026-12-12`，
而后端给的 `intlActivity.day` 已经是 `2026-12-13` ⇒ **条件恒假，那行一个字都不渲染**。

后端当场核对：`arrived: true`（两个号都是）、装的是 2.2.7、服务端页面里代码也在
⇒ 不是没生效，是被这个日期闸门挡掉了。

### 修法

判据改成「**有 `intlActivity` 就渲染**」：

- `arrived` 是**余额包里算出来的**，与日期无关；
- `sent` 反映最近一次记账；跨天后显示「今日活跃未计入 · 点签到可补发」——
  这正是用户此刻该看到的信息（而不是整行消失）。

### 闸门

`wb-activity-today.mjs` 新增硬断言：**不许**用 `intlActivity.day === __wbToday` 做渲染闸门，
判据必须是 `if(a.intlActivity)`。

## 2.2.7 — 2026-12-12

**修：「活跃」那行挂在折叠态看不见的地方 —— 挪到「+25」下面。**

### 用户报障

> 「你逗我呢？详情页面哪里可以选模型看呀？不就应该加在那个下面的那个总览页面往下翻的
>   那个渠道卡那里，它不是有个加 25 吗？不应该就在加 25 的下面加吗？加 25 下面没有显示呀？」
> 「我重启过了呀，还是没用啊，它是不是被渠道卡那里给挡住了？」

### 根因：挂错了父节点

```css
.acc-detail{display:none; ...}
.acc.open .acc-detail{display:block}
```

我 append 到了 `.acc-body`，而账号卡的**明细区**默认 `display:none`、只有点开卡片
才展开。而「+25」在 `.acc-side` 里、**折叠态就看得见** ⇒ 用户翻遍渠道卡也看不到那行字。

不是渲染 bug，也不是重启没生效 —— 后端 `arrived: true` 一直是对的
（`curl /dsh/channels` 当场验过）。

### 修法

- 渲染块从 `.acc-body` **挪到 `.acc-side`**（与「+25」同一列，折叠态可见）；
- 右侧列很窄 ⇒ 文案压短并允许换行右对齐：
  - `昨日活跃 +30 已到账`
  - `今日活跃已发出 · 次日到账` / `今日活跃未计入 · 点签到可补发`
- 样式：`text-align:right; white-space:normal; max-width:124px`。

### 闸门

`wb-activity-today.mjs` 新增一条硬断言：渲染必须 `querySelector('.acc-side')` ——
挂 `.acc-body` 折叠时看不见，这条以后再被改回去会立刻红。

## 2.2.6 — 2026-12-12

**修：「昨日活跃已到账」那行字从来不出现 —— 时区加了两次。**

### 用户报障

> 「不是，它没显示啊，这个字样显示在哪啊？」

### 根因

```js
const todayLocal = formatDay(Date.now() + 8 * 3600 * 1000);   // ← 多了这 8 小时
```

`formatDay` **内部已经**做过 UTC+8 换算（`ui-shape.ts`：`new Date(n + 8 * 3600 * 1000)`）。
我又加了一次 ⇒ 实测：

```
本地现在: 2026-12-12 20:40
formatDay(now)     = 2026-12-12   ← 正确
formatDay(now+8h)  = 2026-12-13   ← 旧写法，算成了「明天」
```

而包的 `cycleStartTime` 是 `2026-12-12 01:35:38` ⇒ **永远比不上** ⇒
`activeGrantToday` 恒 false ⇒ 界面上那行从来不渲染。

### 修法

`const todayLocal = formatDay(Date.now());`

### 闸门

新增 `wb-arrived-tz.mjs`：

- 先钉住前提「`formatDay` 内部已有 `+ 8 * 3600 * 1000`」（读源码，不 import ——
  那个模块会一路引到宿主依赖，仓库目录直接跑会 ERR_MODULE_NOT_FOUND）；
- 再禁掉调用点的 `formatDay(Date.now() + 8h)` 写法；
- 判据本身（面额 30、`cycleStartTime`、`activeGrantToday`）**不许**为了修时区被删掉。

## 2.2.5 — 2026-12-12

**加：WB 国际版账号卡显示「昨日活跃 +30 已到账」。**

### 用户要求

> 「能不能再加一个显示昨日活跃已到账？」

### 判据（这次有实测依据）

上一版我撤掉过「按到期日猜哪批是活跃」—— 因为 `until` 是**到期日**，不是发放时刻。
这次找到了**真的发放时刻**：余额包自带 `cycleStartTime`，逐秒对得上 `CreateTime`。

两个账号的真机数据：

| 包的发放时刻（UTC+8） | 面额 | 来源 |
| --- | --- | --- |
| 2026-12-11 09:41 / 09:57 | 30 | 前一天的活跃 |
| 2026-12-12 01:35 / 00:41 | 30 | 12-11 的活跃 |
| 2026-12-12 00:00 | 25 | 当天签到 |

⇒ **「面额恰好 30 且 `cycleStartTime` 落在今天」= 昨天那笔活跃今天到账了。**
25 是签到、100 是 Free Plan，面额不同，不会被误认。

⚠️ **到账时刻不固定**（实测一次 00:41、一次 09:41）⇒ 只按**自然日**判，不写死时刻 ——
   这正是上一版出错的地方（拿到期日当发放时刻，真实数据上一次也命中不了）。
⚠️ 拿不到 `cycleStartTime` 就**不下结论**（少了这一行，也不编）。

### 展示

账号卡那行现在是两件事，分开说：

- `昨日活跃 +30 已到账` —— 昨天那笔到了（余额包里真有这个包）；
- `今日活跃已发出 · 30 积分次日到账` —— 今天这笔发出去了（我们自己的记账）；
- 今天没发成时仍显示 `今日活跃未计入 · 点一次签到可补发`。

### 闸门

新增 `wb-activity-arrived.mjs`：面额必须卡 30、必须用 `cycleStartTime`、必须按今天判、
取不到不下结论、只对 workbuddy 下发、前端用严格相等、两条措辞分开。

## 2.2.4 — 2026-12-12

**改：WB 国际版「今日已领」徽标说明签到与活跃是两条腿，别让人以为漏了 30。**

### 用户提问

> 「他不是今天已经领取了活跃的了吗？怎么我没看到那个绿色的加号显示加 55，而是只显示
>   签到的加 25？今天不是已经领了？25+30，它不应该显示加 25，然后加 30，或者说直接
>   加 55，然后下面再显示一个活跃已领，或者说签到已领吗？」

### 事实（真机数据）

```
fjy54188: pts 85  clm 25  intlActivity {sent:false, day:2026-12-12}
fjyfyj  : pts 215 clm 25  intlActivity {sent:false, day:2026-12-12}
```

- `clm` **只统计「领取」类动作** —— 签到那 25 分；
- 活跃那 30 分是上游**自动发放**，**不进 `clm`**，而且**次日**才到账
  （实测到账时刻不固定：一次 09:41、一次 00:41）；
- 那 30 分其实**已经在余额里**了：`30@2027-01-12` 那一批就是 12-12 01:35 到账的
  （来自 12-11 那次活跃）。

⇒ 面板上「+25」是**对的**。用户以为漏了，是因为界面上没有任何地方说明活跃那条腿在跑。

### 改法

只在 **workbuddy + 今天活跃确实已发出** 时，把徽标与副文案换成实话：

- 徽标：`+25 签到`
- 副文案：`25 积分（签到）· 活跃另 30 分次日到账，不计入这个数`

**不把 30 加进主数字**：显示「+55」而实际只到 25，正是本仓库反复修的那类假数字。

⚠️ 活跃没发出 / 未计入时**不加**这句后缀 —— 说「次日到账」却不一定会到，就是骗人。
其余渠道的文案一字未动。

### 闸门

新增 `wb-claim-badge.mjs`：主数字不许出现 `clm + 30`、后缀的判据必须是
`sent === true` 且 `day === 今天`、活跃未发时仍用原文案。

## 2.2.3 — 2026-12-12

**撤：「活跃(次日)」这个桶名标注 —— 它建立在错误的前提上，真实数据里一次也匹配不到。**

### 用户提醒

> 「活跃发放的时间，我现在具体还不知道，你注意一点。」

提醒得对。我去查了真机数据，取证实测推翻了上一版（2.2.1）的判据。

### 实测取证（两个 WB 国际版账号，`get-user-resource` 的包创建时刻）

| 账号 | 30 分包裹的 `CreateTime`（UTC+8） |
| --- | --- |
| fjy54188 | 12-11 09:41、12-12 01:35 |
| fjyfyj | 12-11 09:57、12-12 00:41 |

外加 `Buddy AI Check-in Bonus Credits 25` 创建于 **12-12 00:00**（= 那次签到的 25 分）。

### 两处错

1. **判据取错了字段**：我做的是「桶的 `until` == 昨天 ⇒ 这是活跃 30」。
   而 `until` 来自上游 `deductionEndTime` —— 那是**一个月后的到期日**（实测 2027-01-11 / 01-12），
   **根本不是发放时刻** ⇒ 那条判据在真实数据上一次也命中不了。
2. **前提也不成立**：「次日到账」只是从一条记录推的。实测两次到账分别在
   **上午 09:41–09:57** 与 **午夜后 00:41–01:35** —— 时刻**不固定**，
   用户也明说「我现在具体还不知道」。

### 现在的行为

- **撤掉** `isWbActive30` 与「活跃(次日)」桶名，配套的 `dayBeforeOf` 一起删干净；
- **保留**账号卡上那条「活跃今日已发出 / 未计入」—— 它是**我们自己记的**
  （由保活对话真的成功与否决定），不依赖对上游的任何猜测；
- 闸门 `wb-active-bucket-label.mjs` 整篇改写：现在守的是「**别再有这种猜测**」，
  并带一条「注释里说明历史可以、代码里不许出现」的剥注释判据。

## 2.2.2 — 2026-12-12

**加：WB 国际版账号卡上显示「今天的活跃发了没有」。**

### 用户要求

> 「可以加…把今天已发过的活跃也显示出来，不用等到明天才确认。」

### 为什么需要

活跃是**次日**才结算成积分包的 ⇒ 当天面板上**没有任何反馈**：
用户只能看到「昨天的 30 已到账」，看不出「今天这一发到底成没成」，
要等到明天才知道，中间没法补救。

### 做了什么

**后端**（`workbuddy-intl-activity.js`）：

- 新增进程内表 `activitySentOn`（键 = 账号 uid，值 = UTC+8 日期）；
- **只在 `chat.credited === true` 时记账** —— 14018（额度耗尽）/ 11128（渠道校验）/
  网络失败一律不记。记了会让用户以为今天已经完成，从而不去补发；
- 导出 `workBuddyIntlActivityToday(uid)`，返回 `{ sent, day }`，**始终带 `day`**。

**下发**（`index.js`）：只在 `d.id === 'workbuddy'` 时给账号加 `intlActivity` 字段。
⚠️ 账号 uid 在凭据里而凭据读取是**异步**的，而 `accounts: entries.map(...)` 是同步的
⇒ 先并行解析好 `accountUids` 再进 map（第一版直接塞进对象字面量里，语法就错了）。

**展示**（`zhishu.html`）账号卡多一行：

- 已发 → 「活跃今日已发出 · 30 积分次日到账」
- 未发 → 「活跃今日未计入 · 点一次签到可补发」
- ⚠️ 状态日期不是今天**就不渲染**（那是上一轮的旧状态，留着只会误导）。

⚠️ `sent:false` 有两种含义（没跑过 / 跑了没计入），文案**不区分** —— 两种都该让用户
去点一次签到，猜是哪一类只会增加噪声。

⚠️ 进程内 Map：重启后当天会「忘掉」，界面退回「未计入」。宁可让用户多看一次
「未计入」（可以再点一次，上游按天幂等），也不**假报已发**。

### 闸门

新增 `wb-activity-today.mjs`：记账必须挂在 `credited === true` 上、
只有 workbuddy 才下发、前端只在日期对上时渲染、两种文案都在。

## 2.2.1 — 2026-12-12

**加：WorkBuddy 国际版把「次日活跃 30」标出来（面板上一排「活动 30」谁也分不清）。**

### 用户原话

> 「WB 是真有，签到和活跃都有了。一个签到是加 25，一个活跃是加 30。你看你能不能把那个
>   活跃加 30 的给，把它加到那个增加那里。它现在增加显示 25，但是实际上增加今天是 55 了。
>   而且活跃它好像是要到几点才会增加的，不像签到，它晚上签到它就可以签到成功了。
>   而且活跃的它是次日才可以领。然后你可以加一个什么，次日活跃积分已得 30。」

### `records-ledger` 实拍（UTC+8）

```
12-11 10:02  签到 → 「签到活动未开启」
12-12 00:00  签到 → 25 分，附注「活跃已上报（连登 2 天）」
```

⇒ **签到当天就能成**（活动开着时）；**活跃是次日才结算成积分包** ——
12-12 00:00 看到的那一笔 30，是 12-11 那次活跃的次日到账。两条腿完全独立。

### 改了什么

上游余额接口只给「积分包 + 到期日」，不说是哪个活动发的 ⇒ 面板上一排「活动 30」
分不清。**判据（C）：按到期日认前一天那批 30** ——

- 只有 `workbuddy` 渠道、`kind === 'act'`、金额恰好 **30**、且到期日 == **昨天** 才标；
- 标签显示成 **「活跃(次日)」**，其余桶名不变；
- 认不出来就**不标**（把签到发的 30 标成活跃，用户会以为活跃已到账、
  当天少发一次对话 —— 宁可少标，不可标错）。

⚠️ 那个「到期日」是 `expire_at_ms` 被格式化成 `YYYY-MM-DD` 后的**前 10 位**，
不要拿展示用的 `MM/DD` 去比（第一版就这么写错了，被用例抓出来）。

### 闸门

- `wb-active-bucket-label.mjs`：拿页面上那两个函数在沙箱里**真跑**，用今天的实测形态
  （12-12 看到 12-11 的 30）断言命中，并用签到那笔 30（到期 2027-01-12）断言**不**命中；
  另锁跨月 / 跨年边界与「别的渠道不标」；
- `workbuddy-settle-time.mjs`：签到链路**不许** import 活跃链路、活跃那一发必须在
  总预算内且不许抛错把签到带红、不许自称「已到账」。

## 2.2.0 — 2026-12-12

**修：「全部关闭」会把渠道的模型列表清成 0（找不到模型，也开不回来）。**
**修：「重新拉取目录」只对 WB / CB 生效。**
**加：Accio 登录提示（手机请切电脑版网页）。**
**加：MiniMax 签到失败后再等 5 分钟自动补一次。**

### ① 一键全关之后，模型列表空了（用户实拍：小力孩 45 个全关 → 已开启 0 · 已关闭 0）

根因在 `/dsh/channels` 的组装：

```js
if (showAllModels && !models.includes(m.id)) models.push(m.id);   // 旧
```

`showAllModels` 只在「冻结 / 渠道被关」时为真。而宿主 `listModels()` 会**按
`disabledModels` 过滤** ⇒ 一个渠道只要被「全部关闭」，`models` 就成空数组，
`off`（= `models` ∩ 已关闭）也跟着变空 ⇒ 界面上两个计数都是 0，
**连把它们重新打开的入口都没有了**（那个入口正是靠 `models` 列表渲染的）。

修法：判据去掉 —— 任何渠道都把适配器的全量目录并进 `models`。
`models` 的语义是「这个渠道有哪些模型」，与「开了几个」是两件事。

### ② 「重新拉取目录」只支持 WB / CB

`refreshCatalog` 的判据是 `typeof adapter.catalogSources === 'function'`，
而这个方法**只有 buddy 适配器有**（它要区分企业端点 / 配置端点两路）。
其余十几家目录型适配器没有 ⇒ 点按钮只会得到「该渠道不支持重拉目录」。

修法：`CatalogBackedAdapter` 基类补上 `catalogSources()` 与 `refreshCatalog()`，
buddy 继续覆盖自己的多来源版本；拿不到 `catalog.refresh` 的渠道如实回
`{supported:false}`，桥翻成「该渠道的模型目录是内置清单，没有可重拉的远端目录」。

### ③ Accio：手机版网页登录「显示成功但没登上」

用户实测：手机浏览器切「电脑版网页」登录 → 真的跳转并回到插件、登录成功；
切「手机版网页」→ 页面显示登录成功，但**不跳回**本地回调，账号没建起来。

修法：只对 **accio** 这一家加提示（其他渠道没有这个证据，写了就是编）：
「手机登录前请把浏览器切换成电脑版 / 桌面版网页再登录」。

### ④ MiniMax 签到：保留短重试，再加 5 分钟后台补领

用户要求「保留你改的那个，然后再加上可以再多等 5 分钟」。

前台仍只等 1.2s + 2.4s（点一下按钮几秒内要有结果），5 分钟那一发用
`setTimeout(...).unref()` 在后台补；**按「token 指纹 + 当天」去重**，
所以连点按钮也不会在后台堆出一串请求。那一发的结果不写回本次记录
（本条已落库），成不成由下一次状态读取体现。

### 顺带回答：那 25 分是签到发的，还是活跃发的

`records-ledger` 原句：

```
12-11 16:00:37 workbuddy fjy54188 amount 25 ok
  活跃已上报（连登 2 天） · 保活对话已发出并读完（chat_request_send 随对话计入）
```

**金额 25 来自签到响应**（`claimDailyCheckin` 的 `credit` 字段），后半句是活跃上报的附注。
而 12-09 / 12-10 / 12-11 凌晨那三次都是「签到活动未开启」——
说明 12-11 16:00 这一轮**签到活动确实开了**，发的是 25 分，不是之前预期的 30。
（`daily_credit` 字段在活动期外读出来是 100，与实发 25 不是同一个口径，不要混用。）

## 2.1.10 — 2026-12-11

**修：模型管理抽屉的三个交互缺陷（关一个就跳页 / 批量按钮位置不对 / 一键关闭「显示关了实际没关」）。**

### 用户原话

> 「你关闭模型的时候，它关一个它就跳到那个已关闭那里，不应该跳的，关闭它就弹个提示
>   出来就行了…可能要进行连贯地关闭，这样子一直跳，要切换很麻烦。」
> 「一键关闭不应该只放在那个已开启那里吗？然后一键开启不是应该放在已关闭那里吗？
>   而且好像点了没用啊，点了它显示说已关闭多少多少个模型，但实际上好像没关。」

### 三条各自的根因

| # | 现象 | 根因 |
|---|---|---|
| ① | 关一个就跳到「已关闭」 | `toggleModel` 收尾写 `mmTab = (c.off.indexOf(m)>=0) ? 'off' : 'on'` —— 跟着模型走 |
| ② | 两个批量按钮永远并排 | 按钮是写死的两枚，没有按当前 tab 取舍；在「已开启」页点「一键全部开启」只会得到一句「已经全部开启了」的噪声 |
| ③ | 「已关闭 N 个」但列表没变 | `mmAllOff` / `mmAllOn` 只统计 `done`，**从不把结果写回 `c.off`** ⇒ `mmRefresh()` 用旧数据重画 |

⚠️ ③ 特别说明：**后端其实是真的落库的**（`PATCH /channels/:id/models/:model` →
`pool.setModelDisabled`）。坏的只是这一层的本地状态 —— 所以「刷新整页后其实关上了」，
但当场看列表完全没反应。单条开关（`toggleModel`）本来就写 `c.off`，所以只有批量那条坏。

### 修法

- `toggleModel` 不再动 `mmTab`，只 `mmRefresh` + toast（可以连着关）；
- 批量按钮按 tab 二选一：已开启页只给「一键全部关闭」，已关闭页只给「一键全部开启」；
- 批量收尾把**真正成功**的模型并进 / 摘出 `c.off`，再重画；`{ok:false}` 也算失败（不只靠 catch）；
- 批量操作同样**不跳 tab**。

### 闸门

新增 `model-mgr-bulk.mjs`：`toggleModel` 不许出现 `mmTab =`、批量按钮必须含 `mmTab==='off'`
分支、两个批量函数必须写 `c.off` 且不跳 tab、`{ok:false}` 必须计失败，并带反向控制。

## 2.1.9 — 2026-12-11

**修：MiniMax 国际版领取失败 —— 上游签到端点抖 500，我们一次就判死。**

### 用户报障

> 「MiniMax国际版…为什么领取失败？仔细查一下。」

### 查到的证据

`records-ledger` 里那一条：

```json
{"kind":"claim","channel":"minimaxintl","account":"MiniMax254026",
 "amount":0,"status":"failed","note":"服务端返回 HTTP 500"}
```

拿账号真 token 直接打上游（同一 URL、同一 token，只有时间不同）：

| 时刻 | 调用 | 结果 |
| --- | --- | --- |
| 23:23 | `POST /signin/claim?timezone_id=Asia/Shanghai`（插件那次） | `HTTP 500` `{"base_resp":{"status_code":1406011050,"status_msg":"Something went wrong. Please try again later."}}` |
| 23:24 | 同上 | 500 |
| 23:25 | 同上 | 500 |
| 23:27 | 同上 | **200，`claim_result:1`，`points:400`** |

同一时刻余额端点（`/credit/details`）照常 `200`、余额 800 正常 —— **凭据没坏**。
拉全量发放记录也只看到 3 笔（11-22、12-07、12-11 23:27 我自己这笔），
说明当天此前**并没有领过**，不是「重复领取被拒」。

⇒ 结论：**上游签到服务在抖**，同一请求过几分钟就能过。原实现一次就
`return { kind: 'failed' }`，用户看到「领取失败」，而当天其实一分没少。

### 修法

`claimMinimaxDailyCheckin` 对 **HTTP 5xx** 重试两轮（1.2s、2.4s 退避）：

- 业务码（4xx、`claim_result` 非法）**不重试** —— 重试只会把同一件事再做一遍；
- 仍失败时文案改成「上游签到服务抖动，已重试 2 次仍失败；过几分钟再点一次通常就好」，
  别再让用户以为是自己账号的问题。

### 顺带说明（不是 bug）

重试期间我顺手用真 token 领了一次，**今天的 400 积分已经到账**
（`/credit/details` 里有 `granted_at_ms: 1797002859074`、`granted_amount: "400.00"`）。
这次实测同时确认了「上游抖动」这个判断。

### 闸门

新增 `minimax-claim-retry.mjs`：500 两次后成功必须判 `claimed`、一路 500 必须
`failed` 且文案指路、4xx 不许重试、已领过仍 `already-claimed` 且不重试。

## 2.1.8 — 2026-12-11

**修：粘贴网页登录态时先报「登录失败」，过一会刷新账号又出现了。**
**修：重点一次会在账号下反复堆网关 Key。**

### 用户报障

> 「在我添加账号的时候，它会先显示那个登录失败，然后但是过一会我在那个总览页面
>   那里刷新一下，然后它就会显示在渠道卡下面了。」

### 根因一：上游偶发网络失败被当成硬失败

`op-log` 实拍：

```
网页登录态建号失败：用网页登录态换 Key 失败：平台接口请求失败：fetch failed
```

而**同一串 cookie 隔几秒就能成功**（本仓此前也实测到 `ETIMEDOUT`）。
换 Key 那一发没有任何重试 ⇒ 一次抖动就让用户看到「登录失败」，
可账号其实过一会（或重试一次）就好了。

修法：
- 只对**网络类**措辞重试一次（`fetch failed` / `ETIMEDOUT` / `ECONNRESET` /
  `ENOTFOUND` / `aborted` 等），退避 800ms；
- 平台明确回业务码时**不重试**（重试只会把同一件事再做一遍、多等一倍时间）；
- 网络失败的文案改成「网络连接上游失败（…）：cookie 本身没被拒，请再点一次」——
  别让用户去怀疑自己的 cookie。

### 根因二：先换 Key 再判重，重点一次就多一把 Key

兑换接口**每次都签发新的一对**（上游没有幂等键）。原实现先调兑换、再按
`user_id` 判重 ⇒ 用户「怕没成功再点一次」时，结果是**命中已有账号**，
但账号下已经多了一把用不上的 Key。

修法：**先归一化 cookie 并按 cookie 判重**，命中就直接返回 `existed`，
整段跳过兑换。

### 实测

- 判重命中：`{"ok":true,"value":{"accountId":"monkeycodeintl-0c9451db","existed":true}}`，
  **1 ms** 返回、账号数不变 ⇒ 确认没发上游请求；
- 闸门 `monkeycode-session-add.mjs` 新增两条断言：判重必须在兑换**之前**、
  网络类失败必须重试且文案不能是硬失败。

### 顺带说明（不是 bug）

`state.json` 里现在是**两个** MonkeyCode 国际站账号（`0c9451db` 与 `78d28ae5`），
凭据里的 `user_id` 也不同、cookie 也不同 —— 那是平台侧**两个不同的登录身份**
（一个 GitHub 登录、一个邮箱登录），不是判重漏了。要只留一个就在卡片上删掉。

## 2.1.7 — 2026-12-11

**改：去掉「粘贴凭据」这条挂着每个渠道的假入口。**
**改：MonkeyCode 两站的登录态提示写具体；不再暴露「粘贴 API Key」。**

### 用户原话

> 「我发现你那个渠道每个下面都有一个粘贴凭证那个啥的，这又不是每个渠道都有用，
>   你还在下面加那个东西。」
> 「然后你在个渠道下面给个提示说，手机端在网页登录登录后可添加获得 COO 那个什么的
>   插件，以获得登录凭证，粘贴到此处，然后那个 Key 登录的直接去掉吧。我在网页端都找不到。」

### 做了什么

1. **`chAuth` 兜底不再挂 `token`**：那条是通用兜底，而绝大多数渠道的凭据形态
   根本不是「随便粘一段 token 就能用」——它挂在每个渠道下面只会制造一条
   **看起来能点、点了必然失败**的假入口。需要粘贴的渠道由后端 `auth.methods`
   各自声明（MonkeyCode 两站的「粘贴网页登录态」就是这样来的）。
2. **两站不暴露「粘贴 API Key」**：站点上根本没有生成 Key 的入口（Key 是插件拿
   网页登录态换出来的），留着那一格等于让用户去站点上找一个不存在的东西。
3. **提示写具体**：改成「先在手机浏览器网页登录一次 → 用能导出 cookie 的浏览器
   扩展（或电脑上 F12 → Application → Cookies）复制 `monkeycode_ai_session` 的值
   → 粘到下面」。

## 2.1.6 — 2026-12-11

**修：MonkeyCode 两站点「去授权」不跳转 —— 那条路在手机上本来就是死的。**
**新增：粘贴网页登录态建号（手机上唯一的可行入口）。**

### 一、为什么「去授权」没反应

用户报障：「点那个去授权，它不跳转呀。它不跳转到那个浏览器啊。」

真机取证（`ps` 拍到的）：

```
/usr/bin/chromium --no-sandbox --remote-debugging-port=9555
  --user-data-dir=/tmp/monkeycode-login-L1onSa --window-size=1024,800
  https://monkeycode-ai.net
```

**Chromium 真的起来了，页面也加载了**，但它跑在 **Xvfb 虚拟显示器 :99** 上
（`linux-display.js` 的 `childEnvWithDisplay` 注入 `DISPLAY`）。手机屏幕上
根本没有这个窗口 ⇒ 用户看到的只有「不跳转」。

这类渠道（`loginViaBrowser()` 型：MonkeyCode 两站 / Magicrew / 百智云）的浏览器
授权是**桌面端设计**，手机上不可能完成。之前没人发现，是因为这两站以前没有
浏览器授权按钮（2.1.4 才补）。

顺带清理：这次点击留下的 2 个 Chromium（4 个进程 + zygote 若干）与 2 个
占位账号（`monkeycodeintl-b238c487` / `monkeycodeintl-552dca2d`）—— 进程已杀，
占位账号由 `sweepAbandonedMagicrewBrowserLogins` 或用户手动删。

### 二、新增「粘贴网页登录态」

平台侧真正需要的东西只有一样：**网页会话 cookie** `monkeycode_ai_session`。
拿到它就能：

- `POST /api/v1/users/ohmyagent/api-keys` → `oma_…` + `signing_secret`（推理）
- cookie 本身 → 余额 / 签到

⇒ 与浏览器登录拿到的凭据**完全等价**，只是把「cookie 从哪来」交给用户复制一次
（电脑浏览器 → F12 → Application/Storage → Cookies → 复制值）。

实现：

- `monkeycode-rpc.js` 新增 `addBySession`：换 Key → 读资料 → 按 **`user_id`** 判重
  → 落库（判重不能用 `api_key`：兑换**每次都签发新的一对**，用 key 派生 id
  会让同一账号每贴一次多一张卡）；
- 桥把 `type:'session'` 转成 `<provider>.addBySession`；
- 面板给两站加「粘贴网页登录态」，并 **`unshift` 到第一位**（默认方式不能是那条
  死路）；「浏览器授权」那条补一句如实说明（手机上没有可见窗口）。

**实测（真机 cookie）**：`monkeycodeintl.addBySession` 回
`{ok:true, accountId:"monkeycodeintl-0c9451db"}`，凭据里
`access_token: oma_…`、`signing_secret: omas_…`、`session_cookie`、`user_id` 齐全。

### 闸门

新增 `monkeycode-session-add.mjs`：RPC 必须用 cookie 换 Key、判重必须按 `user_id`、
面板必须有 `session` 方式且排第一、桥必须能转、浏览器那条必须写明虚拟屏限制。

## 2.1.5 — 2026-12-11

**修：MonkeyCode 点「登录」报 `unknown provider`。**
**修：账号卡与折叠态的到期日说的不是同一批积分。**

### 一、`unknown provider: …` —— `type` 和 `mode` 两个键名没对上

用户报障：

> 「你改的那个，我点那个登录，它怎么弹这个？unknown provider: 超级麦吉 际站 monkeycodeintl」

链路是这样的：

```
页面 addOpenLogin()  →  POST /channels/:id/accounts  { auth: { type: 'browser' } }
                     →  bridge.addAccount()  按 body.auth.type 分派
                     →  callJetHubMethod('account.create', { provider, mode })
                     →  jet-hub-rpc.js 各分支判 req.mode === 'browser'
```

转发那一步**只取 `body.auth.mode`**，而页面发的是 **`type`** ⇒ `mode` 恒为
`undefined` ⇒ 每个 provider 的浏览器分支全被跳过 ⇒ 落到最后那个 `else`：
`unknown provider: <provider>`。

**为什么以前没炸**：MonkeyCode 两站之前根本没有「浏览器授权」按钮
（2.1.4 才补上，见上一版）。按钮一出现，这条转发路径第一次被走到，缺陷立刻显形。

**修法**：`mode` 缺失时用 `type` 兜底。走到那里的 `type` 只可能是 `browser`
（`password` / `sms` / `apikey` / `token` 都在上面各自 return 了），所以兜底有界、安全。

**顺带修一处观感缺陷**：MonkeyCode / Magicrew / 百智云的浏览器登录是插件自己起一个
独立 profile 的窗口（`loginViaBrowser()`），**没有 loginUrl** ⇒ `pending` 是 false
⇒ 旧代码落到「这个渠道不需要打开登录页（直接填凭据即可）」这句提示，而且
**不启动轮询**。用户登完了界面也不会自己刷新。现在按 `accountId/pendingId` 认出
「后台登录型」，给正确提示并启动 `startLoginWatch`。

### 二、到期日：0 额度的旧包把日期带歪了

用户报障：

> 「有些渠道的对，有些渠道的不对，就比如那个刚改那个国际版的，它账号卡里面明明是
> 显示 1 月多到期的 30 积分，但是它在外面那个卡，它却显示 12 月 25 号到期。」

`bucketSplit`（折叠态那行的「含 X 积分 · Y 到期」）求和与取最近到期日时**不看金额**。
「已用完但仍在有效期内」的包（`remaining: 0` + `deductionEndTime` 还在）会把它自己的
到期日塞进 `next` ⇒ 折叠态显示的是那批 **0 积分**旧包的日期，而展开态的桶列表本来
就把 0 过滤掉了（`shown = sp.list.filter(amount>0)`）⇒ 两处对不上。

**修法**：判据统一到一处 —— **0 额度的批次既不算金额，也不算到期**。

### 闸门

- 新增 `account-create-mode-forward.mjs`：转发必须带 `mode` 且用 `type` 兜底、
  页面发的确实是 `type`、RPC 判的确实是 `req.mode`、后台登录型必须启动轮询，
  并带反向控制；
- 新增 `bucket-expiry-consistency.mjs`：从页面里抠出 `bucketSplit` 在沙箱里真跑，
  用用户实拍的形态（30 积分到期 1 月 + 0 积分旧包到期 12/25）断言 `next` 取前者，
  并带反向控制（旧实现必须取到 12/25）。

回归 **95 项全绿、0 失败**，`apply` 指纹 `4e8a95a6d3ee248e` 未变。

## 2.1.4 — 2026-12-11

**修：MonkeyCode 两站的「浏览器授权」从面板上消失了，只剩「粘贴 API Key」。**

### 用户报障

> 「MonkeyCode 国际站…这登录方式对吗？」
> 「我记得之前登录不是授权吗？怎么改成 Key 了？」
> 「我也找不到啊！我靠！」

用户去 `monkeycode-ai.net` 设置里翻了半天**找不到生成 Key 的地方** —— 因为那里
本来就没有：Key 是插件拿网页登录态去 `POST /api/v1/users/ohmyagent/api-keys`
**换**出来的（`exchangeMonkeycodeSessionForKey` + `loginViaBrowser`），不需要人工生成。

### 根因：两处同时断，缺一都不行

| # | 断在哪 | 后果 |
|---|---|---|
| ① | `ACCOUNT_LOGIN_AUTHS` 里**没有** `monkeycode` / `monkeycodeintl` | `methodsOfChannel` 取不到 auth 实例 ⇒ `loginViaBrowser` 判 false ⇒ 浏览器授权那格不出现 |
| ② | `API_KEY_CHANNELS` 里**有**这两家 | 于是只剩「粘贴 API Key」 |

`MonkeycodeAuth` 其实一直有 `loginViaBrowser()`（文件头写着「浏览器登录是主路径」），
只是实例没进那张映射表 —— 按钮就消失了。

### 修法

1. `ACCOUNT_LOGIN_AUTHS` 补 `monkeycode` / `monkeycodeintl`，**值必须是**
   `createMonkeycode()` 造出来的那对实例（与 service 注册、`JetHubAuths` 同一个对象，
   现场 `new` 一个会让面板 RPC 走到两个互不相干的实例）；
2. `API_KEY_CHANNELS` 移除这两家。
3. `jet-hub-rpc.js` 的 `account.create { mode:'browser' }` 分支**本来就有**
   monkeycode 三段式（占位 → 开窗读 cookie → 换 Key 落库、按 `user_id` 判重），
   所以补完登记即可，不需要另写登录流。

### ⚠️ 顺带查清：现有那条国际站凭据是坏的

`state.json` 的 `monkeycodeintl-9493d18d` 存的是
`{"access_token":"ms-10e3486b-580a-4ed3-be81-1ed0b9aa5f19"}`，而这一串与
`MODELSCOPE_ACCOUNT_C1CE2FD1` **逐字相同** —— 是拷贝时串了，不是 MonkeyCode 发的。
实测三处全 401：`/api/v1/users/status`、`/api/v1/users/wallet`、
`POST proxy.monkeycode-ai.net/v1/messages`。用浏览器授权重登一次即可覆盖。

### 闸门

新增 `monkeycode-login-methods.mjs`：两站必须在 `ACCOUNT_LOGIN_AUTHS`、
不得在 `API_KEY_CHANNELS`、不得现场 `new` 实例，并带**反向控制**（拿修之前的
片段跑同一套判据必须红）与**注释剥除自检**（本仓复发 5 次以上的假绿）。

回归 **93 项全绿、0 失败**，`apply` 指纹 `4e8a95a6d3ee248e` 未变。

## 2.1.3 — 2026-12-10

**修：WorkBuddy 国际版每天不发额度 —— `chat_request_send` 事件发错了地方。**
**修：肖恩AI 被限流后毫无退避，越撞越狠。**

### 一、WorkBuddy 国际版：活跃的实质触发点不是「上报」，也不是「建会话」

旧实现的三发是：`POST /v2/report`（上报事件）→ `GET /activity/growth/streak`（回读）
→ `POST /console/as/conversations/`（建网页会话）。代码注释里写着
「`/v2/chat/completions` 刻意不移植：既不进当日活跃计数、也要烧模型额度」。

**那句话是错的。** 社区逆向出的客户端行为是：`chat_request_send` 事件
**嵌在真实对话请求体里**（`extra_vars.growthEvent`），而不是单独调 `/v2/report`。

本次实测（fjy54188 账号，2026-12-10）：

| 动作 | 结果 |
|---|---|
| `POST /v2/report` | `code:0` 接受 |
| `POST /console/as/conversations/` | `code:0`，会话真建成（`id: 2130976936521900032`） |
| 两发之后 `POST /v2/billing/meter/checkin-activity-status` | **`active:false`、`streak_days:0`、`total_credits:0`** |

而同一时刻 `get-user-resource` 显示 Free Plan 100 额度**一分没动**
（`CapacityRemain 100`，`CapacityUsed 0`），两个 Bonus Pack 各 30 已用完
（`status:3`）。⇒ 单独上报 + 建会话都没点亮活跃，而「额度」这件事本身没问题。

**修法**：新增 `sendWorkBuddyIntlKeepAliveChat()`，把事件嵌进对话请求发出：

- `POST /v2/chat/completions`，`stream:true`，一句 `hi`；
- `extra_vars.growthEvent` 是**字符串**（`JSON.stringify` 一次），
  `conversation_id` 与请求头 `X-Conversation-ID` 逐字一致；
- 头带 `User-Agent: WorkBuddy/5.9.4`、`X-IDE-Name` / `X-Agent-Purpose` /
  `X-Agent-Intent` / `X-Requested-With`；
- 读到第一个 chunk 即收（不读完 `hi` 的回答）；
- 默认**开**，`DSH_WORKBUDDY_INTL_KEEPALIVE=0` 关。

**没删掉老路径**：网页会话仍保留，但只在保活对话**未计入**时才发
（它会在账号里留一条 `Hi` 会话，纯属可见垃圾）。`/v2/report` 照旧。
⚠️ 但注意：网页会话那条路径**本来就不发消息**（只 `POST` 建会话，不上模型），
所以它建出来的 `Hi` 会话在网页端也会显示成空壳 —— 用户看到的「没内容」现象
主要来自这里，加上保活对话被提前 cancel 两者叠加。保活对话改成读完流之后，
真正的对话是有完整回答的。

**同日第二次实测（新账号 fjyfyj，有额度）补出两个硬约束** —— 我第一次写的报文
还差两样东西，缺一样就是 400：

| 报文 | 结果 |
|---|---|
| 只有 `X-Conversation-ID` + `messages: [user]` | 400 `11128`「渠道校验」 |
| 补上 `X-Conversation-Request-ID` / `X-Conversation-Message-ID` | 400 `11128 first message is not system prompt` |
| 再补 `messages[0] = system` | **200 + 真 SSE 流** |

⇒ 三枚 Conv 头同值（无横线 32 位 uuid）+ wire 首条必须是 system，两条都写进代码
并在闸门里锁住。system 取值与 `buddy-adapter.js` 的 `LEADING_SYSTEM_PLACEHOLDER`
相同，但**刻意各写各的**（腾讯侧按前缀缓存，共享常量会让改一处波及所有会话前缀）。

**如实登记的未知**：本机账号现在处于额度耗尽状态，五个模型
（`deepseek-v4.1-flash` / `hy3` / `hy4-preview` / `glm-5.2` / `kimi-k2.7`）
返回**完全相同**的 `429 / 14018 Credits exhausted`。也就是说：

- ❌ **无法证实** `User-Agent` 真的被当硬门槛（额度检查排在 UA 校验之前，
  换三种 UA 结果一字不差）；
- ❌ **无法证实** 保活对话发出后额度真会到账 —— 这个号现在发不出去。

`14018` 被单列为「未计入」而不是失败：它是账号级状态，不是调用错误，
绝不能因此把签到判成失败（本仓有两轮这类事故史）。

### 一之二、保活对话改成**完整读完流**（用户 2026-12-11 网页端实拍）

用户登上网页版看到的是：

> 「它那个对话是还正在进行中，但是就是没有内容输出，然后一直在那里刷新，
> 一直在显示继续进行任务，但是没有一个完整的。」

原因是我第一版「读到第一个 chunk 就 cancel」。上游那边就留了个**永远在「进行中」
的半截会话** —— 既是用户账号里可见的垃圾，也是行为指纹上的硬伤（真实客户端会等
模型说完，「频繁断开」本身就常被列为风控信号）。

修法：逐行解析 SSE，读到 `finish_reason` 非空或 `data: [DONE]` 才返回。
⚠️ 实测形态里 `finish_reason` **是空串**（流中每帧都有这个字段），
所以判据必须认「非空」而不是「非 null」—— 用 `!== null` 会在第一帧就误判结束，
那正是同一个 bug 换个写法复发。这个形态已写进闸门。

超时兜底仍保留（`budget`），但**超时不判失败**：对话已经发出、可能已计入活跃，
把它报红会让签到平白变红（本仓两轮事故史）。

### 一之四、找到**唯一绕开 `14018` 的免费档**：`hy4flash-free`

用户提示「用那个混元 4 免费的呀，`hy4flash-free` 应该是这个」。实测旧号 fjy54188
（Free Plan 剩 100、两个 Bonus Pack 都 `status:3` 用光）：

| 模型 | 结果 |
|---|---|
| `hy4-preview` | 429 / `14018` |
| `hy4-preview-f` | 429 / `14018` |
| `deepseek-v4.1-flash` | 429 / `14018` |
| **`hy4flash-free`** | **200 + 真 SSE 流** |

⇒ 免费档走**独立额度池**，不撞 `14018`。故把它排到链首：保活对话固定用第 1 个，
前几位放付费档等于每个号先白撞 3 次。

⚠️ 用户给的是无横线 `hy4flash-free`，上游响应的 `model` 字段写 `hy4-flash-free`
（带横线）—— 以**请求体实测可用**为准，展示名跟着上游走。

### 一之三、`hy3` 挪到模型链末位

用户反馈「混元 3 好像都已经下架了，改成混元 4 免费版了」。本仓**没有**该账号的权威
模型列表可核对（`/v2/models`、`/v2/model/list` 都回 404），而 2026-12-10 实测
`hy3` 建会话仍 `code:0` 且真建出了会话 —— 「建会话成功」不等于「在售」，但也不等于
「已下架」。故**挪到末位**而不是直接删：只在前面几个都失败时才轮到它。
等拿到真实模型列表再决定删不删。

### 二、肖恩AI：登录被限流后的退避

`op-log` 里有 6 条「肖恩AI：登录失败（登录尝试次数过多，请 1 分钟后重试）」。
频率失控的根因早修了（cookie 缓存 + 刷新间隔 10 分钟），但**被限流之后没有退避**：
失败就清缓存，下一轮刷新立刻再撞一次，越撞越狠，余额长期读不出来。

修法：`loginBackoff` 表 ——

- 文案命中「尝试次数过多 / 登录过于频繁」才记退避；密码错、5xx **不退避**；
- 时长取上游给的「请 N 分钟后重试」（+10 秒余量），读不到用 5 分钟；
- 上限 1 小时，防止一个坏文案把账号永久锁死；
- 窗口内**一个请求都不发**（连登录都不试），文案如实说「还在限流退避中（约 N 分钟后重试）」；
- 任何一次登录成功立刻解除退避。

⚠️ 只影响**读余额**这条路径；调模型走另一套，不受影响。

### 闸门

- 新增 `workbuddy-intl-keepalive.mjs`：事件必须是字符串、会话 id
  头体一致、`message_length` 跟 content 走、`model_id` 与顶层 `model` 一致、
  `14018` 不判失败、保活计入后不建会话、`failed` 结局零请求、总开关真能关；
- 新增 `toter-login-backoff.mjs`：限流才退避、窗口内零请求、时长取上游、
  成功即解除、密码错/5xx 不退避。

回归 **92 项全绿、0 失败**，`apply` 指纹 `4e8a95a6d3ee248e` 未变。

## 2.1.2 — 2026-12-10

**修：发布包从 1.9.3 起白白大了 600KB —— `tools/` 被打进了包。**

### 用户报障

> 「1.9.3 加了什么？为什么它忽然加了这么多内存？」

（「内存」指**插件包体积**。）

### 实测

| | 包体积 | 解压后 | 文件数 |
|---|---|---|---|
| 1.9.2 | 4.31 MB | 13 MB | 367 |
| **1.9.3** | **4.91 MB** | **15 MB** | **475** |
| 2.1.1 | 4.98 MB | — | — |

**+597KB / +108 个文件。**

### 根因

**不是 1.9.3 的功能。** 那版只新增了 `lib/call-log.js`（9.6KB）和一个闸门。

真正的原因是：**我从 1.9.3 起改用 `tar` 手动打包，把整个仓库都塞了进去** ——
包括 `tools/`（105 个校验脚本，解压 2.2MB）。

而 `package.json` 的 `files` 白名单本来是：

```json
"files": ["lib", "locale/*.json", "cordis.patch.yml", "README.md", "CHANGELOG.md", "icon.svg", "docs"]
```

**根本不含 `tools`** —— 是手动 `tar` 绕过了 `npm pack` 的白名单。

### 修法

1. 新增 **`tools/pack.sh`**：统一打包入口，排除项写死（`node_modules` / `.git` / `*.tgz` / `tools`），
   不再靠记性；
2. 新增闸门 **`package-weight.mjs`**：
   - `pack.sh` 必须显式排除 `tools`；
   - `package.json` 的 `files` 不许含 `tools`；
   - **真打一次**：断言体积 < 4.9MB、包内无 `package/tools/`、有 `lib/index.js`。

反向验证：把 `--exclude='tools'` 去掉 ⇒ 当场红。

**结果：4.98MB → 4.37MB（省 612KB），与 1.9.2 基本持平。**

### 为什么 `tools/` 可以整目录排除

`lib/` 里对本地 `tools/` **零引用**（已核对；`lib/` 里出现的 `tools` 字样都是
外部服务的 URL 或注释）。那些是开发用的校验脚本与切换/回滚脚本，装到用户机器上
**不会被加载**，只是白占空间。

## 2.1.1 — 2026-12-10

**清理**：删掉排查过程中「猜错方向」留下的全部代码与闸门，只保留有证据的部分。

### 已删（我猜错时的产物）

| 删掉的东西 | 当初的错误假设 |
|---|---|
| 「页面加载 #N」打点（页面 + 网关 `/ui-boot` + 后端 `uiBoot`） | 以为 5-6 秒是页面加载慢 |
| 客户端「切走先断源」（`about:blank` + `fjy-unload`） | 以为卸载 iframe 撞车 |
| 闸门 `ui-boot-probe.mjs` | 同上 |
| 闸门 `frame-unmount-release.mjs` | 同上 |
| 闸门 `gpu-render-path.mjs` | 以为 GPU 驱动回退到软件渲染（**用户实测 GPU 两台都不动，证伪**） |
| 闸门 `ui-perf-and-homepage.mjs` | 混了上述几条 + 官网页断言（官网页已由 `channel-homepage.mjs` 独立覆盖） |

**根因是 1.7.19 的无限循环（2.1.0 已修）**，与上面这些全部无关。

### 保留（有净收益，已实测）

- **被盖住就停手**（`fjy-visible` / `__shouldWork` / 三个定时器）——用户明确要求保留；
  闸门换成新的 `page-idle-while-covered.mjs`，**只守这一件事**；
- gzip（省 68%）、字体独立缓存、去 `backdrop-filter`、去 iOS 滚动属性；
- `overrides-fetch-loop.mjs`（真 bug 的闸门，含旧代码递归 1001 次的复现）；
- `channel-homepage.mjs`（用户要的官网功能）。

### 数量变化

闸门从 98 项降到 **89 项** —— 少的 9 项正是上面删掉的 4 个文件里的断言。
清理后全绿，`apply` 行为指纹不变（`4e8a95a6d3ee248e`），说明删除没有改变任何注册行为。

### 一点反思

这次为了一个 bug 加了一堆「看起来合理」的防御，其中**没有一条**真正命中根因，
反而让代码和闸门都变复杂了。根因是一个 4 行的判断写错。
**以后先要证据，再改代码。**

## 2.1.0 — 2026-12-10

**找到并修掉「点对话卡死、CPU 单核拉满、手机发烫」的真正根因了。**
不是 GPU、不是内存、不是宿主 —— 是 **1.7.19 引入的一个无限循环**。

### 怎么定位到的

用户自己逐版本二分：**1.4.2 完全正常**，一路装到 **1.7.19 开始复发**。
（我前面那些猜测 —— 合成层、驱动回退、缺页抖动 —— 全部作废，向用户道歉。）

### 根因：一个永不停止的自激循环（1.7.19 引入）

`zhishu.html` 的链路面板里，为了显示「窗口 ·改」标记，加了一段「补拉覆盖表」：

```js
if(window.MM_OVR && Object.keys(window.MM_OVR).length===0 && !window.MM_OVR_LOADING
   && typeof window.mmLoadOverrides==='function' && API_LIVE()){
  window.MM_OVR_LOADING = true;
  window.mmLoadOverrides(function(){ window.MM_OVR_LOADING = false; render(); });
}
```

三处叠加成环：

1. `mmLoadOverrides` 把结果写进 `MM_OVR` —— **没有任何覆盖项时它就是 `{}`**。
   写这段时想表达「还没加载过」，实际表达的是「加载完了但一条都没有」
   ⇒ `Object.keys(...).length === 0` **永远成立**；
2. 回调里 `MM_OVR_LOADING = false` 又把闸门打开；
3. 回调里再调 `render()` ⇒ 下一轮又满足条件。

**请求 → 回调 → render → 请求 ……** 每圈发一次 HTTP、重绘整块链路面板。

### 为什么它「时好时坏」

用户改过任何一项「模型参数」时，`MM_OVR` 非空 ⇒ 循环自然停下。
没改过的用户（大多数）**100% 必然触发**。

### 为什么是「退出时卡死」而不是「打开时」

打开插件时循环已经在跑，但页面还在接管输入；累积到切走那一刻彻底堵死。
这也解释了「一直爆到切回原生才停」—— 只有销毁 WebView 进程才能停掉这个循环。

### 修法

用**独立的「已尝试」标记** `__ovrFetchTried`，只有真的发过一次才置位，与结果无关。
彻底断掉「空结果 ⇒ 再请求」这条路。

保存参数后仍允许重新拉一次（由用户点「保存」驱动，一次点击一次，不可能自激）。

### 闸门 `overrides-fetch-loop.mjs`（新增）

- 源码：不许再用 `Object.keys(MM_OVR).length===0` 当「没加载过」的判据；
- 运行时：让 `mmLoadOverrides` 返回空并立刻回调，断言总拉取次数有上限；
- **反向对照**：把旧写法在 vm 里跑一遍，断言它**必然失控**
  （实测递归 **1001 次**才被守卫截住）—— 让后来人一眼看到「为什么不能那样写」。

反向验证：把旧代码放回去 ⇒ 源码断言当场红。
全量回归 98 项全绿。

## 2.0.9 — 2026-12-10

针对「同版本 WebView，一台正常一台卡死」的**渲染路径**优化。
依据是用户在内核监控里抓到的实机数据，不是推测。

### 决定性证据（用户提供）

| 现象 | 数据 |
|---|---|
| K80 卡死时 | WebView `150%`，单核**长期 100%**，机身 **39.9℃**，功耗 -5.96W |
| 进程详情 | `CPU(AVG) 61%`，状态 **S(sleeping)**，`SWAP 79MB`，`oom_adj 0` |
| 持续情况 | **一直爆到切回原生才停**（用户强调） |
| 另一台手机 | 同样操作 **CPU 反而降低** |
| **WebView 版本** | **两台完全一致** |

### 判断

同版本 WebView + 不同机型表现相反 ⇒ 差异在 **GPU 驱动**
（K80 = `Mali-G925-Immortalis MC12`，MT6991）。

`S(sleeping)` 却持续吃满 CPU、RES 小幅波动、SWAP 缓升 —— 形态是
**每帧分配临时缓冲、算得比显示快**，典型是驱动**回退到软件合成**。
切回原生就停，因为那会销毁 WebView 进程。

### 改动（只碰渲染提示，不碰几何）

**① 去掉 5 处 `-webkit-overflow-scrolling:touch`**

iOS 专有属性，在 Android WebView 上**没有作用**，但部分驱动会把它当成
「这个滚动容器要独立合成层」的信号；本页有 5 个滚动容器（`.app` /
`.page-body` / `.cs-body` / `.api-list` / 侧滑页），叠起来可能就是压垮
那条驱动路径的最后一根稻草。

**② 主面板根加 `contain: layout paint` + `isolation: isolate`**

全屏 `position:fixed` 层天生会成为独立合成层。`contain` 让引擎不必为
「它可能影响外面」做额外记账，`isolation` 建立独立层叠上下文避免与宿主互相触发重绘。

⚠️ **定位一个字没动**：`position:fixed` / `inset:0` / `zIndex:30` / 背景色全部原样。
2.0.6 我把定位改成 `height:100%` 结果变成小框、被用户明确拒绝，这次不重蹈。
闸门里专门锁死了这三条，防止有人借「优化渲染」又改掉。

### 闸门

`gpu-render-path.mjs`（新增）：
- 不许再出现 `-webkit-overflow-scrolling`；
- 主面板必须有 `contain: layout paint` + `isolation: isolate`；
- **主面板定位必须仍是 `fixed` / `inset:0` / `zIndex:30`**；
- `backdrop-filter` 必须保持 0 处。

⚠️ 这一版里我踩了**两次同类假红**，都是断言片段撞上了新加的注释：
`ui-perf-and-homepage.mjs` 的 `window.__ovTimer` 现在也出现在 `__fjyHardStop`
的清理代码里（先出现、但没有 setInterval 回调），必须先定位到
`window.__ovTimer = setInterval` 那一处。已修。

反向验证：把 `-webkit-overflow-scrolling` 加回去 ⇒ 当场红。
全量回归 97 项全绿。

## 2.0.8 — 2026-12-09

针对「切走插件那一瞬间卡死」，做一处**只碰卸载、不碰布局**的改动。

### 用户的判断（我认为可信）

> 「我有点怀疑是在关闭插件的一瞬间和打开那个对话框的一瞬间有冲突或者什么之类的。」
> 「点对话的一瞬间就卡住，卡死了……连插件里面的也动不了。」
> 「它是有概率性的，大概率一点就卡住，小概率点的时候，它还能正常退出来。」

**「概率性」是竞态最硬的标志**：必然性 bug 每次必发作，时好时坏说明两件事在抢。
加上「整个页面都动不了」+「原生按钮还能点（在 WebView 外）」⇒ WebView 主线程被卡住。

### 在抢什么

一次切换同时要做两件重活：

1. **销毁**这个跨域 iframe（3 个 `setInterval`、可能在飞的 `fetch`、550KB DOM、
   `position:fixed` 的独立合成层）；
2. **挂载**会话页（大 session 的 `turnOutline` 可达 473KB / 800 回合）。

若两件事落进同一帧，机器紧一点的那台就交代在那儿了。

### 改法

`ZhishuFrame` 的卸载 cleanup 里，**先把 `iframe.src` 换成 `about:blank`**：
子页面立刻开始释放（定时器清掉、在飞请求中断、合成层丢弃），等 React 真正移除节点时，
它已经是个空壳。

⚠️ **两条边界，都来自之前的教训**：

- **不碰主面板定位**：2.0.6 我把它从 `fixed` 改成 `height:100%`，界面变成小框，
  用户明确拒绝过（「展开不全，看着难受死了」）。这次一个字都不动。
- **不手动 `remove()` 节点**：第一版我调了 `frame.remove()`，想抢在 React 前面摘掉节点 ——
  那会与 React 的卸载流程争同一个 DOM 节点，可能抛 `NotFoundError`，
  把一个「可能修好」的改动变成新的崩溃点。只断源就够了。

### 闸门

`frame-unmount-release.mjs`（新增）：
- 卸载 cleanup 里必须有 `about:blank` 断源；
- **不许**出现 `frame.remove()`；
- 主面板必须保持 `position: fixed`（防止有人照着 2.0.6 的错误理由再改一次）。

⚠️ 断言先剥注释：这段注释本身在写「不许手动 frame.remove()」，不剥就命中注释文字
（这个坑本仓库已经踩过三次）。

反向验证：把断源那行去掉 ⇒ 当场红。全量回归 96 项全绿。

## 2.0.7 — 2026-12-09

**回滚 2.0.6 的布局改动。** 那版把插件面板改成了小框，是我的错。

### 用户原话

> 「你给我改回去！这个一点都不好用。它就一个小框在那里。展开不全，看着难受死了。」

### 我错在哪

2.0.6 我把 `JetHubRoot` 的 `position:fixed; inset:0; zIndex:30` 改成了
`height:100%; width:100%`，理由是「这一层盖住宿主侧栏，导致点对话点不动」。

**那个理由已被用户证伪**：点击是能落到侧栏的，卡死另有原因，与这层定位无关。

而改动本身带来一个更直观的坏处：这一层挂在 `main` 槽位里，那个槽位有布局约束
（`data-global-panel` 时还带 `padding-top`），`height:100%` 只能撑到它给的那块
⇒ **展不满整屏，变成一个小框**。`fixed + inset:0` 才是「整页铺满」这个设计要的。

### 已做

- `JetHubRoot` 恢复为 `{ position: "fixed", inset: 0, zIndex: 30, background: "#0a0f1c" }`；
- 删掉 2.0.6 新加的闸门 `panel-not-overlay.mjs`（它的前提是错的，留着只会拦住正确的回滚）；
- 把那段落注释改成**实情**：保留 `fixed` 的理由、以及「我当初为什么改错」，
  免得以后有人照着错的原因再改一次。

### 连带说明

`fixed` 这层与宿主侧栏同为 `z-index: 30`，同层由 DOM 顺序决定 ⇒ 插件盖在侧栏之上。
**这是预期行为**：插件是整页界面，用插件时侧栏本来就不该被点到。

全量回归 94 项全绿。

## 2.0.6 — 2026-12-09

**找到「点对话一瞬间卡住、整页点不动」的根因了**：插件主面板盖住了宿主的侧栏。

### 用户的描述（决定性线索）

> 「在我点对话的一瞬间，它就卡住了。之后再怎么点画面都不会有变化，
>   只有左上角那 2 个**原生**按钮点得动。」

「原生按钮点得动」这一句是钥匙：那 2 个按钮在 **WebView 外面**，
不受页面内任何层级影响 ⇒ 说明**不是主线程冻结**，而是**页面里有一层盖住了点击**。

### 根因：`z-index` 撞车 + DOM 顺序

本插件注册在宿主 `main` 槽位里，宿主**本来就给它分配空间**
（`.pI_x6G_mainPanel{flex:1}`）。而 `JetHubRoot` 又额外套了一层：

```js
{ position: "fixed", inset: 0, zIndex: 30, background: "#0a0f1c" }
```

- 宿主**侧栏**的 `z-index` 也是 **30**（`dsh-client-ui-sidebar`）；
- 同层时由 **DOM 顺序**决定谁在上，而 `AppFrame` 的 children 顺序是
  `sidebarCol → CenterColumn(main) → …` ⇒ `main` 在侧栏**之后**渲染；
- ⇒ 插件这一层**盖在侧栏之上** ⇒ 点「对话」时点击落在插件层上，侧栏收不到
  ⇒ 面板切不过去 ⇒ 界面停在插件、整页看着「点不动」。

若把侧栏那个「对话」点到了，`activePanelId` 才会变；而它根本没收到点击。

### 修法

去掉 `position:fixed` / `zIndex` / 全屏 `inset`，只留 `height:100%; width:100%` + 背景色
—— 让这一层**老实待在 main 槽位里**，与侧栏互不重叠。

高度链仍然完整：`main` 槽位 `flex:1` → 本层 `100%` → `relative` 包装 `100%` → iframe `100%`。

### 顺带清掉最后一处 `backdrop-filter`

`.account-notice .an-card` 的 `blur(16px)`（背景 97% 不透明，模糊看不见）。
现在整个页面 `backdrop-filter` 实际用法为 **0**。

### 加固 `layout` 缺失时的兜底

`JetHubRootWithVisibility` 的 `active` 若因 `layout` 注入尚未就绪而拿不到，
会永远停在 `true`（子页面被盖住时照跑轮询）。现在加了低频探测：
`layout` 一就绪立刻读快照并订阅。⚠️ 只在异常路径上跑，正常场景一次都不触发。

### 闸门

`panel-not-overlay.mjs`（新增）：
- 主面板根**不许** `position:fixed`、**不许** `zIndex:30`；
- 整份客户端里不许再有 `zIndex:30` 的全屏容器；
- 高度链要保留（否则 iframe 塌成 0）；
- 不许改动宿主的 `selectPanel`（那是宿主契约）。

⚠️ 断言**必须先剥注释**：这段注释本身在解释「不再用 fixed / zIndex:30」，
不剥就命中注释文字（本仓库在 `channels-tdz` 上踩过同型的假红，这次又踩了一次）。

反向验证：把 `fixed + zIndex:30` 加回去 ⇒ 当场红。
全量回归 95 项全绿。

## 2.0.5 — 2026-12-09

按要求删掉**加错位置**的官网入口，只保留用户真正要的那一处。

### 用户原话

> 「把你之前错误加的，在那个总览页面，那个渠道卡片下面那个官网显示的给去掉。
>   就保留那时候我想让你加的，在添加账号页面那里，那个渠道下面的那个官网入口就行。」

### 删掉的两处（我自己多做的）

| 位置 | 删了什么 |
|---|---|
| 总览页渠道卡底部 | `#chSite` 那一行（markup + 渲染 JS） |
| 渠道详情面板 | 整段官网入口（含标题行与链接） |

### 保留的一处（用户要的）

「添加账号」抽屉最下面 —— 也就是点「+」弹出的那页，在登录前先上官网看一眼。
代码与行为一字未动。

### 闸门改成反向断言

`channel-homepage.mjs` 之前断言「渠道卡必须有官网那一行」，现在反过来：

- `#chSite` / `#chSiteA` **必须不存在**（删干净了才算照办）；
- 渠道详情面板那段不许再出现 `c.homepage`；
- 添加账号抽屉**必须仍有**（读 `homepage`、拼 `siteBlock`）；
- 运行时验抽屉：给了地址就出现链接（带 `noopener`），没给就不渲染这一段。

反向验证：把 `#chSite` 那一行塞回渠道卡 ⇒ 当场红。

⚠️ 写这条断言时踩了一次假红：抽屉里本来就有既有的「去 XX 官网注册」
（有 `signupUrl` 时才出现），拿 `/官网/` 一刀切会命中它。
⇒ 断言改为认准这次这块的特征串「登不上时先去官网看一眼」。

全量回归 94 项全绿。

## 2.0.4 — 2026-12-09

用户自己定位清楚了现象，据此做**可控的改善**（不改宿主行为）。

### 用户观察到的事实（我照抄，因为它比我猜的准）

> 「第一种情况：我在这个对话，点到插件里，再点回这个对话，它会等待五六秒，
>   等到这个会话加载完里面的字之后，才会给我跳转过来。
>   第二种情况：我点另一个对话，它很快跳转，但还没加载出内容，还在加载。
>   所以这个问题不是插件的问题。」

**这是决定性的证据**：两种情况都指向同一件事 —— 卡的是**会话正文的加载与渲染**，
不是插件页。第一种之所以「等」，是因为宿主把「加载完成」和「切换」绑在一起；
第二种先切过去再异步填内容，所以显得快。

我实测了那个会话：`turnOutline` 一个 row 就 **473KB**（800 个回合，占整个
session 记录 93%）。这种量级的 DOM 渲染在手机 WebView 上几秒钟是正常的。

### 那我能改善什么：把插件这边的成本压到最低

既然卡在会话渲染，插件不该再**加剧**它。这页原先有两个纯浪费：

**（a）27% 的页面是 base64 内嵌图标字体。**

635KB 的 HTML 里有 171KB 是 base64 文本，每次 iframe 加载都要多解析这么多，
而且那份文本常驻样式表（对那台「更好的手机却卡死」而言，内存压力是可疑方向）。

⇒ 拆成独立文件 `/ui/material-icons.woff2`，网关带
`cache-control: public, max-age=31536000, immutable` —— iframe 每次重建都会重新
请求它，没有长缓存就等于没拆。

**（b）网关不压缩，464KB 明文每次重传。**

⇒ 加 gzip：**实测 537KB → 170KB，省 68%**。只在客户端声明
`accept-encoding: gzip` 时才压，并带 `vary`（否则中间缓存会发错版本）。

### ⚠️ 关于「另一台手机卡死」

我**没有**实证原因，只能说两条可疑方向，且这次两条都降低了压力：

1. 内存 —— 635KB HTML + 171KB 常驻 base64 + 完整会话 DOM，老 WebView 更容易 OOM；
2. 合成 —— 2.0.1 我已去掉常驻顶栏/底栏的 `backdrop-filter`（那是每帧重采样）。

若还卡死，请把那台的「页面加载 #N」那行日志发我（2.0.3 加的打点），
它能区分「iframe 重建」与「会话渲染」。

### 闸门

`ui-payload.mjs`（新增）：
- 字体必须已拆出、HTML 里不许再有 base64 字体、HTML 必须显著变小；
- 网关能发字体且带 `immutable`、HTML 支持 gzip 且**真的把压缩字节写进响应**、
  带 `vary`；
- 真压一遍验压缩率 > 50%（实测 68%）。

反向验证：删掉 `content-encoding: gzip` 那一行 ⇒ 当场红。
（⚠️ 第一次只查 `gzipSync` 是否被引用时**没变红**，补了「必须 `response.end(zipped)`」
才抓住 —— 反向验证又救了一次。）

全量回归 94 项全绿。

## 2.0.3 — 2026-12-09

针对「打开插件后点会话要卡 5-6 秒、另一台更好的手机直接卡死」：
**先加打点量出真相，再用 layout 状态做真正的可见性判据**。

### ① 先说结论：这次不再猜

前面两轮我都猜错了（`IntersectionObserver` 判不了父页面、`chNormalize` 吃掉
`homepage`）。这次先量：

- 后端接口全部实测：`/v1/models` 3–4ms、`/channels` 55ms/61KB、
  `/calls` 4ms/17KB ⇒ **不是后端**；
- 本页纯计算成本实测：620KB HTML 扫描 1ms + 编译 9ms + 执行 1ms = **11ms**
  （手机 WebView 慢 3–10 倍也就 ~100ms）⇒ **解析也不是主因**。

⇒ 那 5-6 秒不在我们页面的加载上，需要真实设备数据才能定位到底在哪。

### ② 加启动打点（可测量，写进插件日志）

每次账号中枢被加载都会 POST `/ui-boot`，写进「日志 → 插件系统」一行：

```
页面加载 #3（加载 412ms · 390x844）
```

- `#N` 来自 `sessionStorage` 计数：**iframe 每次被销毁重建都会 +1**；
- 超过 3 秒记为 `warn` 并明写「切标签会明显卡」。

⇒ 重启后点开插件，再切回会话、再点回来：
- 若 `#N` → `#N+1`，说明 iframe 每次都在**重新加载**，那 5-6 秒有大半在重新解析；
- 若 `#N` 不变，说明 iframe 没重建，卡在别处（会话页挂载 / 布局 / 合成）。

⚠️ 只记数字与视口尺寸，**不记任何凭据**。

### ③ 用 layout 的「活动面板」做真正可靠的可见性判据

之前的判断都不可靠：

| 判据 | 为什么不可靠 |
|---|---|
| `document.hidden` | 切到会话时 iframe 没 unload，它仍是 `false` |
| `IntersectionObserver` | iframe 内只与本帧视口比较，父页面盖住它时仍满屏（已删） |
| `blur`/`focus` | 用户在 iframe 里点一下就触发 `blur`，语义完全不同 |

⇒ 改用 **layout 的 `panelInfo.activePanelId`**：切到会话时那个值不再是
`JET_HUB_PANEL_KEY`，这才是「我被替换掉了」的确切事实。订阅后经 prop
传给 iframe 桥接层，用 `postMessage({type:'fjy-visible'})` 通知子页面停手；
切回来时再发一次并立刻补一次数据。

⚠️ 踩到并修掉一个 TDZ 陷阱：`let layout` 原本声明在注册**之后**，而
`inject: () => ({rpcCall, layout})` 是惰性求值 —— 宿主若在声明前调用就是
`ReferenceError: Cannot access 'layout' before initialization`，整块主面板注册失败。
已把声明提前，并在注释里写明（与 `channels-tdz` 同型）。

### ④ 顺手清理

- 删掉因此变成死代码的 `JetHubMainPanel`（`dead-js-decls` 报死声明 1 条，已归零）；
- `apply` 行为指纹基线升级到 `4e8a95a6d3ee248e`，**并写明理由**：逐条比对过
  apply 日志，行为事件与顺序完全一致，指纹变化只来自行号位移
  （新增代码把 `rpcCall` 从 5334 行推到 5449 行）。

### 闸门

- `ui-boot-probe.mjs`（新增）：页面计数 / 网关路由 / 落进插件日志 / 不带凭据
  （⚠️ 断言切片不能截太宽 —— 会把 `dshCall` 定义里的 `deviceKey` 卷进来造成假红，
  实测踩过一次）；
- `ui-perf-and-homepage.mjs` 扩展：必须从 `layout.panelInfo` 订阅、
  `send()` 必须真的把 `active` 算进去、effect 依赖要含 `active`、`let layout`
  必须先于注册。
  反向验证：去掉 `active` ⇒ 当场红（第一次只查 `layout.panelInfo` 时**没变红**，
  补了「`send(active === true &&`」这条才抓住）。
- 全量回归 92 项全绿。

## 2.0.2 — 2026-12-09

修 2.0.1 的两个错：官网被中间层吃掉、我自己引入的无效开销。

### ① 官网显示不出来 —— `chNormalize` 的白名单把它吃了

用户报障：「怎么还是没有官网地址在添加账号那个卡片底下？」

后端**确实**下发了 28 个 `homepage`（实测 `/channels/skeleton` 60KB 里有），
但前端一个都看不到。根因在 `chNormalize`：

```js
// 白名单重建：只返回这里显式列出的字段
return { id, name, letter, g, on, frozen, use, tk, models, catalog, ... };
```

`homepage` **不在名单里** ⇒ 被静默丢弃。我在两处界面（渠道卡、添加账号抽屉）
写的渲染代码逻辑都对，但它们读到的永远是 `undefined`。

⇒ 加进白名单，并且只放行 `https://` 开头的地址（`javascript:` 之类绝不能进
`href` —— 这是跨域 iframe，一旦执行等于把父页面的设备 Key 交出去）。

⚠️ 这条值得记住：**从后端加任何给界面用的新字段，必须同时加进 `chNormalize`**，
否则等于没加。2.0.0 我当时就是这么漏的。

### ② 「卡更久了」——我 2.0.1 加的判断是无效开销

用户报障：「之前还是五六秒，现在变成 10 秒左右了。」

2.0.1 我用 `IntersectionObserver.observe(document.body)` 判「被父页面盖住」。
**这个判据在 iframe 里根本不成立**：iframe 内的 IntersectionObserver 只与
**本帧自己的视口**比较，父页面盖住它时，本帧内部依然满屏 ⇒ `isIntersecting`
恒为 `true` ⇒ 一次都不生效，只白搭一个观察者在 700KB 的 body 上。

已删。可见性只认父窗口的 `postMessage`（它才知道自己有没有盖住子帧）。

同时修 2.0.1 另一个语义错误：我挂了 `window` 的 `blur`/`focus` 来判可见性 ——
用户在 iframe 里点一下，父窗口立刻 `blur` ⇒ 我们告诉子页面「你被盖住了」⇒
它把所有轮询停掉，而用户正在用它；切来切去还会成串触发 postMessage。
改为只认 `visibilitychange` / `pagehide` / `pageshow`，并**值不变就不发**（去重）。

### 闸门

`ui-perf-and-homepage.mjs` 扩展：
- 源码断言 `chNormalize` 必须放行 `homepage`；
- **运行时**验：给了 homepage 要带出来、没给是空串、`javascript:` 必须被丢弃；
- 可见性判据改为验 `__pageVisible` 开关（不再依赖已删的 IntersectionObserver）。

反向验证：把 `homepage` 改成恒空 ⇒ 当场红。
全量回归 90 项全绿。

## 2.0.1 — 2026-12-09

两个报障：官网加错了位置、切回对话卡死。

### ① 官网放错了地方（我 2.0.0 的锅）

用户原话：

> 「我靠喂，那也没有啊，那个各渠道官网地址在**添加账号那个卡片**的最下面呀。你有添加吗？」

我 2.0.0 加在了**渠道卡底部**和**渠道详情面板**，而用户要的位置是点「+」弹出的
**「添加账号」抽屉** —— 他要先上官网看一眼再决定怎么登。

同一个需求我放错了地方，等于没做。现在那个抽屉最下面也有官网入口
（带一句「登不上时先去官网看一眼」）。

### ② 切回对话卡好几秒，另一台手机直接卡死

用户原话：

> 「我点开插件，然后我要回来点那个 DSH 网页版的对话的时候，它会卡好几秒，每次都是。
> 然后我在另一个手机，我点开那个插件，然后再换回对话，它直接卡死，必须得重新进网页版。」

实测后端**不是瓶颈**：`/dsh/channels` 55ms、61KB；`/stats/overview` 7ms；
`/calls` 4ms、17KB。所以问题在渲染这一侧，两处叠加：

**（a）账号中枢是 `position:fixed; inset:0` 的整页覆盖层，切走时 iframe 并不 unload。**

于是 `document.hidden` 仍是 `false` —— 子页面从自己视角**根本看不出「我被盖住了」**
⇒ 30 秒轮询照跑、数字变了照重绘、常驻合成层照占，与对话页抢主线程和 GPU。
越老的机器越明显（所以那台手机直接卡死）。

修法：

- 子页面加 `IntersectionObserver` + `__shouldWork()` 统一判据，三个定时器
  （总览 / 诊断面板 / 登录等待）全部走它；
- 父窗口在 `visibilitychange` / `pagehide` / `pageshow` / `blur` / `focus` 时
  `postMessage({type:'fjy-visible'})` 主动通知。子页面**不依赖**这条消息
  （自己还有 IntersectionObserver 兜底），消息丢了只晚一拍。

**（b）顶栏与底部 dock 用了 `backdrop-filter: blur(14px)`。**

这两个都是**常驻**元素，安卓 WebView 要为它们维持独立合成层、每帧重采样背景。
而它们的背景本来就已经 96% 不透明 —— 模糊**几乎看不见**。
⇒ 去掉整层实时模糊，把背景提到 98.5%/94%，视觉几乎无差别。

⚠️ 通知卡的 `blur(16px)` 保留：它只在出现通知时存在，不是常驻元素。

### 闸门

`ui-perf-and-homepage.mjs`（新增）：
- 添加账号抽屉读 `homepage`、外链带 `noopener`、无地址时不渲染；
- `__shouldWork` 存在且三个定时器都走它；
- 顶栏 / 底栏不许有 `backdrop-filter`；
- 父窗口要 postMessage 可见性；
- **运行时**验 `__shouldWork`：可见时 true → 被盖住时 false → 恢复后 true。

反向验证：把 blur 加回顶栏、把守卫改成 `if(false)` ⇒ 两处都当场红。
全量回归 90 项全绿。

## 2.0.0 — 2026-12-08

两件事：把 loomy 那个「每账号首字预算不生效」的缺陷**扩大到 raccoon**（同源同因），
以及用户要的**渠道官网链接**。

### ① raccoon 与 loomy 同源同因（`send()` 裸 `await fetch`，无超时）

loomy 修完后顺着排了其余六家（raccoon / xlh / toter / cline / trae / qoder）。
它们的 SSE 消费处**都接了** `aggregateFirstTokenBudgetMs()`，但 **raccoon 的
`send()` 与 loomy 一模一样：裸 `await fetch`、无任何超时**。

⇒ 同一形态：上游「接受 TCP 连接、迟迟不返回响应头」⇒ 这一枪永久挂住 ⇒
每账号预算一次都没机会执行 ⇒ 只能等聚合层外层 59 秒安全网。

照 loomy 的改法逐条移植（含那三个配套细节：首枪转「本号失败」、`failureClass`
钉成 `'rate'`、轮换里那一枪也要接住）。

另外 raccoon 也有 `{ status: 0 }` 的隐患：`LlmError` 校验 `status ∈ [100,599]`，
传 0 会**当场抛校验错**、把真实原因盖子。⇒ 加 `statusOption()` 过滤，
并让「没有 HTTP 响应」的失败走语义码 `TIMEOUT` 而不是 `HTTP_0`。

实测（300ms 代表 19 秒）：两号各 300ms、共 606ms，结束码 `RATE_LIMIT` 可指认。
xlh / toter / cline / trae / qoder 的 `send`/chat 处未发现同形态
（它们的超时在别处或走的是 `consumeOpenAiSse` 既有路径），本轮不动。

### ② 渠道官网链接（用户要求）

用户原话：「各个渠道添加那里的最底下都加上它的官网，毕竟有时候需要登上官网看一下一些东西。」

- 元数据加在 **`PROVIDER_REGISTRY`**（唯一真相源），28 个渠道各有 `homepage`；
- 后端 `/channels` 原样下发（没声明给 `undefined`，**不编地址**）；
- 界面**两处**都渲染：渠道卡最底下、渠道详情面板；
- 外链一律 `target="_blank" rel="noopener noreferrer"` —— 页面里带着设备 Key，
  不能让新页面通过 `window.opener` 反向操作；
- 没有地址 ⇒ 整行隐藏，并**清掉上一次的 href**（不残留上一个渠道的地址）。

⚠️ 每条官网都写了证据出处（来自该渠道自己的 product 文件），不凭印象填 ——
填一个打不开的域名比没有链接更糟。

### ③ 顺手修掉一个静默缺陷：`renderChannelCard` 从未挂到 window

`renderChannelCard` 是**函数声明**，只活在那个 `<script>` 块的顶层作用域里，
而全文件有 **8 处** `if(window.renderChannelCard) …`（切渠道、改渠道开关、刷新在线状态、
加号删号后回填……）—— 那个判断**恒为假** ⇒ 渠道卡在那些路径上**永远不更新**：
改了渠道开关卡片不跟着变、切渠道后卡片还停在上一个渠道的数据。

零报错、页面看起来也不坏 —— 只是「数字不跟着动」，本仓库最怕的静默形态。

### 闸门

- `loomy-send-budget.mjs` 扩展：raccoon 也压一遍（两号各一份预算）。
- `channel-homepage.mjs`（新增）：注册表 URL 合法且不是 API 端点 / 后端透出 /
  两处渲染 / 无则隐藏且不残留 / `renderChannelCard` 必须显式挂 window。
  反向验证：删掉 `window.renderChannelCard = ...` 那行 ⇒ 当场红
  （⚠️ 该断言必须读**源码**：vm 里顶层函数声明自成全局，运行时断言抓不到，实测确认过）。
- 全量回归 88 项全绿。

## 1.9.9 — 2026-12-08

用户报障：「两个账号各 19 秒，合起来 38 秒就该跳过，为什么等满 59 秒？」+ 清空记录要加确认。

### ① loomy 的 `send()` 没有超时（用户算得对）

用户原话：

> 「我的那个账号就两个，两个 19 秒合起来就 38 秒，它为什么会等到 59 秒的？…
>   它不应该 38 秒后就直接跳过，而不是等 59 秒吗？因为它都没账号了呀。」

**用户算得完全正确。** 实测时间线 `waited 59006 ms` —— 正好卡在聚合层渠道级上限被切断。

根因：`loomy` 的 `send()` 是**裸 `await fetch`，没有任何超时**。而
`firstTokenTimeoutMs`（账号级 19 秒）只在**拿到 HTTP 响应之后**的 `consumeOpenAiSse`
里生效。上游完全可以「接受 TCP 连接、迟迟不返回响应头」⇒ 这一枪永久挂住，
连 SSE 都进不去 ⇒ **每账号预算一次都没机会执行** ⇒ 只能等外层 59 秒安全网。

修法：`send()` 每次尝试发出时就用同一份预算设硬超时
（`Promise.race([fetch, accountTimeout])` + `AbortSignal.any([父信号, 本账号计时器])`）。

⚠️ 三处配套细节，少一处都会回到原形态：

- **首枪超时要转成「本号失败」**，不能冒穿 —— 否则轮换循环进不去，第二个号一次都不试；
- **`failureClass` 必须钉成 `'rate'`**：`classifyLoomyFailure(文案, 0)` 判不出类别
  （不含 14018 / 额度…，status 也不是 401/402/429）⇒ 返回 `'other'` ⇒ 跳过整个换号循环；
- **轮换循环里那一枪也要接住**，否则第二号超时同样冒穿，后面的号又不试了。

修完实测：两号各 300ms（测试用 300ms 代表 19 秒）共 **608ms**，而不是等满外层。

### ② 顺带修掉两个「说不真话」的错误码

压测这段代码时撞出来的，都是**原代码就存在**的隐患：

- **`HTTP_0`**：首字超时时 `status = 0`（根本没收到 HTTP 响应），最后那枪却用
  `httpErrorCode(0)` ⇒ 造出一个**不存在**的状态码。用户和聚合层都读不出「其实是慢」。
  ⇒ 「没有 HTTP 响应」的失败改走语义码 `TIMEOUT`。
- **`LlmError status must be an integer from 100 through 599`**：`LlmError` 构造器对
  `status` 有严格校验，而这里把 `status: 0` 原样传进去 ⇒ **构造器当场抛校验错**，
  把真实原因（「所有账号均不可用：账号首字超时」）盖子成一句看起来像插件坏了的报错。
  ⇒ 新增 `statusOption()`：只在 status 是合法 HTTP 码时才带上它，三处调用点共用。

### ③ 清空记录加确认弹窗

用户原话：「还要给那个诊断那个清空记录那个加一个防护啊，要加一个确认清空的那个弹窗。」

这个按钮清的是**服务端环形缓冲**、不可撤销，原本一点就执行 —— 误触一次就丢掉
刚排障的那批时间线。改为走既有的 `window.askConfirm`，并写明当前有几轮、不可撤销、
且**不影响冷却状态**（冷却代表真实失败事实，会保留）。

### 闸门

- `loomy-send-budget.mjs`（新增）：压真实的 `LoomyAdapter.send` 层，模拟
  「接受连接但不返回响应头」，断言两个账号各用一份预算（总耗时 ≈ 2× 而不是等满外层）、
  结束码能指认「慢」（不是 `HTTP_0`）。
- `diag-trace-fold.mjs` 扩展：清空必须先弹确认，**确认之前绝不能已经发出清空请求**。
  反向验证：去掉 `askConfirm` 直接调接口 ⇒ 当场红。
- 全量回归 86 项全绿。

## 1.9.8 — 2026-12-08

用户报障：「重启下 APP，调用记录就没了」+「诊断里相同记录也要折叠成抽屉」。

### ① 调用记录改成**同步落盘**（重启不再丢最后几笔）

用户原话：「它那个调用记录，还有那个诊断那个记录，它为什么还是没有保存？
我重启下 APP，它就没了。」

上一版 `CallLog.push` 走 **3 秒去抖**（`store.schedule`）。App 重启会把引擎一起带走
⇒ **落在那个窗口里的最后几笔直接丢**。而这里最该保住的恰恰就是「刚刚那几笔」——
用户就是发完消息马上去看记录。

⇒ 改成 `store.write`（同步）。代价核算：一次调用一行、几十条也才几 KB，
`writeFileSync` 是毫秒级；而调用本身动辄几百毫秒到几十秒。
**为省这点写盘而丢用户记录，不值。** 写失败由 `RingFileStore` 兜住（只 warn），不反噬调用路径。

另外补了**卸载兜底**（`dispose()`）：`ui-settings` 的调用记录与聚合的时间线都在
`ctx.effect` 的清理函数里无条件写一次盘，先落盘再摘 sink。

### ② 诊断「派发时间线」也支持折叠

用户原话：「我之前不是让你搞那个在诊断那里，如果有相同的，也是要把它折叠成抽屉，
就是像那个调用记录那里一样。」

判据刻意收得很窄，只折**完全同形**的轮次：

- 结局都是 `completed`；
- 都只尝试了 **1 个**候选且成功（试过第二个说明失败过）；
- 同一个候选（`provider + model`）。

⇒ 只要有一轮失败或换了渠道，折叠就断开、单独列出（失败原因仍可见）。
最多折 20 轮，避免一张卡吞掉整个面板。

### 闸门

- `diag-trace-fold.mjs`（新增）：连续成功折叠 / 失败断开 / 换渠道不折 / 上限 20 /
  空态与单轮边界。
- `call-log-pane.mjs` 加固：**`push` 完立刻读盘**，断言文件已存在且含那条
  （反向验证：改回 `schedule` 去抖 ⇒ 当场红）。
- 全量回归 84 项全绿。

## 1.9.7 — 2026-12-08

修掉 1.9.6 没修干净的那一半：**测试数据清掉了又自己长回来**。

### 现象

1.9.6 之后我清掉诊断里的 `combo:x` 假轮次，观察 90 秒：

```
清理 81 轮 → 90 秒后 91 轮，其中 9 轮是 combo:x
```

用户视角就是「清完又冒出来」。

### 根因（两层，只修第一层不够）

1.9.6 修的是**构造器默认不落盘**（防止继续**新增**脏数据），但：

- 磁盘上**已经存在**旧代码时代写进去的 9 条假轮次；
- 新进程启动时 `hydrate()` 把它们**读回内存**；
- 之后每一轮 `end()` 都执行 `store.write(SCHEMA, this.rounds)` ——
  把**整份内存快照**写盘 ⇒ 我刚删掉的又被内存副本盖回去。

实测判据：那 9 条恒在数组**最底部**（最旧）、`startedAt` 恒为 `1_700_000_000_000`
（各闸门共用的 `NOW` 常量），数量恒为 9、从不增长 —— 是残留被反复刷回，
不是新写入。

### 修法

`hydrate()` 读盘时丢掉**确定是造出来**的轮次（`isSyntheticRound`）。

### ⚠️ 判据只认哨兵时刻，不认链路名（改了两轮）

第一版还加了「`model === 'combo:x'`」。闸门 `route-diagnostics` 当场变红：
它自己也拿 `combo:x` 做端到端用例，写下去的轮次被这条判据**静默吞掉**
（`重建适配器后…actual: 0`）。

这正是本仓库那条红线：**一个判据横跨了两件事**（「测试数据」与「一个合法模型名」）。
`combo:x` 只是字符串，用户哪天在 `combos.json` 建一条叫 `x` 的链路，历史就会被无声删掉。

⇒ 只认 `startedAt === SYNTHETIC_ROUND_AT_MS`（`1_700_000_000_000` = 2023-11-15 06:13:20 +08:00）。
那是**时间轴上的一个点**，真实运行永远不可能落在那里（那时本插件还不存在）。
判据单一、不可能误伤合法模型名。

### ⚠️ 连带修正：闸门自己踩了哨兵时刻

`route-diagnostics` 第 6 节原本 `now: () => NOW`，而 `NOW` 正是那个哨兵常量 ⇒
它写下去的轮在重建时被正当滤掉，断言恒红。改用 `NOW + 1`，该节才在测它想测的东西。

### 验证

| 项 | 结果 |
|---|---|
| 全量回归 | 82 项全绿 |
| 引擎内存 / 磁盘 | 均 13 轮、合成轮 0（重启 22:17 后） |
| 观察 100 秒 | 15 轮、合成轮 0（不再自己长回来） |
| 反向验证 | 去掉 `!isSyntheticRound(row)` 过滤 ⇒ 闸门当场红 |
| 边界 | 只认哨兵时刻、链路名不参与、不传 path 纯内存、脱敏仍生效 |

## 1.9.6 — 2026-12-08（自查轮）

用户要求「跑一轮，查有没有问题，尤其是刚改的和角落那些」。查出并修掉一处**我 1.9.4 引入的**问题。

### ① 跑一遍回归，就把测试数据写进了用户的诊断面板（我引入的）

用户原话：「你去跑一轮，然后查一下这个插件现在有没有什么问题」。

自查第一眼看到的就是：

```
诊断面板 12 轮派发，其中 9 轮是 combo:x（测试用的假链路）      ← 闸门造出来的
还夹着一条 「Cannot read properties of undefined (reading 'replayState')」
```

那条报错是「删掉 source 做反向验证」时留下的假数据，被当成**真实故障**显示给了用户。

根因两处叠加：

1. `AggregateAdapter` 的构造函数写着 `path: options.traceFile ?? defaultTraceFile(ctx)` ——
   **谁不传就用真实 home**，而 18 个闸门都直接 `new AggregateAdapter(...)`；
2. `regress.sh` 里所有闸门共享同一个 `DSH_HOME`。

⇒ 把「测试污染用户数据」做成了默认行为。比不落盘还糟。

修法（两处都改，任一处单独都不够）：

- **构造器默认纯内存**：`path` 只认显式传入的 `options.traceFile`，
  `registerAggregateLlm`（生产装配）才注入 `defaultTraceFile(ctx)`；
- **`regress.sh` 给每个闸门一次性状态目录**：`DSH_JET_HUB_STATE_DIR=$RUN_STATE_DIR`。

⚠️ 过程中踩了两个坑，都记在脚本注释里：
- 一开始 `export DSH_JET_HUB_STATE_DIR`，把 `fixer-kimi` / `lead-account-pool` /
  `channels-tdz` 这几家（在 `cd "$JY"` 下跑、自己建临时目录）也改了落点 ⇒ `ENOENT`；
  ⇒ 只在调用点显式带上，**不 export**。
- 一度把整个 `DSH_HOME` 换成空目录 ⇒ 20 个闸门全崩（宿主要在里面找 profile）⇒
  只隔离 `DSH_JET_HUB_STATE_DIR`，`DSH_HOME` 保持原样。

验证：清理前后各跑一遍完整回归 —— **清理前 47 轮里 9 轮脏数据，跑完全量回归后 0 轮**。

### ② 闸门加固：运行时逐个验，不只 grep 源码

`catalog-broadcast-dedup.mjs` 新增两节：

- **真实适配器运行时验**：12 家逐个 `new` 出来，确认闸门真的拿到了 `signatureOf`
  （源码里有、运行时没接上是两种事）；
- 负向验证：把 `loomy` 的接线删掉，闸门当场红。

⚠️ 写这节时我自己造错了一次：给 12 家传了占位 `product`，缺 `fallbackModels`，
`loomy`/`raccoon`/`zcode` 的构造函数当场抛 `Cannot read properties of undefined (reading 'map')`。
**那是测试造错，不是插件缺陷** —— 改成不传 `product`（用各家默认定义）后 12 家全绿。已在注释里写明。

### ③ 自查同时确认没问题的几项

| 检查 | 结果 |
|---|---|
| 全量回归 | 54 项全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`） |
| 调用记录重复记账 | 500 条里 0 组重复 |
| 链路调用的 route 名字 | 284 条全部有名字，无一条缺 |
| `aggregate` 双层记账 | 未复发：最后一条 01:23:45，之后 0 条 |
| 三份落盘 JSON | 均可解析，无 `.tmp` 残留 |
| `/dsh/calls` `/dsh/logs` | 实测 200，结构正确 |
| 调用记录 UI 边界 | 空数组 / 全失败 / 缺字段 / ts 非法 / 30 条连续 / error 是对象 / tk 是字符串 —— 9 例全不抛错 |
| 后端脏数据 | 坏 JSON / null 条目 / 超长 error / 非法 limit / 时间线坏轮次 / 不传 path 纯内存 —— 6 例全通过 |
| B 的接线 | 12 家运行时全正确（改窗口检出、噪声不影响、空目录给 undefined） |

⚠️ 一处**已知历史残留**（不影响现在的计数）：`token-ledger.json` 里有
`direct|aggregate||combo:…` 桶（196 次），是 1.9.2 修复**之前**写下的；
最后一条明细时间戳 01:23:45，修复后没有再增长。留着不影响任何统计口径
（聚合那路已完全不记账），要清也可以单独清，但那是改用户历史账本，留给用户决定。

## 1.9.5 — 2026-12-08

两件事：**修掉「续写草稿缺 `source` 导致 TypeError + 看起来像上游失败」**，
以及用户点名要的**方案 B**（目录内容没变就不广播）。

### ① 续写草稿缺 `source`（真实故障，用户报障原文）

```
本轮运行失败 aggregate: xlh（DeepSeek-V4.1-Flash 小力孩AI）上游失败：
Cannot read properties of undefined (reading 'replayState') code=UNKNOWN
```

用户的第一反应是「上游失败为什么不切下一个渠道」——**这个判断是对的，方向也是对的**：
它根本不是 xlh 的锅。

根因在**宿主** `dsh-llm` 的 `forAdapter`：

```js
const source = message.source;
if (source.replayState === void 0) return message;   // ← 没有判空
```

**任何没有 `source` 的 assistant 消息**一进 `ctx.llm.stream(...)` 就抛 `TypeError`。
而聚合层「已吐过正文后失败则把草稿交给下一候选续写」时，自己造的那条 assistant
草稿**从来没带 `source`** ⇒ 第二个候选还没发出请求就炸了，错误又被包装成
「本候选失败」⇒ 用户看到一句挂着 xlh 名字的「上游失败」，而真正的起因在我们自己。

修法：草稿补 `source: { kind: 'model', provider: 'aggregate-draft', model: 'carry-over' }`。

- `kind:'model'` + 空 `replayState` 是**如实**回答：「这条来自某个模型，但没有可重放状态」；
- 占位 provider/model **不用**本轮真实候选：那会让宿主以为「这条历史是本渠道产出的」。

⚠️ 症状的误导性值得单独记一笔：TypeError 发生在**建流**那一刻，被归成终止 error 帧，
于是错误码是 `UNKNOWN`、文案里带渠道名 —— 三处线索都指向上游，实际指向我们自己。

### ② 方案 B：目录内容没变就不广播

用户原话：「切模型有时候卡十几秒，重启就秒切……重启只是把循环打断了，它会再慢回去。
改 B：只有内容真变了才喊。」

根因链条：后台目录刷新器每 20 分钟**逐家串行**刷一遍，每家刷完都广播
`llm/adapters-updated` ⇒ 客户端整份重抄模型目录 ⇒ 一次刷新最多打出十几次全量重抄，
切模型就卡在那波里；而这些刷新**绝大多数拿到的是同一份目录**。

聚合那路（`sameCatalogAs`）早就只在该播时播，其余 14 家没有。

实现分两处，**改一处覆盖全部**：

- `RemoteCatalogGate` 新增可选 `signatureOf`：内容没变就不通知。
- `CatalogBackedAdapter` 新增 `catalogSignatureOf()`：签名取**用户看得见的那份视图**，
  14 家子类各加一行 `signatureOf: () => this.catalogSignatureOf()`。

三条必须守住的语义：

1. **首次落地无条件广播**（`lastSignature === undefined` 时照播）。冷启动时客户端可能
   已把**兜底表**缓存成 ready，第一次真目录落地漏播就永久分叉（IKJVTF 形态）。
2. **签名要覆盖用户看得见的变化**：`id` / 展示名 / 裸名 / 模态 / 窗口 / 输出上限 / 档位，
   **含顺序**。只比 `id` 会漏掉改名、改窗口、上游收回图片能力。
3. **不注入 `signatureOf` 时行为逐字不变**（恒广播），未接线的那几家不会静默少播。

`reset()` 连签名一起清：用户点刷新必须看到一次广播，否则「点刷新没反应」。

### ③ 实测抓到的第二个缺陷（写在闸门里防回归）

第一版签名**只信视图**。真机一测就露馅：

```
改窗口是否影响签名： 否（错误）
```

因为 `trae.toCatalogEntry` 的 `contextWindow` 不是从入参 model 取，而是回查
`this.remoteMeta`（`loomy` / `raccoon` / `zcode` 回查 `fallbackIndex`、`buddy` 要第二个
「全量目录」参数）。签名时刻那份索引可能还没建好 ⇒ 视图给出 `undefined` ⇒ 改窗口被判成
「没变」⇒ 界面停在旧值上。

修法：每个字段**视图 ∪ 原始条目**两处取。这类缺陷只有拿真实适配器跑才看得见，
替身永远是绿的 —— 所以闸门最后一节直接构造真实 `TraeAdapter` 验。

### 闸门

- `tools/verify/catalog-broadcast-dedup.mjs`：内容没变不播 / 变了必播 / 首次必播 /
  未接线恒播 / 签名抛错退回恒播 / `reset` 清签名 / 14 家全接 /
  **真实适配器实测**（含上面那条窗口回归）。
  反向验证：把去重改回恒播、把展示名从签名里删掉、把签名退回「只信视图」，三处都当场变红。
  其中「删掉展示名」第一次**没变红**（`bareName` 把名字兜住了），补了一条
  「只改倍率后缀、`bareName` 不变」的用例才抓到。
- `continuation-failover.mjs` 加固：在 `stream()` 里**模拟宿主那两行**逐条读
  `message.source.replayState`，并断言草稿必须带 `source`。
  反向验证：去掉草稿的 `source`，闸门抛出与线上逐字相同的
  `TypeError: Cannot read properties of undefined (reading 'replayState')`。

## 1.9.4 — 2026-12-08

**派发时间线落盘**（用户报障：「诊断里的记录莫名其妙就没了，也没重启」）。

### ① 为什么会莫名消失（不是缓存被清，也不是上限没生效）
时间线此前是**纯内存环形缓冲**，而插件的 fiber 会被宿主**重新 apply** ——
改配置、热加载、重启进程都会重建它。每次重建就拿到一个新的**空环**：

- 100 轮上限一直是对的（`TRACE_MAX_ROUNDS` 没动）；
- 也不是缓存被清 —— 它压根**没落过盘**，重建即归零。

所以症状是「点开插件时还在，下一次点开就没了，也没重启」。

### ② 改成落盘 + 满了自动顶
- 新文件 `$DSH_HOME/jet-hub/dispatch-trace.json`（与 `op-log.json` / `call-log.json` 同目录）；
- **100 轮上限不变**，满了自动顶掉最旧的；**文件里存的也是同一份截断结果**
  （不会内存裁了、文件里还留着旧轮）；
- 启动时**读回**上一次的记录 ⇒ 宿主重建 fiber 后，面板上的历史轮次照旧；
- **一轮结束（`end()）就同步落盘**，不等下一轮、也不靠去抖定时器 —— 去抖会把
  「最后那一轮」留在定时器里，进程重启或重建落在那 3 秒窗口内，这一轮照样会丢，
  正是用户报障的形态；「清空记录」按钮也**立即落盘**（否则重启后又冒出来，等于没清）。

### ③ 共用一套落盘原语
操作日志、调用记录、派发时间线三张环形表，写盘逻辑逐字相同（tmp + rename 防并发抢文件、
3 秒去抖、写失败只影响「重启后还能看」）。抽成新模块 **`lib/ring-persist.js`**，
三处共用，不再各写一份（各写一份必然漂移）。

### ④ 一个必须记下的坑
`dispatchTracer` 从类字段改到**构造体里**赋值：类字段的初始化器**看不到构造函数的形参**，
写成字段会当场 `ReferenceError: options is not defined`（实测）。

### 闸门
`tools/verify/dispatch-trace-persist.mjs`：写盘、重建后读回、100 轮自动顶、
清空即落盘、形状完整、装配层接上、以及**真实装配路径**（建适配器 → 落盘 → 重建）。
反向验证：把读回那段改成空数组，闸门当场变红。
`route-diagnostics.mjs` 同步加固：状态目录指到临时目录，并补验「重建后记录还在」。

## 1.9.3 — 2026-12-08

**日志里新开一页「调用记录」**（用户要求：单开一页、500 条、不与原日志混在一起）。

### ① 两个容器，互不清空
用户原话：「一个是插件的，一个是调用的……不要和原先有的那个日志的记录混在一起」。

| 页 | 文件 | 记什么 | 保留 |
|---|---|---|---|
| 日志 → 插件系统 | `op-log.json` | 人做的动作：加号 / 删号 / 领取 / 重测 / 改设置 | 500 条 / 30 天 |
| 日志 → 调用记录 | `call-log.json`（新增） | 模型调用流水：成功 / 失败 / 耗时 / 原因 | 500 条 |

两个抽屉页、两个后端接口（`/logs`、`/calls`）、两个内存状态（`LOG` / `CALL`），
各自分页、各自加载更多。原先那一页改叫「插件系统」。

### ② 每次真实渠道调用一行
记录点放在 `recordThroughStream` 的 `finally` —— 那是全部 provider 的**唯一单点**
（`registerAdapterIdempotent` → `wrapAdapterWithTokenLedger` → 这里），同时握有
发起时刻、首字时刻、usage 快照、失败原因、账号归属。

成功的调用也记（用户要的是完整流水，不是只有报错）。

⚠️ 聚合层那层包装**不进**本函数（`skipAccounting`）⇒ 一笔请求只记一行，
不会再出现「同一笔记两遍」那种事（用量账本踩过的坑）。

### ③ 每条都标「链路」还是「单独」，并说清属于哪条链路
`via` 由 `isInsideAggregateDispatch()` 判定；链路 id 走异步上下文新增的
`aggregateRouteKey()` 下发（与首字预算 / 排队等待同一条通道），
前端用链路名而不是 `combo:xxx` 显示。

### ④ 连成一片的成功调用叠起来，失败单独站
与用量明细同一套交互：`<details>` 折叠卡「N 次连续成功」，点开才看逐条。
中间只要有一笔失败就断开折叠，失败行单独列出、左侧红边、**下面显示原因**
（错误码翻成人话：`TIMEOUT` → 超时）。

### 闸门
`tools/verify/call-log-pane.mjs`：两个容器分开、500 条上限、成功失败都落一行、
链路 id 通道、界面两页 + 折叠 + 失败原因。做过反向验证（把失败行放进折叠卡、
把 `ok` 写死为 `true`、把原因那行去掉，三处都当场变红）。

## 1.9.2 — 2026-12-08

`1.9.1` 把用量明细弄成了空白（我引入的），本版修复并加了一条**能真正抓到**它的闸门；
另外修掉一个更严重的：**每次链路调用被记两遍，用量翻倍**。

### ① 用量明细空白（我 1.9.1 引入，用户报「你怎么把我用量改没了」）
`modelNameOf` 直接引用了 `ROUTES`，而 `ROUTES` 声明在**另一个 `<script>` 的 IIFE 里**
⇒ 一执行就 `ReferenceError: ROUTES is not defined`，且它在 `__feedRecords` 的
`forEach` 里 ⇒ **整页明细渲染中断**。

修法：链路块导出 `window.__routeNameOf`，明细块**可选地**调它，拿不到就退回 id。

### ② 同一笔请求记了两遍（用量翻倍，真缺陷）
排查「aggregate 是什么模型」时发现的：

```
modelscope|deepseek-ai/DeepSeek-V4.1-Flash-1017   609475
aggregate |combo:deepseek-4-1-flash               609475   ← 同一笔，重复
```

今天 410 条记录里有 **84 组**这样的重复。机制：聚合层转给真实渠道时**两个适配器都被**
记账包装过 —— 内层记真账，外层再把同一笔 usage 记一次。

修法：**聚合 provider 不写账本**。真实用量由内层渠道记（那是真扣费的地方），
一分不多一分不少。

### ③ 明细里分清「链路」与「单独」
用户要求：「哪个是在链路中使用的，哪个是在单独使用的」。
账本记录新增 `via` 字段（`route` / `direct`），由记账包装按
`isInsideAggregateDispatch()` 判定；明细行显示对应标签。

⚠️ `via` **不进桶键**（`channel|provider|account|model` 四段是既定格式，
加第五段会让旧数据读不回来），只用于明细展示与筛选，聚合口径不受影响。

### ④ 连续成功的链路调用折叠成一张卡
用户要求：「连续几次都成功就收缩到叠加态的小卡片，点一下才展开；有一次错误就单独列出来、
断开折叠」。

折叠判据三条都要满足：`via === 'route'`、**连续**、**都成功**（`error` 为空）。
失败那一笔单独列出、左侧红线标记，并**断开**折叠段。

⚠️ 实现时发现自己一个漏洞：明细行原先**没映射 `error` 字段** ⇒ 折叠判断里
`!x.error` 恒为真 ⇒ 失败的也被折进「连续成功」卡里。已修（这个字段是那条需求的承重字段）。

### ⑤ 同一天到期的成员，排序固定
用户要求：「临期的都是今天的、都一样的话，排序是固定的，不要一直换来换去」。

`rankCandidates` 按 `expiry` **毫秒级**升序 ⇒ 同一天到期但差几秒的成员每次重排都可能
互换首位。修法：**按天归并**后再排 —— 跨天仍按到期时刻升序，同一天内沿用上一轮的
相对次序。成员额度用完（`UNUSABLE`）时它被剔掉，同组下一个自然递补，正是
「用完快过期的就跳下一个」。

与 `rankCacheMs`（10 分钟重排）/ `lockRounds`（调几次换）不冲突：
那两者控制**多久重算 / 锁几轮**，本段保证**重算结果本身稳定**。

### 校验
新增 `tools/verify/usage-detail-renders.mjs`（已进 regress）：**在 vm 里真跑**
`__feedRecords` + `openDetail('usage')`，断言真能渲染出记录、名称是人话、
折叠卡出现、失败行单独列出。

⚠️ 这条闸门第一版是**假绿**：我用 `sandbox.DT='usage'` 切页，而 `DT` 是 IIFE 的
闭包变量、外部赋值无效 ⇒ 渲染的是默认的「积分」页 ⇒ 断言 `rendered.length>0`
被「还没有明细数据」占位串满足了。现在改成调 `openDetail('usage')` 并断言
**不得**出现空态占位。反向验证：把 `ROUTES` 直引用改回去，闸门立刻报
`ROUTES is not defined`。

全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.9.1 — 2026-12-08

用户给了具体位置：「它就在详情的用量那里，往下翻能找到。**aggregate 本机 1 次 · combo:deepseek-4-1-flash**」
—— 这次定位到了，是**两个内部 id 漏到了用户面前**。

### 缺陷：用量明细直接显示内部 id
`zhishu.html` 的明细行映射里写的是：

```js
var nm = r.channel || '未知渠道';   // ← r.channel 是内部 provider id
model: r.model || '—'              // ← r.model 是链路 id
```

- **`aggregate`** 是聚合渠道的**内部 id**，而它**不在 `/channels` 返回的渠道表里**
  （聚合是派生的虚拟渠道，不占一张渠道卡）⇒ 查不到就原样显示裸 id；
- **`combo:deepseek-4-1-flash`** 是**链路 id**，不是给用户看的名字
  （用户起的名字是「Deepseek 4.1 Flash lian」）。

所以那一行看起来像「一个不认识的渠道 + 一个不认识的模型」，用户自然会问
「这是啥模型？我咋不知道我有这个渠道的模型？」——**因为这个渠道/模型名根本不存在于用户的配置里**。

### 修法
- 新增 `channelNameOf()`：先查渠道表，再查内置映射（`aggregate → 聚合`），
  都不认才退回原值（**不编造**）；
- 新增 `modelNameOf()`：用 `GET /routes` 的展示名把链路 id 换成人话，
  找不到才退回 id 本身；
- 明细行的 `ch` / `model` 两个字段都改走这两个解析器。

### 校验
`combo-name-and-lan-split.mjs` 新增一节：明细必须走 `channelNameOf` / `modelNameOf`，
且**不得**再出现 `var nm = r.channel || …` 这种把内部 id 当显示名的写法；
解析器必须有兜底（空名字会让明细行没有标题）。

全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.9.0 — 2026-12-08

三个报障：链路名会变成一串 id、局域网用量两处不一致、一个不认识的模型名。

### ① 链路名有时候变成「Combo:deepseek 4 1 Flash」
用户原话：「为什么有时候它的链路名字会变成这个？Combo:deepseek 4 1 Flash。」

`coldModelInfo`（目录**还没落地**时的降级路径）里写的是 `name: model` ——
直接把**模型 id 原文**当展示名。而目录落地后同一个模型显示「Deepseek 4.1 Flash lian」
⇒ 同一个模型**两个名字来回跳**，用户看到的就是「有时候变成那样」。

修法：新增 `comboNameFromId()`，按 id 排版出人话（去 `combo:` 前缀、连字符换空格、
每段首字母大写）。它与 `combo-store` 在用户没起名时的缺省 name 规则**逐字同源**，
所以冷帧与热帧不会再跳。

⚠️ 这不是「猜名字」：只是把 id 排版，不声称任何渠道/能力信息。

### ② 总览说局域网有用量，点进今天却说没有
用户原话：「总览页面看用量，为什么显示有局域网用量，我明明局域网设备都没调用任何东西，
但是我要点柱状图到今日的，它就显示没有局域网。」

**两个口径打架**：
- 总览主卡走 `overview.usage`，那里**有**真实拆分；
- 柱状图点某一天走 `series`，而 `series` 每天**只返回 `usage` / `req`，不返回拆分**
  ⇒ 前端只能按「全部=本机、局域网=0」画。

⇒ 同一天在两处给出不同答案。

修法：`series` 每天补 `localTokens` / `lanTokens` / `localReqs` / `lanReqs`，
判据与 `overview` **逐字同源**（桶键首段是 `gateway` ⇒ 局域网）。
并且保证 `localTokens + lanTokens === usage`，两个数字不会自己打架。

### ③ 「aggregateK」是啥模型 —— 查不到，也不该存在
用户原话：「我在用量详情看到这个模型的用量，这是啥模型？我咋不知道我有这个渠道的模型？」

我把插件代码、账本（`token-ledger.json`）、整套 profile、会话记录全搜了一遍：
**没有 `aggregateK` 这个串**。真实账本里的模型名共 45 个，都是正常的
（`deepseek-v4.1-flash` / `GLM-5.3-Flash` / `Hy4-Flash` …）。

**最可能的情况**：界面上显示的是 `aggregate`（聚合渠道）+ 被截断的字母，
或者是长名字在窄屏上被截断后拼出来的错觉。

这一版没有改它（因为找不到可改的东西），但加了一条闸门：
**我们的代码里出现 `aggregateK` 就让回归变红** —— 避免以后真被写成一个伪模型名。

如果你还能看到它，麻烦截个图或告我它出现在哪个页面，我按那个位置查。

### 校验
新增 `tools/verify/combo-name-and-lan-split.mjs`（已进 regress）：
- 冷帧展示名必须走 `comboNameFromId`，不得再是裸 id；
- `series` 必须给出拆分，且「本机 + 局域网 = 总量」；
- 全是本机时局域网必须为 0（不许再按 60% 拍脑袋分）；
- 前端必须真的读这几个字段；
- 代码里不得出现 `aggregateK`。

⚠️ 该闸门查前端时**先抹掉注释** —— 那行 `usage*0.6` 的旧代码就写在解释
「为什么不能再这么做」的注释里，直接搜会误报。

全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.8.9 — 2026-12-07

用户追问：「小力孩也是吗？为啥不用浏览器缓存呀？……你要把我号搞没呀？」
——**是，小力孩也一样**。1.8.8 只修了肖恩，这一版补全，并把真正的根源（周期本身）压下去。

### ① 小力孩（xlh）读额度也在每次登录
`xlh-credits.js` 里本来就有一份 `xlhTokenCache`（10 分钟 TTL），但那是给 `slots()`
（选号拿推理凭据）用的 —— **读额度那条路漏接了**，直接 POST 一次
`${XLH.baseUrl}${XLH.loginPath}`，完全绕过缓存。

修法：读额度改为先取 `xlhLoginToken()`（带缓存），没有才登录一次；token 过期
（401/403）清缓存重登一次再读。

### ② 真正的根源：刷新周期本身太密
即使两条路都接了缓存，**周期 60 秒 × 15 个账号**仍然意味着每小时 900 次上游请求。
缓存只是让「密码登录」变成「读接口」，频率本身还是密。

- `BALANCE_REFRESH_PERIOD_MS = 10 分钟`（新常量，真正生效的那个）；
- 共享缓存 TTL 跟着从 2 分钟拉到 **20 分钟**（保持「周期 = TTL 的一半」那条理由）；
- 装配层改用新常量，不再引用 60 秒那条。

余额是**展示信息**，不是每请求都要的判定依据：选号与派发读的是账号池里的
`modelRateLimits`（真实失败才写），不是这个缓存。晚十分钟更新对决策没有影响，
而「少打上游」直接关系账号安全。

⚠️ `REFRESH_PERIOD_FALLBACK_MS`（60 秒）**保留**：它是 `createBalanceRefresher` 的
缺省值，测试还在引用。只是装配层不再用它。

### 关于「浏览器缓存」
用户说的「浏览器缓存直接读取」方向是对的 —— 我们改的正是这件事：
**保存登录态、下次直接用，而不是重新登录**。
但要注意肖恩/小力孩的凭据里**不存 cookie**（`toter-credits.js` 模块头写明了：
会话级、易过期），所以「缓存」必须落在插件自己的进程内存里（就是这次加的），
而不是文件里 —— 落盘的 cookie 过期后反而会让下一轮全部失败。

### 验证
`cooldown-and-upstream.mjs` 新增三节：
- 小力孩读额度必须走 `xlhLoginToken`、不得自己 POST loginPath、401 要清缓存重登；
- 刷新周期必须 ≥ 5 分钟，装配层必须用新常量、不得退回 60 秒；
- TTL 必须跟着拉长（保持 2:1）。

全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.8.8 — 2026-12-07

一条实测时间线牵出的四个真问题。前两个是我上一版引入/漏掉的，先说清楚。

### ① 不用的时候一直在打上游 —— 是我加的预热吗？不是，是**余额刷新器**
用户原话：「怎么在我不用的时候一直在打上游？我明明没调用」。

**不是预热**（预热只在发完消息后跑一次）。真正的原因：

`balance-cache.js` 的后台刷新器**每 60 秒对每个账号刷一次余额**，而肖恩（toter）
的余额读取要**先登录再读**——`sessionFor` 每次都打 `POST /api/auth/login`。
本机 5 个肖恩账号 ⇒ **每分钟 5 次登录、一天 7200 次**。

上游的回应就在日志里：

```
肖恩AI：登录失败（登录尝试次数过多，请 1 分钟后重试）
```

**这就是你说的「账号被检测出插件异常」** —— 是我们自己的刷新节奏打出来的风控，
不是账号有问题、也不是上游在找茬。五个号全被限了。

修法：给肖恩加**会话 cookie 缓存**（30 分钟 TTL），命中就直接读 `/api/auth/me`，
不再登录；cookie 失效（401/403）才清掉重登一次。签到也复用同一份会话
（否则签到与读余额会在同一分钟各登一次）。

效果：**登录次数从每分钟 5 次降到接近 0**（只在新会话/失效时登录）。

### ② 账号级设 20 秒，却等满 59 秒 —— 三个适配器有同一条漏路径
用户原话：「我账号级才设 20 秒，就两个账号，20 秒跳完该跳另一渠道了，它还等 59 秒」。

机制：`raccoon` / `loomy` / `cline` 的适配器里有**两条** SSE 路径：

| 路径 | 首字预算 | 对不对 |
|---|---|---|
| 「换号循环」里的那条 | `aggregateFirstTokenBudgetMs() ?? 120s` | ✓ |
| 「首个 response 就 200」那条 | 写死 `120 秒` | ✗ |

首个账号直接成功时走的是第二条 ⇒ **账号级 20 秒完全不生效**，一路等满渠道级 60 秒。

修法：三条路径统一成「链路派发时用账号级预算，直连时用本家默认」。

### ③ 渠道卡看不到冷却状态
用户原话：「它都被冻结了，但是没显示在渠道卡那里」。

`/channels` 原来只回 `frozen`（用户在「管理渠道」里主动关的），
**不回运行时被排除的状态**。现在每个渠道多一个 `cooldown` 字段
（`{count, soonestMs, items:[{model, kind, label, remainMs}]}`），
卡片上多一行「冷却」：几个模型被排除、最快多久恢复、逐条列原因。
没有冷却时整块隐藏，不写「0 条」凑数。

### ④ 动态冷却（用户明确要求）
用户原话：「一直用不了的话冷冻时长就慢慢增加，但要有个最高上限，不然之后能用了也一直用不了。
如果它能用的话，就把冷却时间慢慢降低，但最低也要有个最低阈值」。

| 连续失败次数 | 冷却时长 |
|---|---|
| 1 | 基础值（限流 15 分钟 / 额度 60 分钟 / 鉴权 30 分钟） |
| 2 | × 2 |
| 3 | × 4 |
| 4 及以上 | × 8（封顶，**永不无限增大**） |

- **成功一次降一档**（不是清零）—— 用户要「慢慢降低」；
- **最低就是基础值本身**，不会更短 —— 这就是「最低阈值」；
- 上界：限流类最长 2 小时、额度类最长 8 小时。

### 顺带清掉一处遗留
`failure-memory.js` 里有一行 `// 临时调试：记录实际拼出的键（部署前移除）` 挂在生产代码上，
一并删了。

### 校验
新增 `tools/verify/cooldown-and-upstream.mjs`（已进 regress），守四件事：
- 三个适配器里**所有** `firstTokenTimeoutMs` 都必须接账号级预算（内联或从它派生）；
- 肖恩读余额与签到都必须走会话缓存，开头不得直接 `sessionFor`；
- 冷却倍数逐次加倍且封顶 8、成功降一档、最低回到基础值；
- 渠道卡必须有冷却行、没冷却时必须隐藏。

另修 `account-cooldown-isolation.mjs` 的用例隔离：动态冷却的连续计数是模块级单例，
跨用例会累积 ⇒ 该用例测到的到期时刻变成「基础值 × 倍数」。新增 `resetFailureStreaks()`
（只给测试用，生产路径不得调用）。

全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.8.7 — 2026-12-07

两个报障：魔搭积分 0 不提示「用尽」、链路 8 个成员却只进 6 个候选。

### ① 读到余额 0 却不显示「额度已用尽」
用户原话：「那个魔塔的积分都为 0 了，它为什么不显示积分余额用尽呢？应该是忘加了吧」。

`accountStateOf` 只在三种情况非 `ok`：手动停用 / 记录下来的 `panelReason` /
封禁或限流标记。「余额读回来就是 0」不属于任何一种 ⇒ 账号卡是绿的、积分写着 0，
却一句提示都没有。而 `panelReason` 那条路只在**手动重测**时写，日常刷新不走它。

修法：`shapeAccount` 新增 `balanceKnown` 入参（装配层确实拿到读数才为真），
读到 0 就降级成 `warn` + `QUOTA_EMPTY`，文案「余额为 0：额度已用尽（不是限流），
重置或充值后恢复」。

两条克制：
- **只降级成 `warn`，不是 `err`** —— 余额 0 不是账号坏了，不该让人去重新登录；
- **必须区分「读到 0」与「读不到」** —— LobsterAI / OpenCode / MonkeyCode 国际站
  拿不到读数（账号卡本来就显示空态），不能被标成「用尽」，否则会把人引去充值。

渠道卡的「需注意 N 个」也接同一判据（`countAccountStates` 新增 `balanceOf`），
否则渠道卡与点进去看到的账号卡数字不一致 —— 那正是本仓库反复修的「口径写两份」。

### ② 链路 8 个成员，为什么候选只有 6 个
用户原话：「它为什么候选才 6 个？如果说是因为余额用尽或者什么原因没有进候选的话，
应该在那个冷却的地方有提醒吧？还是说 8 个模型、6 个进了候选，然后什么之类的」。

`candidatesFor` 内部一直有一张 `rejectedWhy`（逐成员「为什么没进候选」），
但它**只在一个地方被读到**：候选**全空**时拼报错文案。部分成员被剔除时，
那几条原因**直接丢掉** ⇒ 面板只写「候选 6 个」，用户不知道另外 2 个去哪了。

修法：新增 `candidateAudit`（每条链路留最近一次构成），由 `diagnostics()` 透出
`{members, entered, excluded:[{provider, model, kind, untilMs}]}`；
面板最上面直接写「这条链路配了 8 个候选渠道 → 本轮进入候选序 6 个」，
下面逐条列没进的成员与原因（渠道已关闭 / 零输出冷却 / 首字超时冷却 / 失败冷却 /
额度确认用尽 / 余额查不到 / 该模型无可用账号）。

⚠️ 缓存命中**也要**记构成 —— 否则 60 秒 TTL 窗口内进面板会看到空的；
⚠️ 只留**最近一次**（快照，不是历史）：它回答的是「此刻为什么这样」。

### 实测现状（本次排查）
你的链路 8 个成员，被剔除的两个是：
- `toter/deepseek-v4.1-flash` —— 肖恩的目录里没有这个模型（只有 gemini-3.1-pro
  和 claude-opus-4-5），即「该模型上没有可用账号」；
- `modelscope/...` —— 魔搭余额为 0（就是上面 ① 那条）。

### 校验
新增 `tools/verify/zero-balance-and-candidates.mjs`（已进 regress），守六件事：
读到 0 必须 warn / 读不到必须仍是 ok / 有余额不受影响 / 已有更具体原因不被覆盖 /
渠道计数与账号卡同口径 / 面板每种剔除类别都有中文文案。
全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.8.6 — 2026-12-07

三件用户要求：时间线存 100 条、候选标签说人话、发消息提前准备好。

### ① 派发时间线 20 轮 → 100 轮
用户原话：「诊断那个派发时间线能不能弄成 100 个呀？20 个存的太少了」。

`TRACE_MAX_ROUNDS` 20 → 100。每条记录只有几个数字（provider / model / 毫秒 /
截断的错误文案），100 轮的实际占用仍是 KB 级，不会让常驻引擎变成内存负担。

### ② 「候选 1（共 4 个）」看不懂
用户原话：「一个候选后面跟着共 4 个，那是什么东西？看不懂啊」。

意思没变，但面板现在多一行说明：**「第 N 个候选」= 这一轮按顺序试的第 N 个渠道；
「共 M 个」= 这条链路一共配了 M 个候选渠道**，从第 1 个开始试，试到第一个成功为止。

### ③ 发消息卡十几二十秒 → 后台预热
用户原话：「那个插件它就不能预先把那些准备给做好了吗？不是等我发消息的时候才开始准备」。

实测确认了这件事：**冷启发一条 = 3.98 秒，热路径 = 0.65 秒**。差别全在缓存
（`choiceCache` / 临期探测 60 秒 TTL）。序列是「目录读取 → 模型元数据 → 临期探测」，
缓存一过期，下一次发消息就得从头重做。

修法：**派发成功后 45 秒**，在后台把这条链路的准备**重做一遍**，把缓存填热。
用户打字 / 读回复这段时间正好用上。

三条克制条件（都很重要）：
- **只做一次**，不周期循环 —— 临期探测会真的打上游余额接口，周期跑等于常驻压力，
  用户此前已被上游「拉爆」限过登录；
- **半个 TTL（30 秒）内刚有真实请求 ⇒ 跳过** —— 连续对话时缓存本来就是热的，
  重复打上游纯浪费；
- **失败只记一条 warn** —— 预热是锦上添花，不能污染真实发消息路径。

代价如实登记：**超过约 105 秒的间隙仍走冷路径**（那 3 秒换上游安稳是值的）。

### 校验
新增 `tools/verify/prepare-prewarm.mjs`（已进 regress），守四件事：
- 预热间隔必须**小于**缓存 TTL（贴着 TTL 就等于白做）；
- 三步与 `prepareCall` **逐字对应**（少一步 = 预热了个空的）；
- 连续对话时**不重复打上游**；失败路径**不得**排预热；
- 定时器必须 `unref`（否则撑住事件循环、引擎退不掉）。

反向验证两处：删掉半 TTL 节流、删掉三步中的一步，闸门都立刻变红。
全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.8.5 — 2026-12-07

修「聚合胶囊一直显示正在选取 / 要一两分钟才显示实际渠道」。

### 缺陷：徽标只在整轮结束才写
用户原话：
> 「我在用聚合渠道的时候，它有时候一直显示正在加载模型……但实际上模型已经开始出字了，
>   它还一直那样显示，然后大概要过个一两分钟它才恢复。」
> 「之前那个胶囊还好，基本上 10 秒内就可以显示正在出字的模型了。」

根因：规格 §6.3 P3 写的是「只在成功时写」——写失败候选会让徽标指向一个刚失败的渠道。
实现据此改成「**整轮 `for await` 正常结束才提交**」。问题是一轮回答可能持续几分钟
（长文、思考链）⇒ 整个生成期间 `activeProvider()` 恒为 `null` ⇒ 胶囊一直停在「聚合 · 待发」。

修法：**首个可见 chunk 就写进 Map**（延迟 ≈ 首字时间），并记下写入前的旧值；
该候选随后失败时在 `catch` 里**回滚**。净效果与「只在成功时写」一致
（失败的渠道不会留在徽标上），但反馈是即时的。

⚠️ `lastActiveProvider` 无论有没有 `modelKey` 都要写 —— 拿不到 canonicalId 时
徽标读的正是它。

### 校验
`tools/verify/empty-answer.mjs` 加两节，两个方向都钉住：
- 长回答吐第一段后**立刻**可读（用 gate Promise 挂住整轮，验证此时已经是他）；
- 出字后失败 ⇒ 徽标**回滚**到上一次真正成功的渠道。
反向验证过：把即时提交回退成旧写法，第二条断言立刻变红。

全量回归全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.8.4 — 2026-12-06

补掉 1.8.3 只修了一半的那类问题：**抛错分支**仍是静默兜底。

### 缺陷：`catch { models = []; }`
1.8.3 修的是「超时兜底撞上 TDZ」，但同一个 `try` 的 `catch` 分支还是老写法：
任何异常（适配器抛错、权限、目录结构异常）都会把那格**清成 0 且不留任何日志**。
症状与「这个渠道本来就空目录」外观完全相同，事后无法区分是谁、为什么。

修法：
- 抛错时同样先用**同步缓存**渲染（有就显示，没有才是真空）；
- 记一条 `warn`（`[fjy] 渠道 X 目录读取失败，本次用缓存渲染：原因`），下次排查能直接看到。

⚠️ 三处 0 模型的真实区分（实测，2026-12-06）：
- `autoclaw`/`qiniu`/`codely`/`monkeycode`/`baizhi`/`marvis` —— **没账号**，空目录正常；
- `toter` —— 有 5 个账号，曾因 TDZ 变 0（1.8.3 已修，现正常显示 2 个兜底模型）。

### 校验
全量回归 75 项全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）。

## 1.8.3 — 2026-12-06

修 1.8.2 自己带进来的一个**静默**缺陷：「超时兜底」根本没生效，模型数反而被清成 0。

### 缺陷：`adapter` 的 TDZ
1.8.2 在超时分支里读 `adapter.listAllModels()` 的同步缓存，但 `const adapter`
只声明在更靠后的 `showAllModels` 旁边 ⇒ 走到兜底时是

```
ReferenceError: Cannot access 'adapter' before initialization
```

被每个渠道自己的 `catch { models = []; }` 吞掉 ⇒ **兜底形同不存在，那一格的模型数
反而被清成 0** —— 与「别让那一格变 0」的初衷正好相反，而且**完全静默**：
外层每渠道 try/catch 的本意是「一个渠道坏了不拖垮整表」，代价就是这类作用域错误
不会被任何一个渠道报出来。

**实测证据**：改前 `/dsh/channels` 里 `toter` 有 5 个正常账号、模型数却是 **0**；
其余 6 个 0 模型的渠道都是**没账号**的（`autoclaw`/`qiniu`/`codely`/`monkeycode`/
`baizhi`/`marvis`），属正常空目录。只有 `toter` 这个「有账号却 0 模型」是缺陷。

修法：把 `const adapter = modelAdapters[d.id];` 提到 `withDisplayDeadline` 那段之前，
并把为什么必须在那里的理由写进代码注释。

⚠️ 这个文件当天**第二次**栽在同类问题上（1.6.5 是 `frozen` 声明在 `counts` 之后，
整排渠道变空洞）。两次都是静默的，所以只能靠静态断言把位置钉死。

### 新增回归闸门
`tools/verify/channels-tdz.mjs`（已注册进 `regress.sh`）：
- 抹掉注释后（注释里自己就写着 `adapter`，不抹会报假红）逐个体检查
  `models` / `modelNames` / `adapter` / `showAllModels` 的**声明位置 < 首次使用位置**；
- 断言兜底分支**仍然存在**（防止「修 TDZ」时把兜底一起删了）；
- **行为复核**：用最小复现体分别跑「声明在前」与「声明在后」，
  前者必须拿到缓存、后者必须抛 `before initialization` —— 保证静态断言不是空转。

### 校验
全量回归 75 项全绿，`apply 行为指纹` 未变（`cbc27f6b3ecaad31`）；反向验证过：
把 `adapter` 挪回原位，新闸门立刻变红。

## 1.8.2 — 2026-12-06

去掉「限额 0」，并修掉「进插件模型数先显示 0、约十秒后才正常」。

### ① 总览用量不再显示「限额 0」
用户原话：「把那个总览页面用量底下那个限额 0 给删了吧」。

`usageLimit` 全仓**没有任何接口赋值**，恒为 0 ⇒ 原先那行永远写「今日总用量 X / 限额 0」，
既无意义又让人以为额度用完了。现在三处文案（今日 / 首屏 / 选中某日）与指标卡徽标
都带 `hasLimit` 守卫：没配置就只显示总量、百分比留空、进度条归零。
顺带修掉 `todayUsage/usageLimit` 在限额为 0 时算出 `Infinity` 的除法。

### ② 进插件模型数先 0、约十秒才正常
**实测**：`/channels/skeleton` 0.02 秒、完整 `/channels` **稳定 8.05 秒**（连测三次）。

原因不是骨架变慢，而是完整列表要并发读 31 个渠道的目录，**整体耗时 = 最慢那个**。
本机最慢的是 `autoclaw`：它的目录请求自带 **8 秒** AbortController 上限
（`autoclaw-adapter.js`），失败后不写缓存 ⇒ 每次进插件都要重付这 8 秒。
（我核过自己这轮的改动：channels 循环里只加了一个**同步**字段，没有新增任何 `await`，
这 8 秒不是本次引入的。）

修法：给**列表展示**这一条路的单渠道目录读取加 3 秒上限
（`CHANNELS_LIST_MODELS_TIMEOUT_MS`）：
- 超时就先用适配器的**同步缓存**（`listAllModels()`）渲染，别让那一格变 0；
- 底层读取**不取消**，它日后落地仍会写进自己的缓存，下次进来就有；
- 正常渠道实测 0.2–1.5 秒，3 秒对它们零影响。

⚠️ **只限展示路径**：能力探测与选号那条目录读取不动（收紧会影响正确性）。

### 校验
`tools/verify/aug-fixes.mjs` 扩了两节：
- 三处用量文案都要有 `hasLimit` 守卫，且不许再无条件拼「/ 限额」，不许直接除 `usageLimit`；
- 展示上限存在、`listModels` 被包、超时有同步缓存兜底、且**不得**套到 `capabilityOf`。

## 1.8.1 — 2026-12-06

四个报障：肖恩余额显示、小力孩余额低标签、局域网假数据、诊断文案。

### ① 肖恩（toter）：余额不再显示数字，改显示「今日已领」

用户原话：
> 「它上游给的额度老是不对，每日领取积分它那个加正常显示，然后余额直接就不显示了，
>   只要记得每日都用就行…… 用到它上游报不可用之后，就把一个号今天给冻结了，
>   那个冻结每天刷新。」

上游 `dailyQuota` 只在网页端登录时刷新，插件侧读到的是**发放额**而非剩余额
⇒ 由它派生的 `quota` 虚高（实测显示 1639、实际可用 39）。**这个数字本质上不可信**，
与其显示一个误导人的值，不如只显示可信的那个。

- 账号卡片主数字：肖恩改为「+今日已领」，小字写「今日已领」
- ⚠️ **只改显示**：`pts` 原值不动，选号 / 冻结 / 结算仍读原值（不牵连 `TOTER_MIN_CALL_BALANCE`）

「用完即冻结、次日解冻、换下一个号」这套机制**本来就有**（`recordsToterRateLimit`：
`quota` 类冻结到 `nextUtc8DayStartMs()`），回归里加了断言防止被误删。

### ② 小力孩（xlh）：低余额账号加「余额低」标签
Token 口径、余额 > 0 且 < **30K** 时显示。**只加显示、不改任何流程** ——
这种号长上下文会失败、短任务仍能用，不该被判成「不可用」。
余额为 0 不显示该标签（那是「额度用尽」，已有更准确的状态）。

### ③ 总览用量：不再伪造局域网数据
两个真缺陷：
- 历史演示数据用随机数把当天用量拆成「本机 48%~78% + 局域网其余」；
- 真实数据到达后仍用 `usage * 0.6` 当本机、剩下 40% 全推给局域网。

⇒ 用户根本没连过设备，界面却显示「局域网用了 Token / 有调用」。
**现在：接口没给拆分就以本机为全部、局域网记 0；演示态局域网一律 0。**

### ④ 调用次数：用账本真实值，不再按 token 反推
`series` 原来**不返回请求数**，前端拿 `usage/9000` 估算 ⇒ 一天上千次显示成几十次。
账本每个桶本就带 `requests` 计数，只是没汇总。现在 `aggregateSeries` 按天求和输出 `req`，
前端直接用；演示态记 0。

### ⑤ 诊断时间线文案
「第 1/4 次」改为「候选 1（共 4 个）」——用户明确说看不懂 `1/4` 是什么。

### 校验
新增 `tools/verify/aug-fixes.mjs`：series 的 `req` 真实求和（7+3=10）、前端禁止
`token/9000` 与随机拆分、余额低标签判据与「不参与流程」、肖恩特判只改显示
（非肖恩分支逐字不变）、冻结机制仍在、时间线文案。

⚠️ 写测试时自己踩了一次：用 `toISOString()` 取日期（UTC）与 `pointsDayKey`（UTC+8）
差一天，测出 0 —— 改用 `pointsDayKey` 后通过。

## 1.8.0 — 2026-12-06

链路诊断面板：把「为什么卡」从日志搬到界面上。

### 需求（用户原话）
> 「可以再加一个报错面板，让他在使用这个路由链路的时候，各种切换报错什么的都写上去。
>   选择哪个？等了多少，然后切换到哪个，又等了多少」
> 「不要放在下面嘛，你把它放在那个高级模式旁边一个按钮，然后点开后可以展开那个面板查看，
>   既然是面板了，就不用搞太精简，可以写详细一点。」

### 新增
**① 冷却状态**（四张表合成一张，按「最快恢复」排序）
- 失败冷却（额度 60 分 / 限流 15 分 / 鉴权 30 分 / 权限 30 分）
- 零输出冷却 10 分
- 首字超时冷却 3 分
- 临时降级（只排后，6 分）
每条显示：渠道 / 模型 / 类型 / **还要等多久** / 几点恢复。

**② 派发时间线**（最近 20 轮，最新在上）
逐次列出：**第几次 / 共几个候选 → 试了谁 → 等了多久 → 什么错误码 → 切给了谁**。
已有实际耗时与总耗时。

入口在「高级模式」**旁边**的「诊断」按钮，点开是整块面板（不是一行展开）。

### 同时修掉的三个旧缺陷
1. **`expiryOnly` 仍没进候选序缓存指纹** ⇒ 切换「只用临期额度」后 60 秒内
   照旧派发永久额度候选（**偷偷烧用户想保住的积分**），关掉后也会误报「临期已用完」。
   而 `patchRoute` 改该字段不通知缓存失效 ⇒ 指纹是唯一防线，已补上。
2. **报错文案指向不存在的面板功能**（「在聚合面板里逐条打开参与轮换」——该入口不存在），
   改为指向真实存在的「高级模式」。
3. 面板「清空记录」只清时间线、**不碰冷却表** —— 清掉冷却等于让坏渠道立刻回到轮换。

### 安全
`lib/dispatch-trace.js` 统一脱敏：`Bearer xxx` / `sk-xxx` / 32 位以上长串 /
`token=` `api_key:` `secret` 等查询串与键值形态，全部打掉；错误文案截断 240 字符。
面板会被截图外发，这条纪律必须守住。

⚠️ 回归当场抓到一个漏网：初版只认 `?key=` / `&key=`，**裸 `token=abc` 这种形态没打掉**。
已改成「名字 + 分隔符」匹配，覆盖 `=` / `:` / 空白三种。

### 校验
新增 `tools/verify/route-diagnostics.mjs`：脱敏五类形态、错误码中文短语、时间线逐次
记录与耗时、环形缓冲丢最旧、按链路过滤、**真派发端到端**（失败→切换→成功，断言
两次尝试与 `switchedTo`）、接口与界面契约。

反向验证：去掉脱敏后用例当场报「Bearer token 必须打掉」；还原后通过。

## 1.7.92 — 2026-12-06

胶囊展开面板顶部：模型名不再被省略号吃掉，单独占一行。

### 需求（用户原话）
> 「就是最顶上那里呀，它不是会显示模型名吗，渠道名左边会显示模型名……显示不全被截断。」
> 「点胶囊，然后它展开的那个页面」

### 根因
面板头部把 `渠道名 · 模型名` 拼成**同一个** `.dim-jh-capTitle` 的文本，而那个类带
`white-space:nowrap` + `text-overflow:ellipsis` ⇒ 名字一长，模型名整段被省略号吃掉。
模型名是用户判断「现在跑的是哪个模型」的唯一依据，被截断等于看不见。

### 改动
`lib/client/jet-hub.js`：
- `.dim-jh-capTitle` 只放**渠道名**，去掉 `nowrap` / `ellipsis`，改 `overflow-wrap:anywhere`
- 新增 `.dim-jh-capModel`：模型名**独立一行**、小一号、`var(--capv-txt2)`、绝不省略
- `modelId` 为空时不渲染该元素（不白吃一行高度）

面板会因此略高一点 —— 这是有意的取舍：宁可多一行，也不能让模型名看不见。

### 关于上一轮改错位置
用户先说「渠道旁边的模型被截断」，我先改了**插件主页的渠道卡片**；实际指的是
**胶囊展开面板**。渠道卡片那处修复本身是对的（模型行换行平铺），保留不动；
本轮只修胶囊面板。回归里加了断言：渠道卡片模型行仍是换行平铺，防止来回改造成新回归。

### 校验
新增 `tools/verify/cap-model-line.mjs`：旧拼接写法必须消失、`capTitle` 里不得出现
`modelId`、两条 CSS 规则都不得含 `ellipsis` / `nowrap`、`--capv-txt2` 必须已定义
（否则文字会变透明）、空 `modelId` 不渲染。

反向验证：把旧拼接写法放回去，用例当场报「capTitle 里不该再出现 modelId」；还原后通过。

## 1.7.91 — 2026-12-06

修两个用户报障：排队等待「改了还显示 120」、渠道卡片里模型名被截断。

### ① 排队等待改了不生效（其实是「存对了、读不回来」）
用户原话：
> 「那个排队等待，那个高级设置里面，我改了它也弹出提示对话框，你点进去看一下，
>   它还是原来的那个 120，我改了它还是显示 120。」

**真相与用户看到的相反**：磁盘上 `queueWaitTimeoutMs` 早就存对了（实测 60000），
PATCH 也接了、归一化也对 —— **唯独 `GET /routes` 没返回这个字段**。
前端 `__feedRoutes` 读不到就回退默认 120000 ⇒ 面板永远显示 120 秒。

这正是本仓库反复记载的「新增链路字段必须**三处同改**（列表 / 新建 / PATCH）」，
本次漏的正是其中的「列表」。

修复：`lib/index.js` 的 `routes()` 返回块补上 `queueWaitTimeoutMs`（经同一份归一化）。

### ② 渠道卡片里的模型名被截断
`#chModels` 所在的 `.val` 是 `overflow-x:auto` 的**单行横向滚动**容器 ⇒
手机屏上只看得到前两三个模型，后面的永久藏在屏幕外，也没有「还有更多」的提示。

修复：模型行改用 `.val-wrap`（`flex-wrap:wrap` + `overflow-x:visible`）**换行平铺**，
行高随模型数自然变高。**只改模型行**：账号行仍是 6 个头像横排，不受影响
（有静态断言守着，防止顺手把它一起改掉）。

### 校验
新增 `tools/verify/adv-fields-wrap.mjs`：
- 逐个断言 `GET /routes` **必须**返回 7 个高级模式字段（漏一个就红）——专门守「三处同改」
- PATCH 与新建也要接同一批字段
- 模型行必须带 `val-wrap` 且 `flex-wrap:wrap`、取消横向滚动；账号行**不得**跟着改
- 真渲染尝试：六个模型必须都进 DOM

反向验证：把 `queueWaitTimeoutMs` 从 `routes()` 删掉，用例当场报
「GET /routes 必须返回 queueWaitTimeoutMs」；还原后通过。

## 1.7.90 — 2026-12-06

首字超时拆成**账号级 / 渠道级**两层，渠道级默认 60 秒，真正接管派发窗口。

### 需求（用户原话）
> 「那个首字超时能不能就是在高级模式里面弄一个是渠道级的，然后一个是账号级的？然后渠道级数值必须高于账号级」
> 「渠道级默认是 60 秒」
> 「要确定它是真实可用，不是假的」

### 这个改动真正修的是什么
改前外层窗口是**写死的算法**：`账号级 20 秒 × MAX_ACCOUNTS_ASSUMED(12) + 5 秒`
= **245 秒（4 分钟）**。而 12 是个假设上界，实际每渠道只有 1–5 个账号；更糟的是
21 个适配器（buddy / cline / modelscope …）**不认账号级预算**，各自写死 120 秒
⇒ 外层 245 秒永远轮不到它先触发 ⇒ 用户实测「卡 2/4/10 分钟、一个字都不吐」。

现在渠道级是**用户可调的真实上限**：到点一定切下一条候选，与适配器认不认账号级无关。

### 改动

| 层 | 改了什么 |
|---|---|
| `lib/combo-store.js` | 新增 `channelTimeoutMs` + `normalizeChannelTimeoutMs(value, accountMs)`：默认 **60000**，`0` = 关闭（回退旧兜底算法）；**低于等于账号级时抬到账号级之上**而不是丢弃 |
| `lib/aggregate-adapter.js` | 外层窗口改由 `channelTimeoutMs` 接管（`useChannelBudget`）；`0` 时回退 `legacyOuterMs`；账号级配 0 时渠道级一并失效；报错与日志说清是哪一层超的、去哪调 |
| `lib/index.js` | 列表/新建/PATCH 三处接入；**改账号级时自动重算渠道级**，避免存出违反约束的配置 |
| `lib/ui/zhishu.html` | 高级模式拆成「账号级首字」「渠道级首字」两行；渠道级低于账号级时**当场拒绝**并提示；恢复默认写回 20 / 60 秒 |

### 为什么约束是「渠道级严格高于账号级」
低于或等于时，第一个账号还没轮完就被渠道级掐断 ⇒ 账号级形同虚设（用户明确要求）。
归一化里**抬**而不是**报错丢弃**：丢掉会让用户的配置静默回默认，正是本仓库反复修的
「静默失效」形态。

### 校验（重点是「不是假的」）
新增 `tools/verify/channel-timeout.mjs`：
- 归一化默认值 / `0` 关闭 / 越界 / 「必须高于账号级」全边界
- **真行为**：首选永不回字且不理 `AbortSignal`，断言 dispatch 在渠道级附近切到下一候选，
  且总耗时 < 3 秒（若走旧算法会是 245 秒）
- **反向验证**：拆掉渠道级接管后该用例 25 秒内跑不完（旧算法 245 秒）⇒ 证明快速通过
  靠的正是渠道级接管，不是用例白过
- 静态断言守住「catch 要读的变量必须声明在 try 之外」

### 本轮自己踩到并修掉的坑
`useChannelBudget` / `channelBudgetMs` / `outerTimeoutMs` 初版写在 `try` 内，而 `catch`
的日志要读它们 ⇒ 真超时时抛 `ReferenceError` ⇒「换下一条候选」翻成「整轮崩」。
这与本文件上方 `perAccountBudgetMs` 那条注释记录的是**同一个坑**，被新用例当场抓到。

## 1.7.89 — 2026-12-05

修 1.7.88 的一个自伤：模型抽屉整页渲染中断，所有渠道的模型按钮点不开。

### 症状
更新后用户报「全部渠道的模型按钮都点不开了」。

### 根因（自己改出来的）
1.7.88 往 `renderModelMgr()` 里插入「目录来源」条时，`var h=''` 的声明原在
`mmseg` 那段的开头，被插到了它**后面** ⇒ 来源条的 `h+=` 先执行 ⇒ 抛
`ReferenceError: h is not defined` ⇒ `renderModelMgr` 整体中断 ⇒ 模型抽屉渲染不出来，
按钮自然全无反应。

### 改动
`lib/ui/zhishu.html`：把 `var h=''` 提到目录来源条之前，并加注释说明为什么必须这样。

### 校验（重点是这次加的用例，而不是光改代码）
`tools/verify/catalog-sources.mjs` 新增第 6 节：把模型抽屉脚本块抽出来放进 `vm`，
**真执行 `renderModelMgr`**，断言三种情形下都不抛 ——
① 有 catalog（残缺 / 完整）② 无 catalog。

反向验证（临时删掉 `var h=''`）时用例**当场失败**并报「有 catalog 时渲染不能抛」；
还原修复后通过。这条用例专门防「声明顺序错导致抽屉整页崩」这类**静态正则抓不到、
只有真跑渲染才能发现**的缺陷。

## 1.7.88 — 2026-12-05

渠道面板能看见「模型的目录是从哪来的」，并能一键重拉。

### 需求（用户原话）
> 「它获取渠道模型的，它还是那样子呀。为啥我这个获取渠道模型，它没有那么多？另一个手机有那么多。」
> 「这到底是什么情况？」
> 「做做做」

### 根因（这次查到实处，不是猜）
Buddy 系（`buddy` / `workbuddy`）的模型目录是**两个端点的并集**：

| 端点 | 路径 | 作用 |
|---|---|---|
| 企业模型端点 | `/console/enterprises/personal/models` | 元数据最全，含 `/v3/config` 完全没有的模型 |
| 配置端点 | `/v3/config` | 基础模型 + 促销/徽标数据 |

代码里 `fetchModels` 只在**企业端点成功时**才去取配置端点做并集；企业端点一旦失败
（注释实测：「同一 token 有时返回 500 或空列表」），整段走另一条分支 ⇒ 只剩配置端点那份。
**这就是 45 → 22 的成因**，跟网络无关（它按账号鉴权，不按网络）。
而这个成败**原先完全静默**，界面上只看得到「模型怎么少了」，也没有任何重试入口。

### 改动

| 层 | 改了什么 |
|---|---|
| `lib/buddy-adapter.js` | 新增 `catalogSources()`：报 `scopedOk` / `configOk` / `complete` / `models` / `fallback` / `fetchedAt`；`refreshCatalog()` 现在返回结果（`refreshed` / `throttled` / `retryInMs` / `complete` / `models`） |
| `lib/index.js` | 构造时注入 `catalogOutcome`（读 `lastCatalogOutcome`）；`/channels` 每条带 `catalog` 快照（**只给双端点渠道**，其余为 `undefined`，不编造「完整」）；新增桥接方法 `refreshCatalog(channelId)` |
| `lib/openai-gateway/server.js` | 新增 `POST /dsh/channels/:id/refresh-catalog` |
| `lib/ui/zhishu.html` | 模型抽屉顶部新增「目录来源」条：两个端点各自成没成功、缺哪一份、当前模型数；下面一个「重新拉取目录」按钮 |

### ⚠️ 两个必须说真话的地方
1. **节流不能装成功**：适配器有 10 秒节流（`BUDDY_IMAGE_CAPABILITY_RETRY_MS`，用户定的规则，不许绕）。
   被挡时接口回 `throttled: true` + `retryInMs`，界面明说「N 秒后才能再拉」，不假装拉过。
2. **判据必须是 `catalogSources`**：`aggregate` 适配器也有个同名 `refreshCatalog`，
   签名却是 `(force, signal)`（重算链路目录）。只判方法名会让它混进来被无参调用。

### 为什么不是 `aggregate` 的问题
这次报的是**渠道模型清单**（WorkBuddy 国际版这类），走的是渠道自己的适配器，
与聚合链路的候选排序是两条独立的路。上一个版本（1.7.86/1.7.87）修的才是聚合派发准备阶段。

### 校验
新增 `tools/verify/catalog-sources.mjs`：来源快照四字段真假、无 outcome 时不默认成功、
节流如实上报、`aggregate` 不被误接、路由已注册、界面用真实 `applyChannels` 刷新
（并断言**不许**调用不存在的辅助函数 —— 那会让按钮静默失效）。

## 1.7.87 — 2026-12-05

高级模式收拢四个可调项 + 恢复默认；真测上限从 8 提到 24 且不再静默截断。

### 需求（用户原话）
> 「它有个字样叫『调不好可以点上面的高级模式收起』是什么意思？是收起之后里面改了就不奏效了吗？」
> 「你把那个首字超时也放到那个高级模式里面呀。」
> 「那高级模式应该有一个使用默认，还有开启高级。或者说弄一个恢复默认按钮。」
> 「真测连通和真测能力，它为什么只测前面 8 个呀？是那时候你改错了吗？」

### 一、「收起」只是收起来，值照常生效
旧文案把两件事混在一起，读起来像「收起 = 作废 = 回默认」。现在面板标题明说：
**改完立刻生效；收起只是把它们收起来，值照样管用**，并在旁边放「恢复默认」按钮。

### 二、首字超时并入高级模式
原先它单独占界面一行，和高级模式里那几个超时/策略项分开摆，看起来像两类东西。
现在搬进高级模式，五项（首字超时 / 排队等待 / 排序缓存 / 成功后锁定 / 报错排后）同处一栏。
页面上只保留**一处**输入框（有静态断言守着，避免两处各存各的）。

### 三、恢复默认
一次 PATCH 写回五项推荐值：首字 20 秒 · 排队 120 秒 · 缓存 10 分钟 · 锁 3 轮 · 报错排后开。
不逐个调 setter —— 那会连发 5 个请求、5 次 toast，中途失败还会留一半新一半旧。

### 四、真测只测 8 个：不是改错，是当时随手定的硬上限
前后端各切一刀 `slice(0, 8)`，所以链路超过 8 步时永远测不全，界面上也没有任何说明，
看起来像后面那些都测过了。现在：

| 位置 | 改成 |
|---|---|
| `lib/ui/zhishu.html` | `PROBE_MAX = 24`；被截断时进度条明说「本次只测了前 24 个（共 N 个）」 |
| `lib/index.js` `probeRealModels` | 上限 24，回传 `requested` / `probed` / `truncated` |
| `lib/capability-probe.js` `probe` | 上限 24；`probeCapabilities` 同样回传截断信息 |

仍是**硬上限**：每次真测都真花额度，24 个已经要几分钟。

### 校验
新增 `tools/verify/route-adv-ui.mjs`（界面契约静态断言）：收起语义文案、首字超时在高级面板内、
恢复默认写回五项、首字输入框全页唯一、真测上限 24 且截断必须明说。

## 1.7.86 — 2026-12-05

派发准备阶段加 45 秒看门狗：不再出现「思考十分钟、一个字不吐」。

### 需求（用户原话）
> 「它又卡了我 10 分钟…它一直在思考，但是一个字都没吐出来。」

### 根因
会话日志里那两轮的形态是 `assistant/attempt { stream: [] }` + 用户手动 `aborted`：
674 秒**零 chunk**，也没有任何错误事件。而链路 `combo:deepseek-4-1-flash` 有 8 级兜底、
首字预算 20 秒，正常派发最坏 160 秒就该报「候选全空」。
⇒ 请求**根本没进到任何渠道**，卡在派发之前的三个异步步骤上：
`ensureCatalog()`（目录读取）、`resolveModel()`（元数据）、`candidatesFor()`（候选排序）。
这三步原先**都没有超时**，而宿主已知存在「`listModels` 既不 resolve 也不 reject」的挂死形态。

### 改动

| 位置 | 改了什么 |
|---|---|
| `lib/aggregate-adapter.js` | 新增 `AGGREGATE_PREPARE_TIMEOUT_MS = 45_000` + `aggregatePrepareTimeoutMs()`（可用 `DSH_AGGREGATE_PREPARE_TIMEOUT_MS` 覆盖）+ `withPrepareDeadline()`；三个准备步骤各自套上期限，超时抛 `TIMEOUT` 并写明卡在哪一步 |
| 同上 | 新增三条 info 日志：`派发准备开始` / `派发准备完成（候选 N 个，耗时 X ms）` / `开始派发（候选顺序）`，每个候选一条 `候选 i/N` |

### 为什么是 45 秒
冷启动一次全渠道目录读取实测 5~8 s，最慢单渠道 30 s 级；首字预算是 20 s。
45 s = 冷启动最坏值 + 余量，正常用户看不到它。**只放弃等待，不取消底层工作** —— 与
`catalogForListModels` 的后台刷新同一取舍（`listModels` 给了 signal 也停不下来）。

### 校验
新增 `tools/verify/prepare-watchdog.mjs`：默认值、环境变量覆盖、非法值回默认、
期限未到不误报、超时必抛 `TIMEOUT`（文案含阶段与模型）、底层迟到失败不变成
unhandledRejection，以及「三个准备步骤确实接上了看门狗」的静态断言。

## 1.7.85 — 2026-12-05

账号管理「导入账号」可以从手机文件管理器直接挑账号包，不用再手打 `/sdcard` 全路径。

### 需求（用户原话）
> 「这个插件你改一下，就是那个导入凭据包，它可以拉取手机的那个文件管理器，
>   然后可以选择去导入，拉取方法，如果你不懂的话，你可以参照下那个输入框那个文件的那个拉取方法。」

### 为什么不是「填个路径就行」
手机上调起系统文件管理器后，WebView 只把文件**内容**交回来，`content://` URI
映射不回 `/sdcard` 挂载点，宿主路径根本拿不到。所以只改前端不够，
后端必须能接受「文件内容」这条入参。

### 改动

| 层 | 改了什么 |
|---|---|
| `lib/account-transfer.js` | 新增 `parseTransferContent()`（内容 → 账号包对象）与 `readTransferInput()`（有内容用内容，没内容退回路径）；新增 `TRANSFER_CONTENT_MAX_BYTES = 384 KiB` |
| `lib/index.js` | `transferPreview` / `transferImport` 改走 `readTransferInput(body)`，两条入口共用同一段写入逻辑 |
| `lib/ui/zhishu.html` | 导入页新增「选择账号包」按钮 + 隐藏 `<input type="file" accept=".json">`，选完显示文件名与大小；原路径输入框保留为「或者手填路径」兜底；`trImportBody()` 统一决定发 `content` 还是 `path` |

### 为什么上限是 384 KiB
UI 网关对 `/dsh/*` 的请求体上限是 `MAX_UI_BODY_BYTES = 1e6`（`openai-gateway/server.js`）。
384 KiB 即使正文全是需要转义的字符，`JSON.stringify` 后翻倍也只有 768 KiB，仍装得下。
超了**不静默截断**，直接提示改用手填路径 —— 账号包被截断会变成坏 JSON，比报错危险得多。

### 校验
- 新增 `tools/verify/transfer-file-pick.mjs`：内容入口优先级、384 KiB 上限、空内容文案、路径入口安全边界不变。
- `tools/verify/transfer-ui.mjs` 增加：选了文件只发 `content` 不发 `path`、没选文件退回 `path`、两者都空返回 `null`、选择回调缓存文件名与大小并清空 `value`（同一文件可重复选）。

## 1.7.84 — 2026-12-05

路由高级模式新增「排队等待」可调项，**默认 2 分钟**（原先写死 30 分钟）。

### 需求（用户原话）
> 「在那个路由，然后高级模式那里添加一个高级功能，就是调整那个排队等待时间。
>   30 分钟太久了。我要可以自己调，然后默认是 2 分钟。」

### 为什么值得单独做一个开关
排队期间渠道**不产出任何帧**，界面只显示「思考中」——与「进程挂死」完全同形。
原上限 30 分钟等于让用户对着一个没有任何线索的界面干等半小时，而真正该做的是
**2 分钟等不到就明确报超时**，让他知道是排队、不是坏了。

### 改动

| 层 | 改了什么 |
|---|---|
| `lib/combo-store.js` | 新增链路字段 `queueWaitTimeoutMs` + `normalizeQueueWaitTimeoutMs()`：默认 **120000**，`0` = 不等，上限 1800 000（30 分钟） |
| `lib/aggregate-dispatch-context.js` | 新增 `aggregateQueueWaitTimeoutMs()`；`bindAggregateDispatch()` 增加第三参，与「每账号首字预算」走**同一条** AsyncLocalStorage 通道 |
| `lib/aggregate-adapter.js` | 派发时把链路的 `queueWaitTimeoutMs` 下推给候选适配器 |
| `lib/qoder-adapter.js` | `resolveQueueTimeoutMs()` 改成三级优先级：**链路配置 > 环境变量 > 默认 2 分钟**；默认值从 30 分钟改为 2 分钟 |
| `lib/index.js` | `routes` 的 PATCH 接受 `queueWaitTimeoutMs`，走同一份归一化 |
| `lib/ui/zhishu.html` | 高级模式新增「排队等待」一行（**按秒填**、存盘按毫秒），提示语写明 `0 = 不等，立刻换` |

### 为什么走 AsyncLocalStorage 而不是加请求字段
与「每账号首字预算」同一理由（见 `aggregate-dispatch-context.js` 文件头）：
配置在**链路**上，而等待发生在**渠道适配器内部**，中间的宿主中间件会重组
`GenerateOptions`，私有字段能否到达适配器**没有契约保证**。

### 取值约定
- **秒**（界面）↔ **毫秒**（存盘），与其余超时字段一致；
- `0` 是**合法**语义「不等，立刻判超时」——所有归一化处都显式判 `0`，
  没有用 `|| 默认值`（那会把 `0` 静默换成默认，正是本仓库记过的坑）；
- 空白串按「未设置」处理（`Number('   ')` 也是 0，不拦会变成「不等」）。

### 测试
新增 `queue-wait-option.mjs`：10 组归一化边界（含 `0`、空白串、越界）、
通道默认 `undefined`、适配器取值优先级（链路先于环境变量）、
聚合派发确实下推、PATCH 接住字段、UI 有输入框且秒↔毫秒换算正确。

66 项回归全绿，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

## 1.7.83 — 2026-12-05

**撤销 1.7.80 / 1.7.82 里针对 Qoder 排队的全部改动**——那两版建立在错误假设上。

### 真正的原因（用户 2026-12-05 定位）

> 「它把那个提示词给封控了。它只要那个提示词太过一致的话，它就会封。这个 QR 渠道……
>  我只要随便改一个其他的提示词就没事了。」

Qoder 中国版的封控判据是 **系统初始提示词的相似度**，不是排队、不是账号、不是设备指纹。
所以「一直思考中」与下列全部无关（这些都被实测逐一排除过）：

| 曾经的假设 | 排除证据 |
|---|---|
| 账号额度/余额 | 同账号在另一台手机 5 秒出内容 |
| 设备指纹 `machine_id` | 两套凭据实测都能打通上游 |
| 代码回归 | 回退到 1.4.2 **同样卡** |
| 上游排队 | 直连网关 1~2 秒正常返回 |
| 插件版本 | 全版本一致卡 |

### 撤销清单

| 文件 | 撤销内容 |
|---|---|
| `lib/qoder-adapter.js` | ① 排队默认档 `wait`→`visible` 改回 `wait`<br>② 排队上限 3 分钟改回 30 分钟（`DEFAULT_QUEUE_TIMEOUT_MS` 常量删除）<br>③ 1.7.82 的「排队先换号」（`MAX_QUEUE_ACCOUNT_SWITCHES` + `switchAccountOnQuota` + `body.cancel`）<br>④ 探针 `qprobeLog` 及其全部调用点 |
| `lib/aggregate-adapter.js` | 探针 `probeLog` 及其全部调用点 |
| `tools/verify/qoder-queue-rotate.mjs` | 整个文件删除（它断言的正是被撤销的行为） |
| `tools/verify/regress.sh` | 移除对应注册行 |

两个文件直接回到 `1.7.79`（`38a57fe`）的版本，已确认基线里**零残留**
（`grep MAX_QUEUE_ACCOUNT_SWITCHES / qprobeLog / DEFAULT_QUEUE_TIMEOUT_MS / probeLog` 全为 0）。

### 保留的（跟 Qoder 无关，都是有价值的修复）

| 保留项 | 为什么留 |
|---|---|
| 肖恩选号看余额（`TOTER_MIN_CALL_BALANCE = 50`） | 修的是「余额不足仍被选中、每轮收开卡广告」，与 Qoder 无关 |
| 肖恩广告拦截测试（`toter-ad-block.mjs`） | 用真实广告原文钉住 200+广告 ≠ 正常回答 |
| Trae 空凭据守卫（`trae-auth.js`） | 1.7.78 判据收紧后的 `TypeError` 真缺陷 |
| Buddy-oauth 守卫 | 同类裸访问 |
| `parseCredential` 非空判据 | 11 个 auth 服务共用，空 token 不该被当有效 |
| 「插件消失」的 `profile-sync.mjs` | 漏同步导致入口加载失败的真事故 |

### 结果
- 64 项回归全绿，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`
- 版本 1.7.83

⚠️ **这次只有 `.js` 改动，需要重启引擎才生效。**

## 1.7.82 — 2026-12-05

Qoder 排队：从「在同一个号上死等」改成「先换号」。

### 真实现场（探针 `/tmp/qoder-probe.log` 抓到的）

用户报：「Qoder 中国版一直显示思考中，十几分钟不出内容；同一账号在另一台手机 5 秒就出。」

```
16:27:58 准备请求 account=qodercn-a4ba5c0f
16:28:08 准备请求 account=qodercn-a4ba5c0f   ← +10.6s
16:28:19 准备请求 account=qodercn-a4ba5c0f   ← +10.8s
…连续 16 次，全部同一个账号，一条「请求失败」都没有…
```

⇒ 上游一直回 `QUEUE`（10605，`retryAfter ≈ 10s`），插件等 10 秒、**在同一个账号上**重试、
又排队……而同池里的第二个号（`0cbe1415`）**一次都没被试过**。

### 为什么原来不换
排队分支只 `continue` 回 `for(;;)` 顶部，而换号通路（`switchAccountOnQuota`）全在
`sendEncrypted` **之后**的错误处理里 —— 排队分支在它**之前**就 `continue` 了
⇒ 换号通路**一次都走不到**。

### 改法
1. **排队时先换号**（最多 8 次）：排队的粒度是「账号 × 模型」，换号后并发名额与队列位置都不同，
   大概率立刻能跑。换号**不写冷却**（排队不是号坏了，只是这一刻忙）。
2. **换号前关闭排队响应体**（`response.body.cancel()`）：不关的话每轮重试都新开一条上游连接，
   旧的还挂着 ⇒ 同一账号并发会话越积越多 ⇒ 上游更可能判排队 —— **自激**。
3. 换号后必须 `continue`（回外层重发）。⚠️ 不能用 `break`/`return` —— 那会结束整条流，
   用户看到的是**空回答**（我第一版就写成了 `break`，已修）。

### 顺带：探针改成默认关闭
`qprobeLog` / `probeLog` 现在只在 `DSH_QODER_PROBE=1` / `DSH_AGG_PROBE=1` 时写盘。
排查时开、平时零开销。日志内容含：请求落到哪个账号、排队报文细节
（`queueType` / `queueCount` / `serviceAvailable` / `modelKey` / `retryAfterSec`）。

### 与 1.4.2 的差异排查
用户说 1.4.2 同账号能跑。逐文件比对过：`qoder-wasm.js` / `qoder.js` /
`qoder-traffic-guard.js` / `qoder-product.js` **完全相同**，qodercn 注册段**零差异**；
`qoder-adapter.js` 只差「队列默认档 / 方法移到基类 / 探针」。
⇒ **请求构造一行没动**，不是「发错了请求」。

实测：改完后 5 次直连请求全部 1~2 秒成功（走 `0cbe1415`）；而此前卡的是 `a4ba5c0f`。

### 测试
新增 `qoder-queue-rotate.mjs`：断言排队分支**先换号再等待**、换号后是 `continue`
不是 `break`、换号前关响应体、默认档 `visible`、默认上限 3 分钟。已接进 `regress.sh`。

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

## 1.7.81 — 2026-12-05

修「重启后插件消失」——1.7.80 漏同步一个文件导致入口加载失败。

### 事故
`1.7.80` 给 `lib/toter-product.js` 新增 `TOTER_MIN_CALL_BALANCE`，`lib/index.js`
里 `import { TOTER_MIN_CALL_BALANCE } from './toter-product.js'`。
但同步到已安装副本时**漏了这个文件**（只同步了 `index.js` / `aggregate-adapter.js` /
`qoder-adapter.js`）⇒ 重启后：

```
SyntaxError: The requested module './toter-product.js'
does not provide an export named 'TOTER_MIN_CALL_BALANCE'
```

**整个插件入口加载失败 ⇒ 插件从界面上消失。**

### 为什么回归没抓到
回归测的是**仓库副本**（`/tmp/verify-root` 里的拷贝），而坏的是**装上去的那份**。
仓库里一切正常、回归全绿 —— 这类事故在回归里**永远不会出现**。

### 改法
- 补同步 `toter-product.js` / `trae-auth.js` / `buddy-oauth.js` 三个文件；
  全量核对过 `lib/` 下每个文件与客户端 bundle 均与仓库一致。
- 新增 `tools/verify/profile-sync.mjs`，只读检查三件事：
  1. 仓库 `lib/` 下每个 `.js` 在已安装副本里**存在且逐字节相同**；
  2. 已安装副本的入口能**真正 `import`**（不只是语法能过）；
  3. 跨文件导出齐备（定点点名 `TOTER_MIN_CALL_BALANCE` 那次）。
- 已接进 `regress.sh`。已安装副本不存在时**跳过**（开发机正常情形，不算失败）。

### 教训
「改仓库 → 跑回归 → 全绿」**不等于**「装上去能用」。同步是独立的一步，
必须有闸门盯着。这条已写进用例的文件头。

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

## 1.7.80 — 2026-12-04

肖恩「选它就爆广告」的根因修复；Qoder 排队不再静默 30 分钟；修回 1.7.78 改坏的 Trae。

### 1. 肖恩：选号必须看余额（用户报障「选它的时候爆广告了」）

**先澄清一点**：广告**拦截一直是有效的**（新增 `toter-ad-block.mjs` 用**真实抓到的广告原文**
验证：抛 `QUOTA_EXCEEDED`、广告一个字都不外泄、换号后正常回答透出）。

真正的问题是**不该去撞那些号**。肖恩的「余额不足」形态是 **HTTP 200 + 开卡广告**
（不是 402），所以一次「余额不足」的请求表现为：收广告 → 拦截 → 换号。
**每一轮请求都重复一遍** ⇒ 用户看到的就是「老是爆广告」。

#### 为什么冻结表挡不住
选号只看 `modelRateLimits`（冻结表），而冻结**只在实际撞过一次之后才写入**。
实测 5 个号：2 个已冻结，另 3 个余额 **39 / 46 / 48**（**全部低于它自己「最低 50」的门槛**）
但没有冻结记录 ⇒ 照样被选中、照样撞广告。

#### 改法
- 新增 `TOTER_MIN_CALL_BALANCE = 50`（用户给的实测值：「每调取一次，最低都要 50 余额」）。
- `lib/index.js` 的 toter `slots()`：余额 `< 50` 的号**直接排除**，并记一条日志。
- ⚠️ **读不到余额时放行**（`undefined` 不等于 0）—— 误排除会让肖恩一个号都选不出来。
- 冻结表仍是第二道闸门（覆盖余额读数过期的情况）。

### 2. Qoder 排队：从「静默 30 分钟」改成「可见 3 分钟」

用户报障：「开了新窗口，选 Qoder 中国版，15 分钟没出结果，一直显示思考中。」

#### 根因
- `resolveQueueWaitMode()` 默认是 **`wait`** —— 该档**只做 `await sleep()`，不产生任何帧、
  不发心跳** ⇒ 界面只能显示「思考中」，与卡死完全同形。
- `resolveQueueTimeoutMs()` 默认 **30 分钟**。
- 而 `visible` 档（每 5 秒一个空 `text-delta` + `qoderQueue` 提示）**存在却不是默认**。

#### 改法
- 默认档 `wait` → **`visible`**：等待时长**完全不变**（`visible` 的最后一片会精确收敛到
  `totalMs`），只是让等待变得可见。
- 默认上限 30 分钟 → **3 分钟**。Qoder 中国版账号并发满是**高频**事件，等 3 分钟还
  没排上就该给出明确超时，而不是继续「思考中」。
- 两项都仍可用 `DSH_QODER_QUEUE_WAIT_MODE` / `DSH_QODER_QUEUE_TIMEOUT_MS` 覆盖。

### 3. 修回 1.7.78 改坏的 Trae（`credential.access_token.length` 裸访问）

1.7.78 把 `parseCredential` 判据收紧成「`access_token` **非空**」（空 token ⇒ `undefined`）。
而 `lib/trae-auth.js` 的 `fetchModelsUncached` 里有一行**裸访问**：

```js
if (credential.access_token.length === 0) return [];   // 没有 undefined 守卫
```

⇒ 判据一收紧就变成 `undefined.access_token.length` → 抛 `TypeError`（**不是** `LlmError`）
→ 被下面的 `catch` 吞成「拉取失败」⇒ **Trae 的模型目录从此永远为空**，聚合链路里
Trae 那一条静默失效。症状极具误导性：没有报错、没有日志。

- 补 `credential === undefined` 守卫（`buddy-oauth.js` 的同类裸访问一并补上）。
- 新增 `credential-guard.mjs`：以**表达式块**为单位扫全仓「拿凭据后不判存在就访问
  `.access_token`」的写法，并断言 `trae-auth` 不得再出现裸访问。

### 测试
- 新增 `toter-ad-block.mjs`（真实广告原文 / 拦截 / 换号 / 全坏时的文案）
- 新增 `trae-empty-cred.mjs`（空凭据早退返回 `[]`、不打上游）
- 新增 `credential-guard.mjs`（全仓裸访问扫描）

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

⚠️ 后端 `.js` 改动需要**重启 DSH App** 才生效。

## 1.7.79 — 2026-12-04

聚合渠道那颗「还没发过请求」的占位胶囊：改小、改短，不再顶输入框。

### 现象
用户第二次报障（看图确认）：「之前的也会把输入框顶上来一点。把字弄少一点，或者把字弄小一点。」

`1.7.78` 只是把被误删的规则恢复回去（那时它是 22px / 11px，与真胶囊完全一致）。
可「与真胶囊一致」本身就是问题：输入区那一行的高度由**最高子元素**决定，
占位做到 22px 就会参与决定行高，窄屏上把整行抬高一点点。

### 改法
| 项 | 改前 | 改后 |
|---|---|---|
| 高度 | 由 padding 撑开（约 20.5px） | **显式 18px** |
| 字号 | 11px | **10px** |
| line-height | 1.5 | **1** |
| 内边距 | `2px 9px` | `0 7px` |
| 最大宽度 | 216px | 132px |
| 文案 | `聚合 · 待首次请求`（9 字） | **`聚合 · 待发`**（5 字） |

完整说明没丢：挪进 `title`（悬停 / 长按可见）——
「聚合（跨渠道）：还没发过请求，暂时不知道会走哪个渠道。发一条消息后，这里会显示实际用的渠道和积分。」

⚠️ 当初写「尺寸与真胶囊一致」的理由是「两者交替出现时不要跳」。那个理由在桌面宽屏成立，
但在手机上代价更大 —— **宁可切换时有 4px 的尺寸差，也不要顶着输入框**。这条理由已写进注释。

### 测试
新增 `pending-chip.mjs`，把两条契约钉死：
- 占位高度必须**严格小于**真胶囊（读 `.dim-jh-cap` 的 height 作对照），字号 ≤11px、
  line-height ≤1.2、`white-space: nowrap`；
- 文案 ≤8 字符，且 `title` 里必须仍带完整说明（缩短不能丢信息）。

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

## 1.7.78 — 2026-12-04

两件事：**修回 3 条被我自己误删的 CSS**（占位胶囊变大的根因），以及 `parseCredential`
补上「非空」判据。

### 1. 占位胶囊变大的真因：我 1.7.71 误删了它的基类规则

用户报障原话：「刚切换到聚合渠道时，底下显示『聚合，等待使用模型』，但这个字太大了，
把输入框顶上来了。」

根因不在文案，在**尺寸规则被删了**。`1.7.71` 那次死 CSS 清理，分析器把
「上一条规则结束 → 当前 `{`」之间的**整段文字**当选择器，而那段开头是注释：

```
/* …刻意与 .dim-jh-badgeBtn 外观一致但不共用类名… */
.dim-jh-badgePending { font-size: 11px; padding: 2px 9px; … }
```

注释里的 `.dim-jh-badgeBtn`（当时已死）被算进选择器 ⇒ 这条**活规则**被判死删掉。
少了 `font-size:11px / padding:2px 9px / border-radius:999px`，占位胶囊退回继承字号，
比真胶囊（高 22px）大一圈，于是把输入框顶上去了。

**审计结果**：拿 `1.7.70` 的样式表逐条对比当前文件，共 3 条被误删：

| 规则 | 后果 |
|---|---|
| `.dim-jh-badgePending` | 占位胶囊失去尺寸（本次报障） |
| `.dim-jh-badge` | 徽标容器失去 `position:relative` / flex 布局 |
| `.dim-jh-cardSelector:focus-visible` | 卡片选择器失去键盘焦点环 |

三条已按原文恢复。另 3 条「看似误删」经核实是真死/是主动改写：
`.dim-jh-ledgerPaneBody`（只剩注释提到它）、`.dim-jh-capAuto:hover` 与 `:disabled`
（1.7.74 主动加了 `aria-disabled` 变体）。

### 2. 分析器修好，并加了方向性测试
- 选择器提取改为「**先 trim、再去掉前导块注释**」——
  之前漏了 trim，字符串开头的换行让注释剥不掉（这也是我第一次修完没生效的原因）。
- 新增 `css-selector-vs-comment.mjs`，四组最小样本钉住方向：
  注释里的死类名不得牵连活规则、真死规则仍须判死、注释里的活类名不得救活死规则。

### 3. `parseCredential` 补上「非空」

判据一直是「对象 + `access_token` 是**非空**字符串」，但代码只判了 `typeof === 'string'`：

```
parseCredential('{"access_token":""}')  →  { access_token: "" }     ← 旧行为，被当成合法凭据
```

后果不是立刻报错，而是**静默错位**：账号被当成可用，直到真正发请求才 401，
错误信息指着「上游拒绝」，排查方向直接被带偏。

后来 `baizhi / minimax / modelscope / qiniu` 四个 `parse*Credential` 各自写了
`length > 0`（它们是对的）⇒ 同一语义两种判据。现在统一：**空 `access_token` 一律无效**，
四个函数改成转发共享实现（导出名保留）。

⚠️ 判据用 `length > 0` 而不是 `trim()` 后非空 —— 与既有那四份逐字一致，
不在这一点上额外收紧。

### 结果
- `regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`
- 三处死代码门禁依旧全零

## 1.7.77 — 2026-12-04

又收敛三处重复（-57 行），并对拍验证。

### 合并了什么

| 原重复 | 份数 | 处理 |
|---|---|---|
| `isTransportError` | 2 | `llm-adapter` 改用 `openai-compat` 的共享实现 |
| `sanitizeAggregateRejections` / `sanitizeAggregateAllowed` | 2 | 抽出 `sanitizeAggregateFlagTable()`，两个导出名各薄包一层 |
| `listenOnRandomPort` | 3 | 并入 `http-json-body.js`，provider 名由调用方传入 |

⚠️ `listenOnRandomPort` 三家**不是逐字节相同**：失败文案里各带自己的主体名
（`LobsterAI 登录回调服务器` / `Loomy 微信登录服务器` / `raccoon: 本地登录页服务器`）。
所以改成参数传入，三处文案**逐字不变**，并写了断言钉住「不许顺手统一措辞」。

⚠️ `sanitizeAggregate*` 两个**导出名保留** —— 调用点按语义分别引用，名字本身就是文档。

### 验证方式
- `compat-equivalence.mjs` 扩到 8 组：新增两张表的 14 组输入逐条对拍旧实现、
  原型链键不得成为条目、文件里三层清洗循环只许有一个；以及 `llm-adapter`
  不得再内联。
- 新增 `local-server-helpers.mjs`：真的开一个服务器拿端口、断言绑在 `127.0.0.1`
  （绑 `0.0.0.0` 会把等授权的端口暴露给局域网）、端口被占用时以 `EADDRINUSE` 拒绝、
  三处文案逐字不变。

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

## 1.7.76 — 2026-12-04

buddy / lobsterai / trae 三家的 OpenAI 兼容层工具集并到共享实现，顺带修掉一个
**静默丢图**的缺陷。删 244 行。

### 迁了什么
三家各自内联的四个函数，改从 `openai-compat.js` 导入：

| 函数 | 与共享版的关系 |
|---|---|
| `contentToText` | 逐字节相同 |
| `collectImages` | 逐字节相同 |
| `isTransportError` | 逐字节相同（连 `llm-adapter` 那份也是） |
| `userContentParts` | **少一个分支**（见下） |

### ⚠️ `openai-compat.js` 原本写着「不许迁」
文件头原话：「既有适配器（buddy / lobsterai）刻意不改用它……若将来要统一，
应作为独立任务并配以**逐条对拍测试**。」

所以这次先补了对拍测试再动手：`tools/verify/compat-equivalence.mjs` 把**改前的
四份实现原样抄进去**（`old_*`），拿 8 组内容形态（纯文本 / 带图 / 图解析不到 /
工具结果内嵌图 / 工具结果纯文本 / 两层嵌套 / 空数组 / 垃圾输入）+ 12 种错误对象
逐条比对。`contentToText`、`collectImages`、`isTransportError` 完全等价。

### 顺带修的缺陷：`image_url` 块被静默丢弃
共享版 `userContentParts` 比三家副本多一个分支：**已经拼好的 `image_url` 块原样透传**。
那是 2026-10-22 在 codearts 上踩过的真实缺陷（注释原文）：

> 此前只认 harness 原生 `{type:'image', attachment}`，对 `image_url` 零命中
> ⇒ 该块被静默丢弃 ⇒ 模型只收到文字 ⇒ 回答「我看不到图片」。
> 症状极具误导性：HTTP 200、正文正常、上游无报错，只有答案是错的。

⚠️ 老实说：**今天触发不到**。我查过调用链，唯一产生 `image_url` 块的是
`analyzeImage`（`index.js:1454`），它只接在 `codearts` 上；harness 传给这三家的
是 `{type:'image', attachment}`。所以这是**潜在缺陷**，不是正在发生的故障。
它的价值在于：哪天识图能力扩到这三家、或有别的调用方直接塞 `image_url` 块时，
不会掉进同一个坑。

对拍测试里这一条是**单独断言**的，明确写成「刻意差异」而不是冒充等价：
旧实现在该输入上返回 `undefined`（丢掉），新实现原样透传。

### 没动的
`serializeMessages` **没有**一起迁 —— 那 200 行是各家厂商特有字段最多的地方，
等价性没法只靠单测证明，留作独立任务（已写进 `openai-compat.js` 的注释）。

### 结果
- 三个适配器：-244 行
- `regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`
- 服务端死代码扫描：0 行

## 1.7.75 — 2026-12-04

三组「逐字节相同」的工具函数收敛成共享模块，删 180 行。

### 收敛了什么（每组都先比过 md5，确认函数体完全一致）

| 原重复 | 份数 | 新家 | 行为 |
|---|---|---|---|
| `sleep(ms, signal)` | 3 | `lib/abortable-sleep.js` | 可被 signal 中断的等待 |
| `readJsonBody(request)` | 3 | `lib/http-json-body.js` | 本地回调服务器的 JSON 请求体 |
| `readableDetail(body)` | 3 | `lib/upstream-error-detail.js` | 上游失败正文压成一句话 |

- `sleep`：`cline-oauth` / `codely-auth` / `qoder-oauth`（三个都是设备码轮询）
- `readJsonBody`：`astudio-oauth` / `loomy-wechat-login` / `raccoon-login-page`
- `readableDetail`：`modelscope-product` / `opencode-product` / `qiniu-product`

共享模块里把那几条**不能改**的细节写进了注释：`sleep` 必须先判 `aborted` 再起定时器
（已取消的 signal 不会补发事件）、`{once:true}` 防监听器堆积；
`readJsonBody` 的「空 body ⇒ {} / 非对象 ⇒ {} / 非法 JSON ⇒ 抛错 / 64 KiB 上限」四档判据。

⚠️ **刻意不合并的**：
- `buddy-oauth.js` 的 `sleep(ms)` 是单参数版、没有取消语义；
- `marvis-product.js` 的 `readableDetail` 字段顺序是 `[msg, message, error]`，与其余相反
  ——顺序不同会把多字段报文的拼接结果改掉，属于真差异，不是重复。

### 测试
`shared-helpers.mjs` 扩到四组：新增 sleep（含「已取消立即 reject」「等待中取消」）、
readJsonBody（五档判据全测）、readableDetail（五种字段形态 + 截断）的行为断言，
并逐个文件断言「不得再内联、必须从共享模块导入」；
另有两条**反向**断言：buddy 的单参数 sleep、marvis 的反序 readableDetail 必须保留。

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

## 1.7.74 — 2026-12-04

胶囊展开面板里的「自动签到」开关：点下去终于有回执了。

### 问题
那颗 20×20 的小圆点开关，点下去**只改变自己的颜色**，没有任何文字反馈。
新用户点完不知道发生了什么（用户原话：「不弹出一个提示的话，刚用的人点了也不知道干啥」）。
更糟的是状态没读到时它是原生 `disabled` —— 而禁用按钮**根本不派发 click**，
用户点了彻底零反应，会以为按钮坏了。

### 改动（`lib/client/jet-hub.js`）
1. 开关下方新增一行回执 `.dim-jh-capAutoNote`，`data-tone` 区分语气：
   - `warn`（灰）：`正在开启自动签到…` / `正在关闭自动签到…` / `状态还在读取，等一秒再点`
   - `ok`（绿）：`已开启自动签到：每天 HH:MM / HH:MM 自动为全部渠道签到`
     或 `已关闭自动签到：以后不再自动签到，手动「一键领取」仍可用`
2. **先给回执、再等结果**：点下立刻出现「正在…」，`await` 返回后替换成结果 ——
   否则保存那一刻面板毫无变化。
3. 时刻取自后端下发的 `auto.times`，读不到就说「设定时刻」——
   不在这里写死 09:00 / 21:00，那会在用户改过时段后说错。
4. 原生 `disabled` 改成 `aria-disabled`：视觉仍是半灰，但**可点**，点了给
   「状态还在读取」。
5. 失败时撤掉「正在」回执，转成原有的红字 `dim-jh-capAutoErr`。
6. 回执 6 秒后自动消失（`AUTO_NOTICE_MS`），不会一直挂在面板上。

⚠️ 踩到一个本仓库记过的坑：`STYLES` 整体是模板字符串，
**注释里不能出现反引号** —— 我第一版在 CSS 注释里写了 `` `data-tone` ``，
直接把模板字符串提前终止，`node --check` 报 `Unexpected identifier 'data'`。

### 测试
新增 `capsule-auto-notice.mjs`，钉住四条契约：回执节点与样式都在、
点下去先「正在」后结果、按钮不得再用原生 `disabled`、回执必须定时清掉。
已接进 `regress.sh`。

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。
（纯客户端改动，刷新页面即生效，不用重启。）

## 1.7.73 — 2026-12-04

肖恩（toter）余额口径改正 + 「全员失败」文案不再自相矛盾。

### 1. 余额：只有 `permanentQuota` 可信

同一次真读，5 个账号的上游报文：

| 账号 | `quota` | `permanentQuota` | `dailyQuota` |
|---|---|---|---|
| 2797… | 0 | 0 | 0 |
| 3859… | 1600 | **0** | 1600 |
| 5366… | 1639 | **39** | 1600 |
| 3952… | 1448 | **48** | 1400 |
| 3836… | 1046 | **46** | 1000 |

`quota === permanentQuota + dailyQuota` 对每个号逐字成立 —— 说明 `quota` 不是实时余额，
是拿两个字段**现算出来的和**。而 `dailyQuota` 只在网页端登录时才刷新（用户原话：
「那个剩余已领取额度它一直是不变的，除非我自己在网站上登上那个账号」），
⇒ `quota` 跟着虚高：面板显示 1639，实际只剩 39。

与「最低 50 余额才能调一次」互相印证：四个号是 39 / 48 / 46 / 0 —— **全部低于 50**，
所以真测全部报额度用尽；而 `quota` 那列会让人以为明明有额度。

改动（`lib/toter-credits.js`）：
- `total` = `permanentQuota`（真实剩余），面板主数字与「额度用尽」判定都看它；
- `permanent` 留 0、`daily` 承载同一个值 ⇒ 只拆出**一个**桶
  （两个都填会显示成「每日 + 永久」两份，正是用户报的错形态）；
- `bucketKind: 'left'` ⇒ 前端标签写「剩余」，不再叫「每日」或「永久」；
  到期时刻取**今天 24:00**（用户要求：「把它改成剩余额度的可用日期就是今日的吧」）；
- `upstreamQuota` 保留上游 `quota`，仅供排障对照，不当余额用。

`buildAccountBalanceRecord` 增加对 `bucketKind` 的识别（只认 `'left'`，其余回落原判据）；
`zhishu.html` 的 `BUCKET_KIND` 补 `left:'剩余'`。

⚠️ 回退条件已写进代码注释：哪天上游把 `dailyQuota` 改成实时剩余
（判据：`quota - permanentQuota` 与网页端「今日剩余」一致），
就改回 `total = quota`、`daily = max(0, quota - permanent)` 并删掉 `bucketKind`。

### 2. 「可用账号共 5 个」自相矛盾

原文案：`额度用尽；本轮试过 5 个，可用账号共 5 个` —— 五个都失败了还说「可用 5 个」。
那个数字其实是**候选数**（`slots.length`），不是可用数。

改为：`额度用尽；本轮试过 5 个，候选账号共 5 个，可用 0 个`。
`toter-adapter.js` 与 `xlh-adapter.js` 同改（同一形态的文案）。
⚠️ `所有账号` 四字仍然逐字保留 —— 聚合层的 `saysAllAccountsUnavailable()`
靠它判渠道级冷却，改掉会让每轮重撞失败候选。

### 测试
- 新增 `toter-balance-left.mjs`：钉住「剩余 = permanentQuota / 单桶 / 标签剩余 /
  0 值不被虚高」，并检查前端 `BUCKET_KIND` 与后端 `bucketKind` 两处都在。
- `account-state-labels.mjs` 第 6、7 组按新口径重写（原断言是旧的 `quota` 口径）。
- `toter-slot-order.mjs` 补断言：全员失败时必须出现「可用 0 个」。

`regress.sh` 全部通过，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`。

⚠️ 后端 `.js` 改动需要重启 DSH App 才生效；`/ui` 页面刷新即可。

## 1.7.72 — 2026-12-04

删掉 1.5.0 下线「Token 用量」侧栏页时留下的面板本体：**29 个顶层声明 / 1,115 行**，
连同它养着的 516 行 CSS。

### 差点又翻车
第一版按**连续区间**整块删（L2385–L3719）。`node --check` 通过、胶囊闸门也通过 ——
但那一区间往下紧挨着 credits / quota 格式化函数，`providerLabel` 就在里面。
它是活的：`apply` 里把它作为 prop 传给 `conversation.input.right` 的 inject。

之所以闸门没拦住：宿主的 `inject` 回调是**惰性**的 —— 注册时不执行，真要渲染才执行。
删掉声明后 `apply` 照样跑完、槽位照样注册，直到用户打开界面才炸。

⇒ 顺手把 `capsule-slot.mjs` 加了一条：**真的调一次每个已注册的 inject 回调**，
抛错直接红。拿那个坏样本验过，现在会报
`inject 回调抛错 [conversation.input.right] -> providerLabel is not defined`。

### 正确的做法：按声明判定，不按区间
新增 `tools/verify/dead-js-decls.mjs`：
- 用 acorn 解析 STYLES 之后的 JS 区（末尾 factory 收尾要先截掉，否则
  `'return' outside of function`）；
- 以 `apply` / `inject` / `name` 为根做可达性 BFS；
- ⚠️ 这三个导出声明在 STYLES **之前**（`__export(client_exports, {...})`），
  落在解析区间外，必须显式补成根，否则 `apply` 自己会被判成死声明。

判出来正好是账本那一串：`TokenLedgerPanel`（931 行）+ 28 个辅助
（`historyHeatmapCells` / `tokenSummaryTooltip` / `buildAccountNameMap` /
`downloadCsv` / `csvCell` / `formatTokenCount2` / `accountLabel` …），
`providerLabel` 与 quota 系列全部保留。

### 结果
- `lib/client/jet-hub.js`：6,923 行 / 377,269 B → 5,384 行 / 287,463 B
- 累计（从 1.7.69 起）：8,805 行 / 632,369 B → 5,384 行 / 287,463 B（**-39% 行 / -55% 字节**）
- `regress.sh` 51 项全绿，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`
- 两道门禁基线都归零：`dead-css-rules.mjs` = 0、`dead-js-decls.mjs` = 0

## 1.7.71 — 2026-12-04

删掉客户端 bundle 里 2,195 行**永远不会命中**的 CSS。

### 怎么判定「死 CSS」
一条规则的选择器里，只要有一个 `.dim-jh-*` 类名在 **JS 区零引用**，
这条规则就永远匹配不到元素 —— 因为类名只能由本插件的 JS 写进 `className`。

三条佐证：
1. 全仓没有 `classList.add`，也没有 `` `dim-jh-` + x `` 这类拼接 —— 类名是静态字面量；
2. 同一批类名在 v1.0.0 的 JS 里**确实存在**（如 `className: "dim-jh-rail"`），
   是 v1.1.0「删客户端 bundle 死代码（-12346 行）」时把 JS 删了、CSS 留了下来；
3. 用全仓搜索交叉核对，244 个零引用类名里只有 3 个在别处出现过，
   且都只是注释里提到名字，没有真实使用。

### 删掉的
| 位置 | 内容 |
|---|---|
| 左侧 rail 导航 | `.dim-jh-page` / `-panelHost` / `-layout` / `-rail*` / `-provider*` 整套 |
| Token 账本 | `.dim-jh-ledger*`（113 行规则，`TokenLedgerPanel` 本身也是死的，见下） |
| 网关卡片 | `.dim-jh-gatewayCard*` |
| 其它 | 无主的 `.dim-jh-modelId` / `-badgeBtn` / `-iconBtn` 等 |

结果：`STYLES` 384 个类名 → 138 个；**零引用类名 244 → 0**。

### 两次返工，都记在这里
1. **第一版逐字符 splice**：删完把 18 行粘成一串（`}.dim-jh-btn{...}/* 注释 */`）。
2. **第二版按整行删**：块的前导注释里常有不成对的大括号（`{...}` 写在说明里很常见），
   删行会连带把真实括号删掉 —— 实测 CSS 变成 349 个 `{` / 346 个 `}`。

最终改成**按规则树拼接**：解析器保证 `blocks[i].end === blocks[i+1].start`（相邻块无缝），
直接拼「保留块 + 尾部」，所以括号严格守恒。写回前强制自检，不守恒就拒绝写。

### 新增闸门
- `tools/verify/dead-css-rules.mjs`：规则树分析 + `--apply` 自动删；已接进 `regress.sh`，
  基线 **dead=0**，以后再长出死 CSS 直接红。
- `tools/verify/dead-css-classes.mjs`：类名级的零引用名单（辅助排查用，未进门禁）。
- `tools/verify/capsule-slot.mjs`（1.7.70 加的）：真实跑 `apply(ctx)`，钉住胶囊槽位。

### 结果
- `lib/client/jet-hub.js`：8,710 行 → 6,923 行（-1,787）；538,747 B → 377,269 B
- `regress.sh` 50 项全绿，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`

### 还剩一块没动
`TokenLedgerPanel` 及其 31 个辅助函数仍在文件里（约 1,335 行）——
它在 1.5.0 就随侧栏标签页一起下线了，现在没有任何槽位注册它。
已在副本上试删：`node --check` 通过、胶囊闸门通过、无悬空引用。
但它同时养活着 `.dim-jh-ledger*` 那 113 行 CSS，删掉后 CSS 门禁会要求再跑一次。
**本次未动，等确认。**

## 1.7.70 — 2026-12-04

删掉客户端 bundle 里 27 个 base64 图标常量，并补上「胶囊存在性」闸门。

### 为什么之前那版被回滚
第一版把整块「1.5.0 下线侧栏账本页」的遗留代码一起删了（1333 行），
其中 `provider-icons.js` 段的 `PROVIDER_ICONS` 仍被
`PROVIDERS` 里的 `icon: PROVIDER_ICONS[d.id]` 索引 —— 删了常量、留下索引，
模块顶层构造 `PROVIDERS` 时抛 `ReferenceError`，`factory` 跑不到底。

真机上表现为**胶囊和展开面板一起消失**：`apply()` 第一行是
`ctx.effect(() => installJetHubStyles(), ...)`，它一旦抛错，
`ctx.effect` 会静默跳过后面**全部**代码 —— 包括挂胶囊的
`ctx.slots.inject("conversation.input.right", ...)`。

⚠️ 而 `load-client.mjs` 当时照样报 `RESULT: OK` —— 它只验证 factory 能求值，
而回滚后那份是「能求值」的版本，所以这个缺口当时没被测试挡住。

### 这次的做法
- 删 27 个 `*_ICON` 常量 + `PROVIDER_ICONS`（89,546 字节）
- **同时**删掉 `PROVIDERS` 里那行 `icon: PROVIDER_ICONS[d.id]`
  —— 删常量必须连索引一起删，否则就是上面那个 `ReferenceError`
- `PROVIDERS` / `providerLabel` 保留：`providerLabel` 作为 prop 传给
  `conversation.input.right` 的 inject（`providerLabel,` 简写）
- `formatTokenCount2` 保留：仍被账本历史区使用

### 新增闸门 tools/verify/capsule-slot.mjs
真实执行 `apply(ctx)` 并断言四件事：
1. `apply` 不抛错；
2. 样式注入（`install styles` 那个 effect）不得抛错 —— 它会吞掉后续全部注册；
3. `conversation.input.right` 槽位必须被 `inject` 且 `register` 了组件函数；
4. `sidebar.panellist` 侧栏入口也必须在。

另加两条「残留引用」检查：`PROVIDER_ICONS` / `PROVIDERS` 删了却还有人索引时直接红。

已接入 `regress.sh` 第 4 段。用坏样本验过会红：
只删图标常量而不删索引 → `PROVIDER_ICONS is not defined`，被拦下。

### 结果
- `lib/client/jet-hub.js`：8805 行 / 632,369 B → 8710 行 / 538,747 B（-93,622 B）
- `regress.sh` 49 项全绿，`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`
- ⚠️ `.dim-jh-providerIcon.*` 那套 CSS 背景规则同样没有 JS 消费（全仓零
  `className` 引用），**本次未动** —— 另案。

## 1.7.69 — 2026-12-04

第 3 项：把各适配器里**逐字重复**的四个方法收敛到一个公共基类（用户点名先做）。

### 实测规模
27 个渠道适配器里 **25 个**把同一批方法各抄了一份，合计 **71 份**：

| 方法 | 重复份数 | 方法体 |
|---|---|---|
| `providerInfo` | 17 | 取 `this.product.id` / `displayName` |
| `prepareCall` | 20 | `resolveModel(...)` + `stream(options)` |
| `resolveModel` | 17 | `return this.catalog.resolveModel(...)` |
| `listModels` | 17 | `return this.catalog.listModels(...)` |

判据没错，错在**份数**：任何一次改动都要改十几处，漏一处不报错，
只让那一个渠道的行为跟其余渠道悄悄不一样 —— 本仓库「同一语义两套判据，
必有一处是错的」的 71 副本版本。

### 做法
新增 `lib/catalog-adapter.js` 的 `CatalogBackedAdapter extends LlmAdapter`，
提供上述四个方法；25 个适配器改为 `extends CatalogBackedAdapter`，删掉自己的副本。

⚠️ **只删逐字相同的那份**，名字相同但有自己逻辑的一律保留在原文件里：
`aggregate` 的 `resolveModel` 要先判中止、`qoder` 要先拉远端目录、
`officeace`/`opencode`/`qiniu` 的 `listModels` 走 `this.skeletonCatalog`、
`zcode` 有凭据门控、`codely` 调的是 `CODERLY.id` 常量、`llm` 的 `prepareCall`
带自己的注释与语义 —— 它们由子类覆盖，不抽走。

⚠️ **为什么是基类而不是 mixin / `Object.assign(prototype)`**：后两者也能省行，
但会让「这个方法从哪来」在源码里看不见（IDE 跳转、`grep` 全部失效），
而本仓库排障正是靠 `grep` 定位。基类在两侧都留痕迹。

### 顺带
`LlmAdapter` 的导入在 23 个文件里已无人使用，逐条摘掉；
`officeace` 那条只剩它一个的整条 import 直接删掉。

### 用例
新增 `tools/verify/adapter-base-class.mjs`（4 段）：基类确实是 `LlmAdapter` 子类
且四个方法都在原型上；四个方法**实际行为**逐项验证（空串回落 `product.id`、
`signal` 原样透传、`prepareCall.stream` 转发给 `this.stream`）；
**花括号配对 + 去空白比对**检查各家不得再把共享实现抄回去（用正则拍行会把
`codely`/`llm` 的**非重复**版本误判成重复，故不用正则）；继承面数量对得上。

`regress.sh` 46 项全绿，`apply 行为指纹` 仍为 `cbc27f6b3ecaad31`，
死代码 `0 文件 / 0 行`。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.68 — 2026-12-04

修「签到了还被判余额不足、且封到当晚」。用户报障原话：

> 「明明今日都已经领取积分了，但是它全部渠道还显示余额不足，而且延续到今天晚，
>   他从哪里获得的这个信息？…它获得显示余额不足，应该是今日这个账号的模型报余额不足，
>   它应该才显示才对。但是今天我都没用它，而且它已经领了新的积分了。」

### 诊断（实盘数据）
5 个肖恩账号上游余额 **1639 / 1448 / 1046 / 1600 / 1000**，`hasSignedInToday` 全为
`true`；而 `state.json` 的 `modelRateLimits` 里每个号都挂着
`deepseek-v4.1-flash → 12-05 00:00`（**仍有效**）。

⇒ 信息源就是这张表：它同时被**面板状态**（显示「余额不足」）和
**选号**（`candidateAccounts` 按它过滤）使用，所以一挂就整个渠道不能用。

### 根因（不是上次修复的漏洞，是冻结时长假设错了）
额度类冻结的解禁时刻写的是 `nextUtc8DayStartMs()`（次日 00:00）。但肖恩的每日额度
**是签到发放的** —— 一签到额度立刻回来，那条「到次日零点」的冻结**不会自己消失**
⇒ 账号被平白封到当晚。实测 01:20 冻结被写成 `12-05 00:00`，正好是「延续到今天晚」。

### 改动
1. `isUtc8DayStart(ms)` **唯一实现**移到 `model-queue.js`（紧挨着写入端
   `nextUtc8DayStartMs`）。`ui-shape.js` 改为从那里引入，删掉本地副本 ——
   否则会出现「文案按额度类处理、清理按限流处理」的自相矛盾。
2. `readAccountBalance` 读到**真实余额且 > 0** 时，清掉该账号**额度类**冻结
   （`clearModelRateLimits(id, 仅零点解禁的那些模型)`）。
   - 只清额度类：真 429 限流（`now + 1h`）必须留着，否则会反复撞墙。
   - 余额 > 0 但仍不够一次调用（肖恩最低 50）时**也清** —— 下一次真实调用会重新冻结，
     这样面板状态与「模型真的报余额不足」一致（正是用户要求的语义）。
   - 清理失败不影响读数（fire-and-forget + 吞错）。
   面板打开 / overview / 领取成功后都会触发 `refreshAccountBalance` ⇒ 自然自愈。

### 用例
新增 `tools/verify/quota-freeze-selfheal.mjs`（3 段：零点判据与写入端同源 /
余额恢复只清额度类 / 文案与清理共用同一判据）。`regress.sh` 45 项全绿，
`apply 行为指纹` 仍为 `cbc27f6b3ecaad31`。

**注意**：后端 `.js` 改动需重启 DSH App 生效；重启后首次刷新面板即会清掉那批
错误的冻结（因为那一次就会真读余额）。


## 1.7.67 — 2026-12-03

两处「同一判据抄了多份」收敛成一份（用户点名先做这两项）。行为零变化
（`apply 行为指纹` 仍是 `cbc27f6b3ecaad31`，44 项回归全绿）。

### 一、`parseCredential` 七合一
`accio / buddy / cline / lobsterai / loomy / qoder / trae` 七份 `*-auth.js`
各自内联了**逐字节相同**的 `parseCredential()`（去空白后分组只有 1 组、7 个成员）。
判据是「必须解析成对象、且 `access_token` 是非空字符串」—— 要改时七处都得改。

⇒ 新增 `lib/auth-credential.js`，七家改成 `import { parseCredential }`。

⚠️ **`service.js` 的同名函数刻意保留、不合并**：它只做 `JSON.parse`
（codearts 的凭据形状不需要 `access_token`）。把强判据抬过去会让 codearts
的凭据被判无效。两个判据各自正确，不是重复。

### 二、`index.js` 的「各账号余额求和」三合一
`extras.readChannelBalance`、`/channels` 的渠道 `pts`、`/overview` 的 `acctSumOf`
原本各写了一遍「遍历账号 → `balanceOfAccount` → `sum += pts`」，其中两份逐字相同。

⇒ 抽出 `sumAccountPts(provider, entries?)`，三处共用。`entries` 可选是为了让
`/channels` 复用它手里那份账号数组（那数组还要用于统计与渲染，再查一次池是浪费）。

⚠️ 口径改动的风险是**静默的**：三处里漏改一处不会报错，只会让两个界面上的
数字悄悄不一致 —— 这正是本次收敛要消灭的形态。

### 用例
新增 `tools/verify/shared-helpers.mjs`（3 段）：`parseCredential` 语义 6 格、
七家不许再内联 / `service.js` 弱判据必须保留、`sumAccountPts` 单实现且
`sum += pts` 只许出现在它体内一次（按**代码行**统计，注释不算）。已接入 `regress.sh`。

顺带修了 `fixer-kimi-regress.mjs`：它把 `overview` 方法体抽出来在 VM 里跑，
现在该方法依赖注入的 `sumAccountPts`，故补了同一个替身。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.66 — 2026-12-03

清理 4 处**零引用**声明（用户问「有没有没用的代码」）。死代码扫描从
`4 个文件 / 38 行` 降到 **`0 个文件 / 0 行`**。

| 文件 | 被删的声明 | 为什么它是死的 |
|---|---|---|
| `magicrew-auth.js` | `magicrewPhoneOf()`（13 行） | 「手机号 + 密码」登录路径**已下线**（本文件 `login` 的注释③），它是那条路唯一的消费者 |
| `qoder-adapter.js` | `isQuotaExceededError()`（12 行） | 额度归类实际由 `classifyQoderFailure(code, text)` 承担；这个本地副本**零调用者**，本身就是它注释里警告的「同一判据两套实现」 |
| `toter-adapter.js` | `parseToterSlotCredential()`（12 行） | 推理走 `slot.credential`（池已解析），该函数无人调用（小力孩的同名副本早已删过） |
| `sync-service.js` | `EMPTY_CATALOG`（1 行常量） | 文案已由 `emptyCatalogReason()` 按真实成因生成，这个常量只剩注释里提了一次 |

顺带修正 4 处**指向已删函数的文档引用**（`{@link isQuotaExceededError}` 等），
改成指向真正承担该判据的 `classifyQoderFailure`，避免文档链接悬空。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.65 — 2026-12-03

修一个「标题和结论自相矛盾」的展示错误。用户原话：

> 「它怎么显示额度用尽，然后后面还跟着一个模型名称啊？你这对吗？」

### 错在哪
上一版为了满足 2026-11-30 那条要求（「限流要写清是哪个模型」），把
`modelRateLimits` 里的模型名一律拼在 badge 后面。但那张表承载**两种成因**：

| 成因 | 作用范围 | 拼模型名？ |
|---|---|---|
| 额度/余额不足 | **账号级**（所有模型都调不动） | ❌ 会读成「只有这个模型用尽了」 |
| 上游限流 | **模型级** | ✅ 2026-11-30 要的就是这个 |

⇒ 现在只对**真限流**拼模型名。额度不足只给账号级结论：

- badge：余额为 0 ⇒「额度用尽」；余额 > 0 但不够再调一次 ⇒「余额不足」
- 详情：一行「全部模型 · 恢复 <时刻>」（不再逐个模型列）
- tooltip：明说「不是限流，所有模型都调不动」

后端文案同步：`QUOTA_EMPTY` 的第二档从「该模型的额度已用完」改成
「余额不足（不是限流）：剩余额度不足以再调一次，到点或充值后恢复」——
实测小力孩 `123293 / 5000000`（已用 487 万），说「该模型用完了」是错的。

### 用例
`account-state-labels.mjs` 的断言从「要说清是该模型」改为「余额还有时应说余额不足」，
`regress.sh` 43 项全绿；同时用 `node --check` 逐块校验了 `zhishu.html` 的 10 个内联脚本。

**注意**：前端（`/ui` 每次请求读盘）**刷新即生效**；后端 `.js` 改动需重启 DSH App。


## 1.7.64 — 2026-12-03

两条文案修正（承接 1.7.63），都是用户对照实盘数据抓出来的：

> 「插件里面显示就是永久额度加上领取额度，然而永久额度其实就是剩下真实余额，
>   但是它却加上了今日领取额度，但是今日领取额度明明都用完了」
> 「它那个模型限流怎么还存在？我都说这个渠道没有模型限流，是因为额度用完了…
>   还有小力孩的，他是余额，那个 token 额度不足了，他也不是限流了。」

### 一、肖恩「今日额度」按**剩余**推导，忽略上游的自相矛盾
实抓上游 `/api/auth/me` 原始报文（2026-12-03 19:20，5 个号）：

| 账号 | quota | permanentQuota | dailyQuota | quota==permanent+daily |
|---|---|---|---|---|
| 536669356 | 39 | 39 | 0 | ✓ |
| 3952535489 | 48 | 48 | 0 | ✓ |
| 3836165800 | 46 | 46 | 0 | ✓ |
| 385986848 | 0 | 0 | 0 | ✓ |
| 2797400592 | 0 | 0 | 0 | ✓ |

⇒ `dailyQuota` 确实是**今日剩余**。但上游会在「今日额度已烧完」之后**仍返回旧的发放额**
（用户看到的就是「永久 39 + 今日 1200」）。1.7.63 已改成
`daily = max(0, quota - permanentQuota)` —— 与正常报文逐号相等，异常报文下自动归零。

### 二、状态文案区分「账户没余额」与「这个模型的额度用完了」
`accountStateOf` 现在接受第三个可选参数 `pts`（该账号当前余额），只影响**文案**：

| 情形 | 文案 |
|---|---|
| 余额 ≤ 0 | 「余额为 0：额度已用尽（不是限流），重置或充值后恢复」 |
| 余额 > 0 | 「该模型的额度已用完（不是限流），余额不足以再调一次，到点自动恢复」 |

修的是实测矛盾：小力孩面板显示 12 万 Token，文案却写「额度已用尽」—— 自相矛盾。
`shapeAccount` 改为先算 `pts` 再推状态（只调了一次实现，没有两套判据）。

### 三、前端不再把 `warn` 一律写成「限流」
`lib/ui/zhishu.html` 的 `ST_META` 把 `warn` 统一渲染成「限流」—— 后端 1.7.63
已经分好档了，前端却又合回去了，用户照样看到「模型限流」。
⇒ 按 `reason.code` 分档：

| 码 | badge | 详情标题 |
|---|---|---|
| `QUOTA_EMPTY` / `BALANCE_EMPTY` | 额度用尽 | 额度详情 |
| `RATE_LIMITED_429` | 限流 | 限流详情 |
| 其它 | 需注意 | 限流详情 |

badge 的 tooltip 与领取回执里的「限流跳过」也一并改掉。
⚠️ `/ui` 是**每次请求读盘**（`server.js` 的 `readFileSync`）⇒ 这条**刷新即生效，不用重启**。

### 用例
`account-state-labels.mjs` 增补「余额 > 0 时不得谎称余额为 0」与
「余额 = 0 才说余额为 0」两格，`regress.sh` 43 项全绿。

### 实盘核对（改后，1.7.63 运行中）
`/dsh/channels` 与上游逐号一致，且 `RATE_LIMITED_429` 已消失、改为 `QUOTA_EMPTY`：

| 账号 | 面板 pts | 上游 quota |
|---|---|---|
| 536669356 | 39 | 39 |
| 3952535489 | 48 | 48 |
| 3836165800 | 46 | 46 |
| 385986848 | 0 | 0 |
| 2797400592 | 0 | 0 |

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.63 — 2026-12-03

三条「报错/状态说假话」的修复 + 肖恩今日额度口径修正。用户报障原话：

> 「他们有显示那个永久额度和今日额度，但是那个永久额度才是现在剩余的额度，
>   而那个今日额度已经被耗光了，但是它还显示在那里。」
> 「它读取到 0，它有报一个错误，但是实际上确实是 0 余额了」
> 「他们 0 余额不是限流了…是 0 余额用不了模型了。肖恩不会限流。
>   它里面的模型每调取一次，最低都要 50 余额。」

### 一、额度用尽不再冒充「429 限流」
`accountStateOf` 看到 `modelRateLimits` 有未过期条目就一律报
「上游返回 429，本小时配额已打满」。而这张表同时承载**两种冻结**：

| 种类 | 冻结到 | 原显示 |
|---|---|---|
| 额度用尽（quota） | 次日 00:00（`nextUtc8DayStartMs`） | ❌「429，本小时」 |
| 真·限流（rate） | `now + 1h` | ✅ 大致正确但文案谎称「本小时」 |

⇒ 按冻结时刻是否**恰好 UTC+8 零点**区分（正是两套写入口径的既定差异）：
额度尽 ⇒ `QUOTA_EMPTY`「余额/额度已用尽（不是限流），到点自动重置」；
限流 ⇒ `RATE_LIMITED_429`「上游限流（该模型暂时受限），到点自动恢复」。

### 二、余额为 0 不再算「账号坏了」
重测读到 0 时原标 `BALANCE_EMPTY` + `st: 'err'`，文案还先提「凭据已失效」
⇒ 用户以为要重新登录，而真实动作是**等重置 / 充值**。
⇒ 改 `QUOTA_EMPTY` + `warn`（`fix: refill`），文案先说额度用尽，
把「也可能是凭据失效」作为次可能保留（那句是给 MiniMax 那种
「401 却回形状正确的 0 信封」准备的，不能丢）。
`WARN_CODES` 集中声明哪些码只降级到 `warn`。

### 三、肖恩的「今日额度」按**剩余**算，不再按发放量
`dailyQuota` 是**今天发放了多少**，用完仍原样返回。原实现直接拿它当余额
⇒ 面板展示一笔已经不存在额度。实测口径 `quota === permanentQuota + dailyQuota`
只在「今日额度一分没用」时成立。
⇒ `fetchToterBalanceDetailed` 改为 `daily = max(0, quota - permanentQuota)`，
发放额另存 `grantedDaily`。`total` 仍取上游 `quota`（**不**重算，否则会多出已消耗额度）。
`toterExpiry` 的判据随之变成「今日剩余 > 0 才当天 24:00 到期」，语义更准。

### 用例
`tools/verify/account-state-labels.mjs`（7 段：额度尽≠限流 / 真限流仍标 429 /
0 余额是 warn / 凭据失效仍是 err / 手动停用优先 / 今日额度耗尽=0 / 剩余=quota−permanent），
已接入 `regress.sh`（43 项全绿）。

### 与本次报障无关但需登记
当场实测 `go.toter.me`（155.103.118.152:443）**TCP 连接超时**，5 个号全部
`fetch failed` ⇒ 面板显示「读余额失败」是**如实**的，不是插件缺陷；
同机 `baidu.com` 正常，故是该站点/链路当前不可达。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.62 — 2026-12-03

修肖恩（以及所有渠道）的「面板余额重启才变、平时恒定」—— 用户报障原话：
「肖恩的真实余额好像还是不能实时返回，老是重启之后才返回真实的。
正常用的话，它好像都不带变的。」

### 根因（两个缓存各自为政）

面板的账号余额读的是 `acctBal`（本地图，TTL **10 分钟**），而它的写入口
`readAccountBalance` 只在 `/channels` / overview 自己触发刷新时才跑：

1. ⇒ 余额**每 10 分钟才变一次**，正常使用时恒定不变；
2. ⇒ TTL 刚过期那一次，`refreshAccountBalance` 是 `void`（不等它完成），
   `/channels` 立刻回读 ⇒ **闪 0 一帧**（实测：第一次返回 0、第二次才恢复）。

而真正的保鲜设施（共享 `balanceCache` + 每 60 秒的后台刷新器）**面板根本没读**。

### 改动

- `balanceOfAccount(provider, entry)` 改为**优先读共享 `balanceCache`**
  （`peekStale`，后台刷新器每 60 秒对全部账号真读一次），读不到才回落 `acctBal`。
- `readAccountBalance` 读到后用新提的 `buildAccountBalanceRecord` 折算，
  并**回写共享缓存**（`DIRECT_BALANCE` 渠道除外 —— 它们不走该缓存，
  回写形状不一致的对象会污染其它消费方）。
- 桶拆分（每日池/永久池/魔搭 `dailyGrantExpiresAt`）抽成
  `buildAccountBalanceRecord` **一份实现**，两条取值路径共用 —— 否则分桶判据
  会出现两份，改一处只有一边生效。

### 用例

`tools/verify/panel-balance-fresh.mjs`（4 段：后台周期保鲜 / 刷新周期 ≤ TTL 一半 /
失败兼顶不闪空 / 共享缓存可读），已接入 `regress.sh`（42 项全绿）。

### 实盘核对（改前）

同一时刻「上游真实值」与「面板值」对照（`toter` 5 个号）：

| 账号 | 面板 | 上游真实 |
|---|---|---|
| 2797400592@qq.com | 22000 | 22000 |
| 3952535489@qq.com | 1448 | 1448 |
| 3836165800@qq.com | 1646 | 1646 |
| 536669356@qq.com | 1239 | 1239 |
| 385986848@qq.com | 1600 | 1600 |

刚重启时一致（缓存空、必真读）；**用起来之后**面板就会停在那 10 分钟图上 —— 这正是本次修的。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.61 — 2026-12-03

三件事，都是用户点名要的：**首字超时按账号轮换**、**临时故障软降级**、
**报错说清「查不到」还是「用尽」**。

### 一、首字超时：一个账号慢 ≠ 整条渠道出局
改前外层守护用的是「整条渠道 20 秒」：首个账号一旦不出字，外层直接 abort 整条流，
**第二个账号根本轮不到**（实测 `渠道内实际试过的账号: ["ch/A"]`），渠道被判死、
请求跳到下一家。用户原话：「不要一次不响应就彻底禁了，正常把它往后排就行」。

- 新增 `lib/aggregate-dispatch-context.js`：用 `AsyncLocalStorage` 把**每账号**预算
  下推到适配器内部（`bindAggregateDispatch` / `aggregateFirstTokenBudgetMs`）。
- 外层守护改为「每账号预算 × 账号上界 + slack」的**安全网**（只防适配器卡死不响应
  abort），不再替账号轮换做主。
- 六家（toter / xlh / loomy / raccoon / trae / qoder）在账号循环里捕获 `TIMEOUT`
  后**换下一个号**，全部账号都超时才向上抛。
- ⚠️ 首字超时**不写冻结**（慢 ≠ 坏）：只有 `quota` / `rate` 才记账。
- 顺带修一个自己引入的 `ReferenceError`：`perAccountBudgetMs` 在 `catch` 里不可见
  （已提到 `try` 外，与 `timedOut` 同一条纪律）。

### 二、临时故障软降级：撞过就排队尾，几分钟后自动回来
改前 503 / 超时 / 传输错误**零记忆**，重试 5 次全撞同一个首位渠道。
现在撞过临时故障的候选**仍在候选里**，只是排到队尾，`TRANSIENT_DEMOTION_TTL_MS`
（5 分钟）后自动回原位。

- 只对 `fallback` 生效；`round-robin` 的显式顺序不动。
- 不抢冷却表的活：`quota` / `auth` 这类「不会自己好」的失败仍走各自冷却。
- 全候选都降级时**保持原序**（整体抖动时重排无意义）。

### 三、报错说清是「查不到」还是「真的用尽」
`UNUSABLE` 一个哨兵被两种相反事实共用，文案却写成同一句「额度已用尽或余额查询失败」。
用户实测 qodercn 两个号各有 1017 / 600 credits，却被报「额度已用尽」，当场质疑
「它明明有额度，为什么用不了」。

- `aggregate-expiry.js` 的探针加 `lastReasonOf()` 旁表与 `markExhausted()`：
  `'no-account'`（没账号）/ `'unknown'`（查不到）/ `'exhausted'`（确认用尽）。
- `sharedPackageExpiry` 增加可选的 `reportCause`：**抛错 / 余额 null ⇒ unknown**，
  **读到报文且无可用包 ⇒ exhausted**。`clear()` 一并清旁表。
- 聚合层据归因写不同的拒绝原因（`no-account` / `balance-unknown` / `no-balance`），
  文案不再把「查不到」谎称成「用尽」。
- ⚠️ 方向刻意保守：只要有一次异常/超时就说「查不到」，宁可让用户查网络也不让他干等。

### 用例（均接入 `regress.sh`）
- `per-account-first-token.mjs`：预算下推 / 账号内轮换 / 全账号失败才换渠道 / 外层安全网 / 超时不冻结
- `transient-demotion.mjs`：只排队尾不剔除 / 自动恢复 / 全降级保序 / 不抢冷却表 / round-robin 免疫
- `unusable-reason.mjs`：确认用尽 / 查不到 / 无账号 三者分开；clear 一并清；可用时不留归因

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.60 — 2026-12-03

小力孩AI（xlh）补上「报错后冻结账号」—— 与 1.7.59 肖恩那处**完全同型**的缺口
（用户点名「修一下」）。

### 缺口
`xlh-adapter.js` 原先**一处** `updateModelRateLimit` 都没有（全仓 17 家都有）。
后果：本轮会换号，但**下一轮又从头撞那个坏号**，白等一次往返；界面上也永远
看不到「限额重置」徽章。

### 改动（判据与肖恩逐格同构，但有两处**渠道特有**的差异）
- `quota`（402 / 额度提示文案）⇒ **UTC+8 当日 24:00**。小力孩的免费额度是
  「每天 00:00 自动刷新」（见 `provider-credits.js` 该渠道的
  `claimUnavailableReason`）⇒ 必须按自然日重置，**不能**用滑动 24h。
- `rate`（429）⇒ +1 小时。
- `auth`（401）**不写** —— 这一条对小力孩**尤其重要**：它的凭据是「按需登录拿到的
  token」，401 会先 `forgetXlhToken()` 再换号重登（自愈路径）。若把 401 记成冻结，
  会把一次 token 过期放大成整池封禁（2026-10-06 事故形态）。
- `server`（5xx）**不写**：上游抖动不是这个号的错。
- 记账点覆盖**两处**：HTTP 非 2xx，以及 **200 + 额度提示文案**那条（后者不走
  `!response.ok` 分支，是最容易漏的一条）。
- 记账失败只 warn，**不得**拖垮请求。
- 全员失败的错误文案补「试过 N 个 / 本轮可用 M 个」，并**逐字保留**
  「所有账号均不可用」（聚合层 `saysAllAccountsUnavailable()` 靠它判渠道冷却）。

### 新增用例
`tools/verify/xlh-cooldown.mjs`（7 段：类别判据 / 402 当日24:00 / 429 +1h /
200+文案也记 / 401 不记 / 池不可用不拖垮 / 全员失败文案可核对），已接入 `regress.sh`。
⚠️ 该用例刻意覆盖了小力孩与肖恩的**两处差异**（token 凭据、401 自愈），
不是把肖恩用例照抄过来。

## 1.7.59 — 2026-12-03

肖恩账号调度对齐其它渠道：**从第一个号开始，报错才换，换过之后要冻结**。
（2026-12-02 用户报障，2026-12-03 澄清后重做）

### ⚠️ 先纠一处**改错**的方向
1.7.58 曾把肖恩做成「每成功一次就轮到下一个号」。用户当场否掉：
> 「我要的不是这种效果呀。我要的就是像之前一样正常的，先用默认排序的第一个账号，
>  然后用到那个账号报错之后，就换到下一个账号。而不是说每用一个账号就换一遍，
>  降缓存命中率怎么办？速度怎么办？」

该轮换已**全部回滚**（`rotationCursor` / `rotateSlots` / `noteSlotSucceeded` 删除，
对应用例删除）。选号顺序恢复为账号池给出的顺序，**不记忆上次成功**。

### 修：报错后没有冻结（用户提问挖出来的真实缺口）
> 「那个账号报错，换到下一个账号之后，应该会有冻结时间吧？」

实测确认：肖恩原本**一处** `updateModelRateLimit` 都没有，而全仓有 17 个适配器都写了它。
后果：本轮会换号，但**下一轮又从头撞那个坏号**，白等一次往返；界面上也永远
看不到「限额重置」徽章。

- 新增 `recordsToterRateLimit()` / `toterCooldownResetAtMs()`（导出，便于用例直测）：
  - `quota`（402 / 额度广告）⇒ **UTC+8 当日 24:00**（`dailyQuota` 按自然日重置，
    不用滑动 24h —— 那正是 loomy 在 Gitee IKL80H 记录过的缺陷形态）
  - `rate`（429）⇒ 撞墙时刻 + 1 小时（与 trae soft-rate 同档）
  - `auth` **不写**（认证失败是全池事故，2026-10-06 有过把授权故障放大成整池封禁的先例）
  - `server` **不写**（5xx 是上游抖动，不是这个号的错）
- `markCurrentAccount(slot, kind)` 在**两处**失败路径记账：HTTP 非 2xx，以及
  **额度广告（200 + 开卡文案）**那条 —— 后者是最容易漏的一条，因为它是 200，
  不走 `!response.ok` 分支。用户遇到的正是它。
- 记账失败（池没实现该方法 / 抛错）只记 warn，**不得拖垮请求**。

### 新增用例
`tools/verify/toter-slot-order.mjs`（默认从第一个号 / 报错才换 / 传输失败换 /
广告换 / 全坏可核对）与 `tools/verify/toter-cooldown.mjs`（402 当日24:00 /
429 +1h / 广告也记 / auth 不记 / 池不可用不拖垮），均已接入 `regress.sh`。

### 已知同类缺口（**本次未动**）
`xlh-adapter.js` 同样**一处** `updateModelRateLimit` 都没有，症状与肖恩一致。
用户本次只点名肖恩，故不擅自扩大范围。

## 1.7.58 — 2026-12-03

修肖恩AI（toter）三件事（2026-12-02 用户报障：积分刷不出真值、账号不轮换、
额度广告被当成正常回答）。

### 1. 积分一直是旧的，要重启才刷出来
`totterExpiry` 是全仓**唯一**一个不接共享余额缓存的折算原语 —— 它每次都直接
重登上游拿余额，而面板读的是 120 秒缓存 ⇒ 两边读的不是同一份数据。
- 改成照 buddy/trae/loomy 的写法接 `fetchBalanceWithCache`（`cachedBalance` 由
  `createExpiryProbe` 提供），面板与折算从此读同一份。
- `provider-expiry.js` 的 toter 条目补上 `context.cachedBalance` 透传。
- 不新增任何 TTL 常量，沿用既有 `EXPIRY_CACHE_TTL_MS`。

### 2. 账号不轮换，一直锁死第一个号
`stream()` 每轮都从 `slots[0]` 开始，而 slots 就是账号池手动顺序 ⇒ 第一个号没坏
就永远是它，另外三个号每天领的额度用不完作废（今日实测：1 号攒到 21048 永久积分，
2/3/4 号的每日额度白扔）。
- 新增 `rotationCursor` + `rotateSlots()`：成功一次后，下一轮从**它的下一个**开始
  （环形）。游标里的号本轮不在列表（删了/停用/该模型限流）⇒ 清游标、退回原序。
- 只重排、不增删：账号集合仍由账号池决定，不新增第二个「谁可用」判据。

### 3. 额度广告被当成正常回答透出去，任务直接结束
上游额度耗尽时回 **HTTP 200 + 一段开卡广告**，旧嗅探其实**能**命中（第 44 字），
但同一套话术改几个字就漏判。
- `quota-notice.js` 新增结构化判据 `QUOTA_NOTICE_AD_PATTERNS`：
  「标价 N 额度/次」「只剩 N 额度」「周卡/月卡…减 N」，**独立于域名**判定
  （广告的计费提示在开头、购买链接在末尾，嗅探窗口只有 120 字，等不到域名）。
- **收紧**原「域名 + 额度词 + 推销词」组合：推销词现在要求**至少两个**。
  单个会误杀「go.toter.me 是聚合站，额度用完要签到」这种正常讨论。
- 报错文案补充可核对信息：「所有账号均不可用（额度用尽；本轮试过 4 个，
  可用账号共 4 个）」。⚠️ 保留「所有账号」四字 —— 聚合层
  `saysAllAccountsUnavailable()` 靠它判渠道级冷却，改掉会让每轮重撞失败候选。

### 新增用例
`tools/verify/toter-rotation.mjs`（轮换）、`toter-cache.mjs`（共享读数）、
`quota-notice-ad.mjs`（广告识别，含 7 条**不误杀**反向守卫），均已接入 `regress.sh`。

## 1.7.57 — 2026-12-02

修「候选全空时的报错说假话」（2026-12-02 用户报障：链路自己停了，报错把他引去查账号和开关）。

### 根因
`prepareCall` 在候选全空时靠 `isTargetCooldownEvery` **反推**原因，而该判据要求
**全部**成员落在**同一张**冷却表里。实测那次 7 个成员同时出局，原因却是**混的**：
1 个首字超时、1 个零输出、4 个上游限流/额度、1 个账号为空 ⇒ 没有一张表覆盖全员
⇒ 三个专门文案全部落空 ⇒ 掉到最后那条通用文案「渠道被关闭、模型被关、所有渠道
都无可用账号、或未参与轮换」——**四种原因一个都不对**。

### 改动
- `candidatesFor` 剔除候选时**当场**把原因记进 `rejectedWhy`（渠道关闭 / 零输出冷却 /
  首字超时冷却 / 失败冷却+解禁时刻 / 无余额 / 无可用账号），随结果返回。
- `prepareCall` 改成按记账**逐条说真话**：
  - 全员临时冷却 ⇒ 报「候选全部处于临时冷却，最快约 N 分钟后自动恢复」，
    错误码 `RATE_LIMIT`，并明确写出「不必重新登录或改开关」；
  - 原因混合 ⇒ 逐条列出「谁、因为什么、什么时候恢复」，不再给四种可能让用户挨个排查；
  - 真的没账号 ⇒ 保持原文案，不误报成冷却。
- 候选全空时**落一条 warn 日志**（这类剔除原先零日志，只能靠肉眼反推）。
- 新增用例 `tools/verify/mixed-reject-reasons.mjs`（三个方向：全员临时冷却 / 混合逐条 /
  真不可用不误报），已接入 `regress.sh`。

### 说明
未改任何冷却时长与派发顺序：本次只让报错与日志说出真相。

## 1.7.56 — 2026-12-02

依照 `BUG审查清单-2026-12-02.md`，由三人团队并行修复（腾讯 Kimi / 魔塔 GLM-5.2 / lead）。

### 高危
- **H1** 肖恩签到失败被误判成「已签到」：改成只在明确错误码或整句成功文案判 already，其余含「已签/已领」的失败报文归 failed（会重试、如实告知）。
- **H2** 封号账号面板显示绿灯：`accountStateOf` 改用真实字段 `policyBlockedAtMs` + `policyBlockedMessage`。
- **H3** HTTP 桥重置按钮对封号账号无效：`accountReset` 追加清封禁 + 清限流字段，对齐 RPC 版语义。

### 中危
- **M1** 不合规 index 的工具分片无法合并：新增 `rawIndex → wireIndex` 稳定映射，同一调用的多个分片复用同一 wireIndex。
- **M2** SSE 最后一帧无换行被丢弃：循环结束后 flush 残留 buffer；同时修掉前任引入的两个回归（重复 buffer 追加、handleDataLine 块级作用域）。
- **M3** 网关 Chat 端 developer 角色漏过风控指纹改写：developer 分支与 system 分支同源。
- **M4** 网关 Chat 流式丢工具参数权威值：block-end 用 `block.arguments` 覆盖 deltas 累加，空参补 `'{}'`。
- **M5** 小力孩缺首块正文额度文案嗅探：照搬肖恩 sniff 缓冲，命中即换号。
- **M6** 自动签到 `unretryableSlots` 从不落盘：save 序列化补该字段。
- **M8** 网关目录缓存槽跨调用方泄漏：每次调用重置 `slot.providers` / `slot.onError`。
- **M10** overview 冻结渠道账号计数与 total 矛盾：冻结渠道六项计数清零。
- **低危A** reasoning 双字段空串屏蔽：取第一个 trim 后非空串。
- **低危B** `data.error` 字符串形态退化成 unknown error：兼容字符串。
- **低危C** 网关流式 catch 补 `normalizeUpstreamFailure` + `withSuggestion`（模型不存在翻 404）。
- **低危D** `setAutoCheckin` intlWebSession 分支提前 return 吞掉同批次的 times/jitterMinutes。
- **低危** `listAvailableCredentials` 漏排策略封禁账号；`expiryMarkedKeys` 在 clearModelRateLimits / sweep / removeAccount 三处同步清理。

### 验证
- 三个新增回归文件：`fixer-kimi-regress.mjs`（6 组）、`fixer-glm3-regress.mjs`（16 组）、`lead-account-pool.mjs`。
- R1（round-robin / 徽标写入三处）经核对仍在，无回归。
- 全量回归 all green，apply 行为指纹不变。

## 1.7.55 — 2026-12-02

### 修：命中排序缓存时不过滤冷却候选，「报错排后」在那条路上失效

- 现象（实测抓到）：`loomy` 记了 15 分钟冷却，第 2 轮 `targets` 里仍然出现 `loomy@-1`
  （`UNUSABLE`）—— 冷却中的渠道照样被派发。
- 根因：`#applyRankCache` 命中缓存的分支直接 `sort` 就返回，而 `rankCandidates` 的
  `expiry !== UNUSABLE` 过滤只发生在**未命中**那条路上。
- 修复：命中分支也按 `UNUSABLE` 哨兵剔除（与 `rankCandidates` 同一条判据，不新造概念）。
  用例锁住：给候选记冷却 + 让它的临期更早 + 缓存命中 ⇒ 必须仍被剔除。

### 修：`demoteOnError` 是个假开关（字段与 UI 都有，代码从不读）

- 「高级模式 · 报错排后」初版只加了字段、UI 开关和序列化，`dispatch` **从未读取**它
  ⇒ 开关开不动、关不掉，面板与行为分叉（本仓库反复修的形态）。
- 修复：三处冷却写入（失败记忆 / 零输出 / 首字超时）都真正判这个开关，
  关闭时日志也说真话（「高级模式已关闭「报错排后」⇒ 不记冷却」）。
- 用例锁住两个方向：开启 ⇒ 第二轮跳过坏渠道；关闭 ⇒ 每轮都重撞（用户自己选的）。

## 1.7.54 — 2026-12-02

### 新增：每条链路「高级模式」——稳定排序 + 成功后锁定 + 报错排后

用户要求原话：「默认按临期排序的也加一个排序时间，10 分钟刷新一次排序」「选到一个
正常可用的模型时先一直用它，默认 3 轮，除非它有情况不可以用了」「报错的模型跟之前
一样直接排到后面」「按顺序来的那个就正常，不变」。

链路展开页新增「高级模式」按钮，点开三个可调项：

| 设置 | 默认（推荐模式） | 作用 |
|---|---|---|
| 排序缓存 | **10 分钟** | 临期排序的结果缓存这么久，期间候选顺序不变。0 = 每轮重排 |
| 成功后锁定 | **3 轮** | 某个候选正常输出后，接下来 N 轮继续用它、不换模型。0 = 不锁定 |
| 报错排后 | **开** | 报错的渠道立即排到后面并冷却，不会每轮重撞 |

- **排序缓存**只缓存**先后顺序**，不缓存「此刻是否可用」：冷却、渠道关闭、账号失效
  仍然实时生效 —— 这正是「排序稳定 + 出错立刻排后」两条并存。
- **锁定**在某候选失败时立即解除，改由真正跑完这一轮的那个候选接管；`round-robin`
  不参与锁定（用户明确要求「按顺序来的那个不变」）。
- 三个字段都经 `combo-store.js` 的**同一份**归一化，HTTP 层不另写判据。

### 修：空回答判据会把「只有 block-end 没有 delta」的正常回答误判成空

`block-end` 是权威覆盖帧，带着整块正文。上游完全可能只发
`block-start + block-end(整段正文) + finish`、一个 delta 都不发。初版判据只看
delta 累积，会把这种**正常回答**判成空回答并换走候选 —— 用户的答案凭空消失。
现在要求 delta 与 block-end 两侧都为空。

### 修：`dispatch` 入口没查限流/额度冷却

限流/额度/鉴权冷却记在 `failureMemory`（键 = 渠道+模型），而 `dispatch` 入口只查了
首字超时与零输出两张表 ⇒ 直接走该入口时「刚刚报过限流的候选每轮重撞一遍」。
实测：`loomy/deepseek-v4-flash-1017` 记了 15 分钟冷却，第 2 轮仍第一个撞它。
**键是渠道+模型，不是渠道** —— 讯飞按模型限额，同渠道的另一个模型照常参与。

### 修：「可用账号均在限流中」不记渠道冷却

`/所有账号|全部账号|所有号|全部号/` 匹配不上 raccoon / loomy 的实际措辞
（`可用账号均在限流中`），账号池又查得到账号（只是限流）⇒ 判成「还有可用账号」
⇒ 冷却一条都不写。实测 `failureMemory` 为空，每轮重撞。
新增 `saysAllAccountsUnavailable()` 识别「可用账号均 / 账号均在 / 均不可用 / 均在限流」
「没有可用账号」等表述，实测第 2 轮直接跳过。

## 1.7.53 — 2026-12-01

### 修：空回答被当成成功，用户看到空白回复且后续候选一次都没试

- 现象（实测复现）：上游回 `block-start → block-end(text:'') → finish{stop}`——
  一整轮**合法但空**的回答。`emitted` 被 `block-end` 置真、`openedBlocks` 非空，
  「已吐内容不切换」与「已开块不切换」两道守卫双双放行 ⇒ 聚合直接结束，
  用户拿到**空白回复**，链路上其余候选全都没试过。
  更糟的是那个回空壳的渠道还被记进「实际选中」、round-robin 下加一次粘住计数。
- 修复：在 `finish` 帧**被 yield 之前**判「正文 / 思考 / 工具调用全为空」，
  抛 `EMPTY_RESPONSE` 并在 `catch` 里为该错误放行那两道守卫，顺位换下一候选。
- 刻意不覆盖的两种正常形态（换候选会丢内容）：
  - **只有思考没有正文**（推理模型的正常收尾）；
  - **只有工具调用没有正文**（正常完成，换掉会丢工具调用）。
- 空回答**不写**零输出 / 首字冷却：它不是「越墙」也不是「慢」，冷却会误伤。

## 1.7.52 — 2026-12-01

### 修：额度用尽被上游包装成「200 + 广告正文」，导致卡死在一个坏账号

- 现象（用户实测）：肖恩AI 余额耗尽时不回 402，而是回 **200 + 一段开卡推销文案**。
  适配器按「200 即成功」把它当模型回答透出去 ⇒ **不换号、不换渠道**，
  首字超时 / 零输出改道 / 续写改道全都不触发，用户通篇看到广告，而且那个坏号
  会一直占着首位（连冷却都不会记）。
- 修复：新增 `lib/quota-notice.js`，肖恩适配器在首块正文上做**嗅探**（最多 120 字），
  命中广告文案即抛 `QUOTA_EXCEEDED`，走既有的账号轮换。嗅探期一条帧都不放行
  （否则聚合层「已开块不得切换」的守卫会把改道挡掉）。
- 判据分两档，避免误杀：
  - **严格**（用于模型正文）：只认广告文案独有的整句（「不够扣一次」「直充本号免换」等），
    以及「站点域名 + 额度词 + 推销词」三要素同现。正常回答里说「额度已用完」不命中。
  - **宽松**（只用于已经失败的错误消息）：额度/余额用尽、quota exceeded 等都算。

### 修：小力孩额度耗尽后每轮都先撞一次

- 现象：`xlh` 两个号都额度尽（`免费模型个人每日额度已用完`），但错误被归成 `other`，
  最外层抛出的错误没有额度码 ⇒ 聚合层「所有账号都坏了 ⇒ 记 60 分钟渠道冷却」的判据
  认不出来 ⇒ **每一轮请求都先撞一次这个死渠道**，用户看到的就是「跳来跳去、白等一轮」。
- 修复：该渠道的错误消息经宽松判据识别为额度尽，抛「所有账号均不可用（quota）」，
  聚合层据此记渠道冷却，下一轮直接跳过。
- 肖恩的同一处判断也改用宽松判据（覆盖「正文嗅探」之外、额度文案出现在错误消息里的形态）。

## 1.7.51 — 2026-12-01

### 修：首字超时换走的候选没有被冷却，慢渠道每轮白等

- 现象：链路首步如果恒慢，每一轮请求都要先等满 20 秒才换下一家；8 步链最坏 140 秒
  才开始出字。首字超时只做到「本次不等」，没有任何记忆。
- 修复：首字超时且**真的切走了**（后面还有候选）时，把该目标记进独立的
  「首字超时冷却」表，3 分钟内不再首发它。落选原因与零输出冷却分开存，
  全链路都在超时冷却时的报错也单独说真话（不复用「零输出」的文案）。
- 末位候选超时**不记**冷却：无处可切，记了只会把「慢」翻成「整链不可用」。
- 派发入口 `dispatch` 也按同一判据过滤一遍（生产路径由 `prepareCall` 过滤，
  但直接调 `dispatch` 的入口只靠上游会静默漏掉）。
- 冷却时长 3 分钟，短于零输出冷却的 10 分钟：首字超时多是抖动，不是确定性故障。

### 修：首字超时的归一化边界把 `null` / `"0"` / 负数变成 1 秒

- 旧判据 `value === 0 ? 0 : Math.max(1_000, Number(value))` 下，`Number(null)` 与
  `Number("0")` 都是 `0` ⇒ 本来想「关闭」或「用默认」的请求被夹成 **1000ms**，
  整条链会变成连环超时。
- 现在 `null` / `undefined` / 空串 / 非数字 / 负数一律回默认 20 秒；只有真正的
  `0`（含字符串 `"0"`）才是关闭。
- 归一化收敛成**一份**实现（`combo-store.js` 导出，`index.js` 复用），
  不再有两处判据。

## 1.7.50 — 2026-12-01

### 新增：每条链路独立设置「首字超时」，默认 20 秒

- 候选在设定时间内没有输出首个正文/思考/工具增量，就切换下一渠道；默认 20 秒。
- 链路展开页可调 0–600 秒；0 表示关闭。设置按链路独立保存。
- 出首字后立即停止计时，不打断后续慢响应；调用方取消仍立即生效。
- 首字前的 `block-start` 暂存，超时切换时不会把旧块类型泄漏给下一候选。
- 使用超时信号与 Promise 超时双重保障，上游不响应 AbortSignal 也能按时切换。

## 1.7.49 — 2026-12-01

### 修：首屏余额补拉把模型目录覆盖成 0

- 根因：`/channels/skeleton` 不带模型目录，晚到的骨架响应覆盖完整 `/channels` 响应后，
  模型列表、模型名与开关状态一起丢失，表现为刚进页面有模型、约 2 秒后全部变 0。
- 修复：所有骨架应用入口统一走保留式合并；旧目录、模型名、开关状态不再被空骨架清掉。
- 覆盖启动骨架、启动完整目录、2 秒余额补拉三条路径；完整目录仍可正常覆盖旧目录。
- 真实浏览器验证：首屏 31 个渠道、401 个模型，骨架刷新前后模型总数不变。

## 1.7.48 — 2026-12-01

### 改：添加账号默认第一个渠道，详情默认积分页签

- 右上角加号不再默认旧 qoder id，改为总览列表第一个渠道；渠道卡上的加号仍只添加当前渠道。
- 详情状态与底部入口都从 `credits`（积分）开始，不再默认打开最后面的「用量」。

## 1.7.47 — 2026-12-01

### 改：账号添加成功通知移到屏幕正中间

- 不再贴近顶部，改为 `top: 50%` + 居中变换，减少遮挡。
- 持久通知、刷新保留、「已知晓」与打叉关闭行为不变。

## 1.7.46 — 2026-12-01

### 改：账号添加成功改为持久通知，返回插件后仍可见

- 授权时人在浏览器，短 toast 早已消失；现在成功结果保存到 localStorage，刷新/返回页面仍显示。
- 通知显示渠道与账号名，必须点「已知晓」或右上角打叉才关闭，不自动消失。
- 多条成功记录依次保留，最多 20 条；账号名按纯文本渲染，避免昵称注入。
- 普通新建、密码/Key、网页授权与手动回调成功都走同一通知入口。

## 1.7.45 — 2026-12-01

### 修：网页授权成功后明确提示「账号添加成功」

- 原轮询只比较账号数量，占位账号可能被误当完成，失败时也没有提示。
- 新增 `GET /accounts/:id/login-status`，复用旧面板 `login.poll` 的权威判定：
  只有凭据真正落库才返回成功，失败返回具体原因。
- 前端等待授权时显示状态；成功后提示账号添加成功并刷新渠道，失败明确提示原因。
- 无 accountId 的旧渠道保留账号数量兜底；等待超时也会提示。

## 1.7.44 — 2026-12-01

### 改：账号管理按总览渠道顺序分组，只显示有账号的渠道

- 渠道顺序复用总览当前排序（默认 / 积分 / 登录数），不再按账号包原始顺序平铺。
- 每个渠道显示分组标题与账号数；没有账号的渠道不显示。
- 组内账号同样按总览顺序；积分排序模式沿用总览的状态优先、积分降序规则。
- 导出与导入预览共用同一套分组规则。

## 1.7.43 — 2026-12-01

### 修：账号管理已读到账号，却误报「接口没响应」

- 根因：账号管理脚本块直接调用了另一个 `<script>` 块里的局部 `esc()`，渲染账号列表时
  抛 `ReferenceError`，又被 `trLoad` 的 Promise catch 当成接口失败。
- 修复：账号管理使用自己的 `trEsc()`；渲染异常与请求异常分开显示，不再混淆。
- 真实验证：无头浏览器加载线上 `/ui`，25 个账号全部渲染为可勾选项，控制台无异常。
- 新增 `transfer-ui.mjs`：多脚本块作用域、账号昵称 HTML 转义、导出/导入列表渲染回归。

## 1.7.42 — 2026-12-01

### 新增：设置 → 账号管理，跨手机选择性迁移账号与凭据

- 导出时按渠道账号逐条勾选，可全选/全不选；只打包所选账号及凭据，不搬模型开关、统计、日志。
- 默认写入 `/sdcard/Download/DSH-Go/accounts.json`，可自选 `/sdcard` 内路径；目标已存在时默认拒绝覆盖，勾选后才允许。
- 可设密码，用 AES-256-GCM + scrypt 加密；文件权限 `0600`，临时文件失败即清理。
- 导入先读包预览，显示渠道、凭据缺失/过期提示和本机冲突；再次勾选后才写入。
- 冲突默认跳过；选择覆盖时只替换选中冲突账号的凭据，未选账号与模型黑名单完全不动。
- 跨机使用新的 credentialRef，不复用来源手机的 ref；qoder/qodercn 的网页凭据附属 ref 一并迁移。
- 限制账号包 ≤ 8 MiB；只允许访问 `/sdcard` 等手机存储路径，并校验解析后的真实路径。
- 并发导入串行化；凭据或账号池写入失败会回滚。导入后刷新模型目录与临期候选。

入口：设置页新增「账号管理」。后端接口：`GET /account-transfer/inventory`、`POST /account-transfer/{export,preview,import}`。

测试：`account-transfer.mjs`（加密、预览、冲突跳过/覆盖、跨机 ref、坏数据、路径与回滚）及 `account-transfer-http.mjs`（真实网关鉴权与路由），已接入回归。

## 1.7.41 — 2026-12-01

### 修：续写改道支持**思考块跨渠道搬运**（顺着上一个模型的思路继续）

**用户要求**：
> 「输出了那些思考，不完整的或者完整的，他可以参考，然后接着继续接下来的行动。
> 调用了工具，他也不是继续调用下去，而是说重新再调用一次这个工具，或者说按照他的思考再继续调用工具。」

**根因**：1.7.37 的续写改道只搬正文（`text-delta`），思考块（`reasoning-delta`）被丢弃。
用户实测发现「顺着上一个模型的思考继续往下」是真实需求 —— 新模型看着上一家的思路，
能接着做判断，而不是从零开始。

**修法**：
- 收草稿时同时累积 `reasoning-delta`（思考）与 `text-delta`（正文）；
- 草稿消息改用 **OpenAI 兼容格式**：`content` 是字符串（正文），`reasoning_content` 是独立字段（思考）。
  实测网关只认这个格式（DSH ContentBlock 数组会被网关拒绝「unsupported part」）；
- 适配器收到后，`serializeMessages` 会把 `reasoning_content` 保留在 wire 消息里，
  上游（raccoon / xlh / loomy / toter / modelscope / qoder / trae 等 OpenAI 兼容端点）就能读到；
- **工具调用仍然不搬**（`tool-call` 块触发即退回原行为），与 DSH 自己的
  `BlockAssembler.interruptedBlocks()` 口径一致：「中断发生在派发之前，留一个工具调用就得伪造结果」。

**实测（真实上游，2026-12-01）**：
- xlh：2.1 秒，`finish=stop`，续写干净（无重复、无从头再来）；
- raccoon：3.6 秒，`finish=stop`，续写干净，且新思考明确说「continue from previous assistant content」。

**用例**：`continuation-failover.mjs` 新增 3 条（思考块收进草稿 / 只有思考也续写 / 工具调用块不续写），
已接入 `regress.sh`。回归 21 组全绿。

## 1.7.40 — 2026-12-01

### 修：严格手动顺序的说明文字被截断（「显示的小字节断了」）

**用户反馈**：「那个显示的小字节断了呀，你可以把它弄得精简一点，或者分行？」

**根因**：`.row .rt small` 的 CSS 是 `white-space:nowrap` + `text-overflow:ellipsis`
⇒ 文字一长就被**省略号截断**（单行不换行）。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | 说明文字**拆成两行**：「该渠道选号顺序 = 卡片序号」/「开启后临期与永久积分一视同仁」 |
| 同上 | 新增 `.row .rt small.wrap2`：去掉 `nowrap`、允许换行、去掉省略号截断（默认样式保持不变，只给需要完整显示的那一格用） |

**注意**：UI 已热加载生效，无需重启。


## 1.7.39 — 2026-12-01

### 修：严格手动顺序的提示太扎眼（黄色大字 + 错行 + 标号）

**用户反馈**：「你之前改那个严格顺序的那个提示，也太亮眼了吧？不太符合它那个背景，那个黄色的大字、小字混在一起，然后还有错行，然后还有个标号……你就正常颜色，然后写成开启后，临期永久积分一视同仁，然后就正常像你那个一样，按那个按钮后，它会弹出那个提示的那些字就行了。」

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | 删掉那块**黄色警示块**（`color:var(--warn)` 的加粗小字 + ⚠️ 标号 + 另起一行）；改成与相邻两行**同款**的一行灰色小字：「该渠道选号顺序 = 卡片序号；开启后临期积分与永久积分一视同仁」 |

**保留**：点开关后的 toast 提示（开启「临期与永久积分一视同仁，不再优先烧临期额度」／关闭「恢复『先烧快过期的临期额度』」）—— 那才是用户要的位置。

**注意**：UI 已热加载生效，无需重启。


## 1.7.38 — 2026-12-01

### 拆：小力孩AI 的 API Key 整条路移除 —— 手机号密码登录即可用

**用户要求**：
> 「那还用啥 key 呀？那直接就登录直接用了呀，还拿啥 key 呀？这不纯纯多余吗？直接登账号就可以用了呀。」

**依据（实测，真实凭据 2026-12-01）**：

| 事实 | 证据 |
|---|---|
| **登录态 token 直接可推理** | 拿 `/api/user/login` 下发的 token 当 `Bearer` 调 `/v1/chat/completions` ⇒ HTTP 200，模型真实回答「成功」 |
| **拿不到完整 apiKey** | 上游 `GET /api/user/keys` **只回前缀**（实测 `prefix: "xlh-f5997bfc4554"`）⇒ 想用 key 只能让用户去控制台手动创建 + 粘贴 |

⇒ API Key 那条路**纯属多一步**，已整条拆掉。

**改动（5 处）**：

| 文件 | 改动 |
|---|---|
| `lib/xlh-auth.js` | 凭据只存 `{username, password}`；**不再返回 / 不再写 / 不再报 `hasApiKey`**（`statusOf` 改报 `hasLogin`） |
| `lib/xlh-adapter.js` | 删除**死代码** `parseXlhSlotCredential`（只定义没调用，且体现的正是要拆的「只认 apiKey」思路）；凭据字段 `apiKey` 改名 `token`；报错文案改为「用手机号密码登录（不需要 apiKey）」 |
| `lib/index.js` | `slots()` **只用登录态 token**（不再有 apiKey 分支）；添加账号**忽略** `fields.apiKey`；贴 Key 接口对 xlh **明确拒绝**并说明「不用再贴」；添加表单**去掉 API Key 字段**（只剩账号密码） |
| `lib/xlh-product.js` | 文档订正：Bearer 是登录态 token |
| `lib/xlh-credits.js` | 注释订正（`xlhLoginToken` 的定位从「兜底」改为「唯一路径」） |

**兼容性**：旧凭据里若还存着 `apiKey`，**刻意忽略**（不读、不用、不删）⇒ 用户无需任何操作；
下次续期时落的新凭据自然就没有它了。

**新增用例**：`tools/verify/xlh-token-fallback.mjs` 加了「旧 apiKey 被忽略」与「凭据不再带 apiKey 字段」两条断言。

**回归**：21 项全绿，apply 指纹仍 `cbc27f6b3ecaad31`。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.37 — 2026-12-01

### 修：上游「收下请求却零输出」时聚合链路不换候选，用户只看到一条空回复

**用户报障**：
> 「aggregate:「combo:deepseek-4-1-flash」当前没有任何可用候选」——「它是真的全部模型都用不了吗？不应该呀。」

**根因**（两条叠加，都静默）：

1. **推理型模型把 `max_tokens` 吃光**：DeepSeek 4.1 Flash 等模型的**思考 token 与正文共用**同一个
   `max_tokens` 预算。预算不足时上游回 `finish_reason=length` + **正文零字**，适配器映射成
   `max-tokens` 终止帧。
2. **聚合对这类失败毫无反应**：`finish` 帧既不抛错（`catch` 里的失败切换永不触发），又被
   `isVisibleContent` 算作「已产出」⇒ 置 `emitted` 并 `yield` 出去、生成器 `return` ⇒
   **顺位候选一次都没试**。链路上 7 个成员其实全都活着。

**修法**：把仓库既有的 `zero-output-guard.js` 接进聚合适配器（此前**只**接进了 `auto-adapter.js`）：

- 每个候选独立累积 `probe`（`noteChunk`），终止帧处用 `isZeroOutputWallHit` 判定
  （四条同时成立：`max-tokens`、零可见输出、无 error 帧、无 aborted 帧）；
- 命中 ⇒ 抛 `EMPTY_RESPONSE` 走既有失败切换，**改道下一候选**；
- 命中 ⇒ 记**目标级冷却 10 分钟**（`noteZeroOutputHit`，与账号级 `failureMemory` 分开：
  越墙换账号无用、换目标才有用）；
- 冷却中的候选在 `availableByModel` 与最终候选序两处被剔除；
- 全链路成员都在冷却时，报错改口为「候选刚才都收下请求却零输出…冷却 10 分钟后自动恢复」，
  不再谎报「没有任何可用候选」。

**守则：`max-tokens` + **有**正文 ⇒ 仍按原样透传**（答到半截时换目标会丢内容）。

**用例**：`tools/verify/zero-output-failover.mjs`（首选空轮必须改道 / 半截不切换 /
冷却写入 / 冷却边界 / 全挂报 `EMPTY_RESPONSE`），已接入 `regress.sh`。

## 1.7.36 — 2026-12-01

### 修：小力孩「没贴 apiKey」的账号被静默剔出候选池 ⇒ 池里只剩坏号、一直报错不换号

**用户报障**：
> 「那还用啥 key 呀？那直接就登录直接用了呀，还拿啥 key 呀？这不麻烦吗？改了，修了！」
> 以及「第一个账号额度还在，却不切到第二个账号，一直报错；在插件里改顺序也没用」。

**根因**：`slots()` 里 `apiKey === ''` 就 `return undefined` ⇒ **该账号被静默剔出候选池**。
而新建账号时 apiKey 本来就是空的（`xlh-auth.ts`：「apiKey 留空，用户之后粘贴」）
⇒ 这批账号**全部隐形**：面板显示「可用」，实际永不参与派发。

**实测（真实凭据，2026-12-01）**：

| 账号 | 额度 | apiKey | 改前 | 改后 |
|---|---|---|---|---|
| 18089825150 | 500 万（满） | **空** | 被剔出池 | 登录拿 token，正常推理 |
| 18089828280 | 剩 10.5 万 | 有 | 池里只有它 ⇒ 一直报错 | 正常换号 |

⇒ 池里只有额度快用完的号 ⇒ 不换号、一直报错；**在插件里改顺序也没用**
（满额度那个号压根不在池里）。

**关键发现**：上游**登录态 token 也能推理**（实测：拿 `/api/user/login` 下发的 token
当 `Bearer` 调 `/v1/chat/completions` ⇒ HTTP 200，模型真实回答「成功」）
⇒ 用户**不需要**去网站手动贴 apiKey。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/xlh-credits.js` | 新增 `xlhLoginToken()`：按需登录拿 token（10 分钟缓存，键 = username）；`forgetXlhToken()`：401 时清缓存自愈；`clearXlhTokenCache()` 供测试 |
| `lib/index.js` | `slots()`：apiKey 有就用；**没有就用登录态 token 兜底**（登录失败才返回 `undefined`） |
| `lib/xlh-adapter.js` | 收到 401 时 `forgetXlhToken(username)` ⇒ 下次重新登录（否则坏 token 被缓存 10 分钟） |

**其它渠道复查**：**只有小力孩是特例** —— toter 的 apiKey 是登录时从 `/me` 接口自动下发的，
其余渠道（buddy/qoder/trae/loomy/lobsterai/minimax/autoclaw/astudio/magicrew…）都用
`access_token`（登录态自动有）。故本次**不搞特殊、不改其它渠道**。

**新增用例**：`tools/verify/xlh-token-fallback.mjs`（空 key 拿 token / 有缓存 / 401 自愈 / 登录失败不静默 / 空 key 不再被剔出池）

**回归**：19 项全绿，apply 指纹仍 `cbc27f6b3ecaad31`。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.35 — 2026-11-30

### 调整：首屏余额补拉从「最多 3 次」改为「只 1 次」

**用户要求**：「不用刷新 3 次吧，有一次就行，刷三次它跳来跳去的。」

重试 3 次意味着界面要重绘 3 次，观感上会跳动。改为**只补拉一次**，间隔从 1.8 秒放宽到
**2 秒**（给上游余额接口留足时间，尽量一次到位）。

一次没到就保留空态，用户可手动刷新 —— 反复重绘比显示「—」更难受。

**注意**：纯 UI 改动，已热加载生效，无需重启。


## 1.7.34 — 2026-11-30

### 修：进插件首屏各渠道积分显示「—」，点刷新才正常

**用户报障**：「每次重启或者太久不开这个插件页面，进去之后各个渠道的积分都是一条杠，但总览的总积分是对的。随便点个按钮刷新一下就正常了。」

**根因**：后端 `GET /channels` 里，每个账号的余额刷新是 **fire-and-forget**：

```js
refreshAccountBalance(d.id, entry);   // 内部 void readAccountBalance(...)，不 await
const bal = balanceOfAccount(entry);  // 紧跟着读内存缓存 ⇒ 首次必然读到空
```

⇒ 账号 `pts: 0` ⇒ 渠道级 `pts` 求和为 0 ⇒ 前端 `pts ? … : '—'` 渲染成「—」。
而总积分走 `/stats/overview`，那份有**持久化快照**兜底，所以它是对的。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | 新增 `__scheduleBalanceRetry`：首屏加载完成后，若存在「有账号但积分为 0」的渠道，延时 1.8 秒重拉 `/channels/skeleton`（轻量、不带目录），最多 3 次 |
| 同上 | 在 `bootLive` 的 `Promise.all` 完成处启动一次 |

**行为**：
- 首屏仍然秒开（不阻塞）。
- 余额读到后自动补上，**不需要用户手动点刷新**。
- 最多重试 3 次即停——有账号但积分为 0 也可能是**真的 0**（额度烧完），无限轮询会白打上游。
- 只在首屏启动一次，不挂在 `applyChannels` 里（否则重拉本身触发检查，形成自激）。

**注意**：纯 UI 改动，已热加载生效，**无需重启**。


## 1.7.33 — 2026-11-30

### 修：魔搭（modelscope）的每日积分被当成「永久」，不参与临期排序

**用户指出**：「还有魔塔的 250 积分是每天刷新的，不是永久的。」

**根因**：魔搭的 `/openapi/v1/magicubes/balance` **只给聚合标量**
（`total_balance` / `available_balance`），**没有任何时间字段** ⇒
`sharedPackageExpiry` 只能判成 `NEVER`（永不过期）⇒ 面板把 250 积分标成「永久」、
聚合把它排到**最后** ⇒ 「优先烧临期」对它完全失效。

**真实到期时刻从哪来**：`fetchModelscopeBalanceDetailed` 内部已经调了
`modelscopeDailyGrantExpiry`（读发放记录的 `expire_at`），结果放在
`balance.dailyGrantExpiresAt` ⇒ 直接取用，**不额外发请求**。

**实测（真实凭据，2026-11-30）**：
| 项 | 改前 | 改后 |
|---|---|---|
| `balance.dailyGrantExpiresAt` | （已有值，但无人用） | `1796054471000` = **2026-12-01 00:01** |
| 面板桶 | `250[perm]` | `250[daily]`，到期 2026-12-01 |
| 聚合折算 | `NEVER`（排最后） | `1796054471000`（按临期排序） |

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/aggregate-expiry.js` | `modelscopeExpiry` 改用 `balance.dailyGrantExpiresAt`：有值取该时刻；无值但有余额取当日 24:00（每日刷新这一**既定规则**的保守上界，方向是「宁可早烧」） |
| `lib/index.js` | 桶转换：魔搭单包 + 有 `dailyGrantExpiresAt` ⇒ 标成 `daily` 桶、到期时刻用真实 `expire_at` |

⚠️ 只认 `dailyGrantExpiresAt` 这一个魔搭独有字段，不动其它渠道的每日池判定。

**回归**：18 项全绿，apply 指纹仍 `cbc27f6b3ecaad31`。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.32 — 2026-11-30

### 加：严格手动顺序开关加提示（临期与永久一视同仁）

**用户要求**：「你再打开那个严格顺序的时候，加个提示，就是说打开后，临期积分和永久积分一视同仁。」

**背景**：严格手动顺序会让**档位退化为「可用/不可用」判据**（`rankBuddyAccountsByManualOrder`
只保留 `unusable` 两层），临期（`expiring`）与永久（`permanent`）**同权**。
这与「永久积分锁定」是**两个作用相反的开关**，容易误解。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | 严格手动顺序开关下方加警示小字：「⚠️ 开启后临期积分与永久积分一视同仁：不会因为「快过期」而优先烧临期额度，账号里的额度无论临期还是永久都会被用掉。」 |
| 同上 | 切换时的 toast 单独提示：开启「临期与永久积分一视同仁，不再优先烧临期额度」；关闭「恢复『先烧快过期的临期额度』」 |

**注意**：UI 已热加载生效，无需重启。


## 1.7.31 — 2026-11-30

### 加：浣熊（raccoon）的每日积分纳入临期池

**用户要求**：「肯定要把它放到临期池里呀，他这个每天 300 积分，最多只能存 7 天，最多 2100。」

**背景**：`/balance` 只回数字（`available_points` / `daily_points` / `reward_points` / `topup_points`），
**没有任何日期字段** ⇒ 此前 raccoon 无法参与临期排序，一直是「永久」身份。

**实测（真实凭据，2026-11-30）**：`/points/v2/bills?type=income` 的 19 条记录里
**17 条带 `expire_at`**，`daily_grant` 记录形如 `2026-12-06T23:59:59+08:00`
（= 领取日 + 7 天），与用户说的「最多存 7 天」一致。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/raccoon-credits.js` | `fetchRaccoonIncomeBills` 保留 `expireAt`（原先丢弃）；新增 `fetchRaccoonDailyEarliestExpiry`（取最早未过期 `expire_at`） |
| `lib/aggregate-expiry.js` | 新增 `raccoonExpiry`：每日积分 > 0 ⇒ 账单最早 `expire_at`；无每日但有永久 ⇒ `NEVER`；全空 ⇒ `UNUSABLE`；账单失败降级当日 24:00（不编造日期） |
| 同上 | `WIRED_EXPIRY_PROVIDERS` 加入 `raccoon` |
| `lib/provider-expiry.js` | `createProviderExpiry` 加 `raccoon` 条目 |
| `tools/verify/raccoon-expiry.mjs` | 新用例：取最早未过期 / 账单失败降级 / 永久 NEVER / 全空 UNUSABLE / 已登记 |

**缓存**：复用 `aggregate-expiry.js` 既有的临期缓存（`EXPIRY_CACHE_TTL_MS`，60 秒），
**不是每轮请求** —— 60 秒内命中缓存，不重复打上游。

**已知精度取舍**：账单只记「发放」不记「消耗」，取最早 `expire_at` 在「消耗按到期先后」
的前提下精确；否则**偏早**（报得比实际更紧急）。方向安全（宁可早烧，不要放过期），
故不为此多打请求。

**回归**：17 项全绿，apply 指纹仍 `cbc27f6b3ecaad31`。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.30 — 2026-11-30

### 加：链路「只用临期额度」开关（临期烧完弹提醒，不动永久额度）

**用户需求**：「先用临期，临期用完切换渠道，全部临期用完再按顺序用永久。但我要一个只用临期的按钮，用完弹提醒。」

**背景**：默认行为（`order=expiry` + `strategy=fallback`）是「临期优先，全烧完后**回落永久**」。
`NEVER`（无临期额度）的候选在 `rankCandidates` 里**只排最后、仍可当选**。
用户要的是「临期烧完就停」。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/combo-store.js` | combo 定义新增 `expiryOnly` 字段（默认 `false`，归一化时只认真正的布尔） |
| `lib/aggregate-adapter.js` | `candidatesFor`：`expiryOnly=true` 时剔除 `expiry === NEVER` 的候选；`describeCatalog` 带出新字段 |
| 同上 | 临期全烧完时 `prepareCall` 抛 `QUOTA_EXCEEDED`，文案明确说「临期额度已全部用完」并指向该开关 |
| `lib/index.js` | `/routes` 列表返回 `expiryOnly`；创建默认 `false`；`PATCH` 支持该字段 |
| `lib/ui/zhishu.html` | 链路操作区新增「只用临期 / 含永久」开关；`__feedRoutes` 映射新字段 |
| `tools/verify/expiry-only.mjs` | 新用例：默认保留永久 / 开启后剔除女性 / 烧完报明确原因 / 默认文案不变 |

**行为**：
- **关（默认）**：先用临期，临期全烧完后回落永久额度（与改前一致）。
- **开**：只用临期；烧完发请求会报「临期额度已全部用完」（`QUOTA_EXCEEDED`），
  不再偷偷花永久额度。要动永久时手动关掉开关。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.29 — 2026-11-30

### 修：路由链路巡查发现的 5 项问题全修

**巡查背景**：用户要求「再巡查一下路由链路那一块有什么问题」，逐项排查后发现 5 项。

### 1. 账号级冷却未生效（1.7.20 修复实际未生效）

**问题**：1.7.20 引入的 `target.singleAccount` 与 `failure._accountId` **从未被适配器设置**，
旧逻辑恒走「无账号信息 ⇒ 记渠道级」分支 ⇒ 多账号渠道一个号失败仍把整个渠道记 60 分钟冷却。

**修复**：改为在 `dispatch` 里**直接查询账号池**判断「是否所有账号都坏」——
适配器已明确说「所有账号均不可用」或 `getAvailableAccount` 返回 `null` 时才记渠道级冷却。
多账号渠道一个号失败不会拖累整个渠道。

### 2. `strategy` / `stickyLimit` 在派发中未使用

**问题**：`strategy`（`fallback` / `round-robin`）与 `stickyLimit` 此前只存进 combo 配置与指纹，
`dispatch` 从未读取 ⇒ 用户设置的轮转策略实际不生效。

**修复**：实现 `round-robin` 轮转——按 `stickyLimit` 粘住同一候选，达到次数后轮转到下一个。
`fallback` 策略行为与改前逐字节一致。

### 3. `imageTargets` 不跟随变化

**问题**：`prepareCall` 时一次性算出 `imageTargets` 并固化在闭包里，整个流生命周期内不再重算。

**修复**：改为在 `stream` 闭包里**每次带图时重新过滤**，成本极低（纯本地 filter）。

### 4. `capabilityCache` 无 TTL

**问题**：`capabilityCache` 只在 `refreshCatalog` 与 `syncOverridesRevision` 时清空，
没有 TTL ⇒ 上游能力变化后一直用旧值，且完全静默。

**修复**：新增 `AGGREGATE_CAPABILITY_TTL_MS`（30 分钟），缓存值改为 `{at, value}`，
读取时检查 TTL，到期即删并重探。

### 5. `expiryProbe` 探测键不匹配（已核实无需改）

**核实结论**：`availableByModel` 已用候选的 `realId` 填补这个缺口，
`expiryProbe` 是渠道级缓存（用于排序），设计正确。**无需改代码**。

**改动文件**：`lib/aggregate-adapter.js`、`lib/aggregate-expiry.js`、`lib/failure-memory.js`

**新增用例**：`tools/verify/round-robin.mjs`（轮转策略）、`account-cooldown-isolation.mjs`（多账号冷却隔离）

**回归**：15 项全绿，apply 指纹仍 `cbc27f6b3ecaad31`。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.28 — 2026-11-30

### 修：`claimNote` 映射层丢失，领取原因的兜底文案永远覆盖真实提示

**用户报障**：「查一下这个插件有没有类似的问题」——排查发现 `claimNote` 与 `modelRateLimits` 同型断链。

**根因**：`shapeAccount`（`lib/ui-shape.js`）会返回领取失败/无可领时的**具体原因**（如 Qoder「免费体验版每月只有两周能领」、WorkBuddy「活动未开启」），而 `applyChannels` 的 ACC 映射块**漏了 `claimNote`** ⇒ `accCard` 里 `a.claimNote` 恒为 `undefined` ⇒ `claimStatus==='inactive'` 分支永远显示兜底文案「当前没有可领取的积分活动（详见「详情」）」。

**影响**：1.7.17 那个 Qoder 提示修复的**二次断裂**——后端加了字段，前端映射没跟上，后端给的真实原因全部看不到。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | ACC 映射块补上 `claimNote: a.claimNote \|\| ''` |
| 同上 | 顺手补齐同类隐患 `benchAt`（`shapeAccount` 返回、映射层原先漏；当前无可见症状，防将来改用） |

**效果**：`claimStatus==='inactive'` 时显示后端给的真实原因（如「免费体验版每月只有两周能领」），不再被兜底文案覆盖。

**注意**：UI 已热加载生效，无需重启。


## 1.7.27 — 2026-11-30

### 修：限流详情看不到（`shapeAccount` 没返回 `modelRateLimits`）

**用户报障**：「限流详情不见了，看不到具体是哪个模型在限流。」

**根因**：`shapeAccount`（`lib/ui-shape.js`）里**漏了 `modelRateLimits`** 字段 ⇒ API 不返回 ⇒ 前端 `accCard` 里 `a.modelRateLimits` 是 `undefined` ⇒ `limitDetailHtml` 返回空。

**验证**（隔离环境测试）：
- `sanitizeAccounts` 保留了 `modelRateLimits` ✅
- `shapeAccount` 现在返回 `modelRateLimits` ✅
- 但 API 仍不返回 ❌ —— 因为**后端进程没重启**，还在跑旧代码

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui-shape.js` | `shapeAccount` 补上 `modelRateLimits`（只在有未过期标记时才带） |
| `lib/ui/zhishu.html` | `ACC` 映射补上 `modelRateLimits: a.modelRateLimits \|\| {}`（1.7.26 已加） |
| 同上 | `limitDetailHtml` 标签改为「限流详情」，每行一个模型 + 解禁时刻（1.7.25 已加） |

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.26 — 2026-11-30

### 修：限流详情完全看不到（`modelRateLimits` 没传到前端）

**用户报障**：「限流详情不见了，看不到具体是哪个模型在限流。」

**根因**：`ACC` 的映射里**漏了 `modelRateLimits`** 字段 ⇒ `accCard` 里 `a.modelRateLimits` 是 `undefined` ⇒ `limitDetailHtml` 拿不到数据就返回空 ⇒ 展开后看不到限流详情。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | `ACC` 映射补上 `modelRateLimits: a.modelRateLimits \|\| {}` |

**效果**：账号展开详情里能看到「限流详情」，列出具体是哪个模型在限流、几点解禁。

**注意**：UI 已热加载生效，无需重启。


## 1.7.25 — 2026-11-30

### 修：账号展开详情里的限流信息看不到具体模型和时间

**用户报障**：「你应该把具体限流的模型写在各账号下面那个限流详情那里，还有时间。」

**根因**：`limitDetailHtml` 原实现只在 `a.st==='warn'` 时才渲染，且标签写「限流原因」（含糊）⇒ 用户点开账号看不到是哪个模型在限流。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | `limitDetailHtml`：只要有限流标记就显示（不管 `st`）；标签改为「限流详情」；每行一个模型 + 解禁时刻（模型名加粗） |

**效果**：
- 账号展开详情里有一行「限流详情」，列出**具体是哪个模型**在限流、几点解禁
- 例如：`GLM-5.3-Flash · 解禁 12 分钟后（01:18）`

**注意**：UI 已热加载生效，无需重启。


## 1.7.24 — 2026-11-30

### 修：限流显示只写「限流」两字，把具体模型吞掉了

**用户报障**：「讯飞渠道限流时只限模型，但一个模型限流了它整个账号都显示限流。能不能查到限流具体是哪个模型？」

**根因**：`modelRateLimits` 是 `{模型: 解禁时刻}` 的字典，每个模型独立。但账号卡片的 badge 只写「限流」两字，模型信息被吞掉（藏在展开后的「限流原因」详情里）。用户以为整个账号都废了。

**实测数据**（2026-11-30）：
| 账号 | 被限的模型 | 解除时间 |
|---|---|---|
| loomy-d2fb548c | GLM-5.3-Flash | 01:18:07 |
| 。。 | GLM-5.3-Flash | 01:19:28 |

两个账号都只限了 GLM-5.3-Flash 这一个模型，其他模型没限。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | warn 状态的 badge 补上被限的模型名（1 个模型直接显示；多个折叠为「等 N 个模型」）；`title` 里列出每个模型的解禁时刻 |

**效果**：
- 1 个模型限流：badge 显示「限流 · GLM-5.3-Flash」
- 多个模型限流：badge 显示「限流 · GLM-5.3-Flash 等 2 个模型」
- hover 显示每个模型的解禁时刻

**注意**：UI 已热加载生效，无需重启。


## 1.7.23 — 2026-11-30

### 修：改模型参数后链路里模型的上下文值和整条链路的上下文值没刷新

**用户报障**：「改参数后，链路里那个模型的上下文值和整条链路的上下文值都没刷新，重进插件页面才行 —— 说明缓存没清。」

**根因**：参数保存成功后只调了 `renderModelMgr()`，没清 `window.CAP[okey]`（该模型的能力缓存），也没重画链路。`routeCapSummary` / `capChips` 读的还是旧值。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | 参数保存成功后：清掉该模型的 `window.CAP` / `CAP_REAL` / `CAP_TESTED` 缓存；重置 `MM_OVR_LOADING` 标记；调 `window.__rerenderRoutes()` 重画链路 |

**效果**：改参数后立即刷新，不用重进页面。链路里那个模型的上下文值和整条链路的上下文交集都会更新。

**注意**：UI 已热加载生效，无需重启。


## 1.7.22 — 2026-11-30

### 修：链路能力汇总的判定规则 —— 识图/可调思考取并集，上下文取交集

**用户更正**：「我说的交集是只有上下文，就是这条链路真正能用的上下文。然后其他功能应该是并集，因为里面有些模型可以识图，有些可以调思考。」

**改动**：

| 项 | 旧（1.7.21） | 新（1.7.22） |
|---|---|---|
| 识图 | 交集（所有成员都支持才显示） | **并集**（有一个能识图就算「可识图」） |
| 可调思考 | 交集（所有成员都有档位表才显示） | **并集**（有一个能调就算「可调思考」） |
| 上下文 | 交集（所有已声明窗口的最小值） | 交集（不变） |

**理由**：
- **识图 / 可调思考取并集**：链路里有些模型能识图，有些不能；只要有一个能干，这条链路就**可以**接带图 / 带思考档位的请求（带图时派发会自动过滤出支持图片的候选，见 `aggregate-adapter` 的 `imageTargets`）。
- **上下文取交集**：派发时可能落到窗口最小的那个成员，窗口取交集才不会静默撞墙（与后端 `contextWindowFor` 同口径）。

**注意**：UI 已热加载生效，无需重启。


## 1.7.21 — 2026-11-30

### 加：链路卡片上显示整体能力汇总（识图 / 可调思考 / 上下文交集），跟随成员变化

**用户要求**：「在每条链路旁边添上它的功能和上下文——这条链路整体能干什么，上下文取交集，要跟随变化的。」

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/ui/zhishu.html` | 新增 `routeCapSummary(r)`：链路整体能力汇总（识图 / 可调思考 / 上下文交集），显示在链路卡片标题下方 |
| 同上 | `render()` 对所有展开的链路自动懒探缺失步骤的能力，确保汇总跟得上成员增删 / 参数修改 |

**判定规则**（与后端 `contextWindowFor` / `capabilityOf` 对齐）：
- **识图**：所有成员**都**支持才显示「可识图」（交集）。实测数据优先（`CAP_TESTED`），其次目录值（`CAP`）。
- **可调思考**：所有成员**都有**档位表才显示「可调思考」（交集）。实测数据优先，其次目录值。
- **上下文交集**：取所有成员窗口的**最小值**（与后端 `contextWindowFor` 同口径）。只算**已声明**的窗口；未声明的不参与取小。

**跟随变化**：成员增删 / 参数修改后 `render()` 重算（`cap` 从 `window.CAP` 现读），并自动补探缺失步骤的能力。

**注意**：UI 已热加载生效，无需重启。


## 1.7.20 — 2026-11-30

### 修：聚合链路一个账号没额度就跳渠道，不先切同渠道另一个账号

**用户报障**：「单个账号没额度了，但另一个账号还有额度，它就直接跳到另一个渠道了。不应该优先切换到另一个账号吗？」

**根因**：`failureMemory` 的键是 `provider\u0000realId`（渠道+模型），**没有账号维度**。
一个号的额度耗尽 ⇒ 整个渠道被记 60 分钟 `billing` 冷却 ⇒ 下一轮 `applyCooldown` 把它折算成 `UNUSABLE` ⇒ **整个渠道退出轮换** ⇒ 请求跳到下一个渠道，哪怕同渠道的另一个号还有余额。

这与 `modelRateLimits`（账号级、按模型）的语义**直接冲突**：限流类（429）由各适配器记账号级标记（如 loomy 记到 `updateModelRateLimit(accountId, modelId, …)`），**只有聚合层的失败记忆把它放大到整个渠道**。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/failure-memory.js` | `noteFailure` / `isCoolingDown` 键拼法统一为 `provider\u0000model`（兼容多账号场景）；`applyCooldown` 新增 `memoryByAccount` + `accountIdsOf` 参数，支持「全账号都冷却才折算渠道级」 |
| `lib/aggregate-adapter.js` | 新增 `failureMemoryByAccount`（键含 accountId）；额度/限流类**优先记账号级**，渠道级只在「无账号信息 / 单账号渠道 / 全部账号都试过」时才记 |
| `tools/verify/account-cooldown-isolation.mjs` | 新用例：一个号坏不拖累同渠道其它号 / 全坏才折算 / 到期自动恢复 / 单账号渠道记渠道级 |

**行为**：
- 多账号渠道（如 toter 4 个号）：一个号额度耗尽 → 只冷却这个号，同渠道其它号照常参与下一轮（换号由适配器内部的 `slots(modelId)` 处理）。
- 单账号渠道：账号态 == 渠道态，记渠道级（向后兼容）。
- 无账号信息：退回渠道级（向后兼容）。

**注意**：后端 `.js` 改动需重启 DSH App 生效。


## 1.7.19 — 2026-11-29

### 修：聚合链路的上下文窗口**从来没算过交集**，恒为兜底 200K；用户改的模型参数不生效

**用户报障**：「这个值现在是 200K 的，不是说应该取交集吗？」「那两个未声明的我明明在模型参数那里都改成 1M 了，它却没使用，这说明它没连在一起。」

**根因一（主因，字段名不匹配）**：

`contextWindowFor()` 读 `candidate.realId`，但它**唯一的调用方**传进来的是
`combo.models`，而链路成员落盘在 `combos.json` 里的字段名是 **`model`**：

```js
context: { contextWindow: await this.contextWindowFor(model, combo.models, signal) }
//                                  combo.models = [{ provider, model }]  ← 没有 realId
```

⇒ `capabilityOf(provider, undefined)` 全部解析失败 ⇒ `narrowest` 恒为 `undefined`
⇒ **永远**落到 `AGGREGATE_FALLBACK_CONTEXT_WINDOW`（200,000）。
**交集逻辑写对了，但从来没被真正执行过一次。**

**根因二（改参数不生效）**：`capabilityCache` / `contextWindowCache` **没有 TTL**，
只由 `refreshCatalog` 清空。用户改「模型参数」时没有任何东西通知它们 ⇒
读到的是按旧参数算出的窗口。直连模型则每次 `resolveModelInfo` 都现读覆盖，所以
**「直连生效、聚合不生效」**，且完全静默。

**根因三（注释与实现矛盾）**：`AGGREGATE_FALLBACK_CONTEXT_WINDOW` 的注释写
「取候选集的最大值」，而实现取**最小值**。按那条注释去「修」会把正确实现改坏。

**改动**：

| 文件 | 改动 |
|---|---|
| `lib/aggregate-adapter.js` | `realIdOf()` 兼容 `realId` / `model` 两种形状；缺 id 跳过 |
| 同上 | 新增 `syncOverridesRevision()`：覆盖表修订号一变，清能力 / 失败 / 窗口 / 候选序四处缓存 |
| 同上 | 已关闭 / 冻结的渠道**不参与交集**（它们永远不会收到请求） |
| 同上 | 修正「取最大值」注释为「取最小值（交集）」，并注明用户覆盖优先 |
| `lib/model-overrides.js` | 新增模块级 `revision` 与 `overridesRevision()`；`set` / `clear` / `save` 各 +1 |
| `lib/ui/zhishu.html` | 链路成员标签**始终**显示上下文窗口（原来被 `if(tested) return` 挡住，跑过真测就永远看不到）；手动改过的标「·改」；未声明的显示「窗口未知」 |
| 同上 | 链路成员新增「参数」按钮（青色 `tune`），就地打开**同一个**模型参数对话框，与总览页共用一份覆盖表 |
| `tools/verify/override-invalidation.mjs` | 新用例：修订号单调、缓存按需失效、窗口交集吃进覆盖值、改小后重算 |

**实测（2026-11-29，网关 `/v1/models`）**：`aggregate/combo:deepseek-4-1-flash`
的 `context_window` 原为 **200000**（兜底值）；链路各成员实际声明
qodercn/raccoon/xlh = **1,000,000**、loomy/modelscope = **1,048,576**、
trae/toter 上游**未声明**（用户已在参数里补成 1,000,000）。

**注意**：后端 `.js` 改动需重启 DSH App 生效；UI 部分（`zhishu.html`）每次请求重读，已即时生效。


## 1.7.18 — 2026-11-29

### 修：WorkBuddy 国际版「活动没开」被当成「今天已签到」，整天不再重试

**用户报障**：「WorkBuddy 国际版不是每天模拟对话、次日得 30 积分吗？怎么几天一直没加？」

**实测上游（真实凭据，2026-11-29）**：

| 端点 | 结果 |
|---|---|
| `POST /v2/billing/meter/checkin-activity-status` | `active: false`、`today_checked_in: false`、`start_time/end_time/activity_name` 全空 |
| `POST /v2/billing/meter/daily-checkin` | **HTTP 400 · `code: 10001` · `签到活动未开启或已过期`** |
| `GET /activity/growth/streak` | `days: 0`、`month_total_days: 1`；阶梯 7 天 **0 积分** / 14 天 50 / 28 天 150 |

**真 bug**：`10001` 在**国内版**是「今日已签到」（`CODE_ALREADY_CLAIMED`），
而国际版**用同一个码**表示「活动未开启或已过期」。旧代码只按码判 ⇒ 把「活动没开」
翻成 `already-claimed` ⇒ `computeClaimSummary` 记 `coversToday` ⇒ 自动签到当天
**不再重试**，界面还显示「已领取」。用户看到的「几天一直没加」正落在这条链上。

**修复**：
- 国际版先按**文案**锚定活动关闭（`活动未开启|未开始|已过期|已结束`）再判码，
  命中即 `inactive`（会重试、如实告知）；
- 新增 `inactiveActivityHint(product)`：国际版说明「每日奖励挂在活动上，活动关闭期间
  不会到账，不是漏领」并带上连登阶梯真实数值；国内版文案不变；
- 预检闸门（`active:false` 直接跳过领取）改用同一份说明。

**顺带说明（不是 bug）**：用户记忆里的「30 积分」确有其事 ——
`get-user-resource` 里有一笔 `Bonus Pack` **30 额度**、周期 11-23 → 12-23，**已用满 30/30**。
它不是每日发放，而是一次性奖励包；之后活动关闭，所以再没有新的。

**回归**：新增 `tools/verify/workbuddy-inactive.mjs`，覆盖实测原文必须判 `inactive`、
真·今日已签到仍判 `already-claimed`、国内版 `10001` 不受影响、四种关闭措辞、
成功路径不被改坏、状态查询读数、文案按产品区分。修复前该报文被判
**`already-claimed`**（已实测复现），已接入 `regress.sh`。

## 1.7.17 — 2026-11-29

### 改：Qoder「没有可领活动」不再是一句无从下手的话

**用户报障**：「Qoder 免费体验版每月只有两周能领积分，我有个账号怎么领不了」。

**查明三处**：

1. 后端对「无可领活动」只说一句 `当前没有可领取的活动` —— 用户看不出**为什么**；
2. 后端其实已经把真实原因记进明细的 `note`，但 `claimsTodayByName` 汇总时**把 note 丢了**
   ⇒ 到不了账号卡；
3. 账号卡于是写死成 `该账号已停用 / 不在活动范围内` —— 而「不在领取窗口」既不是停用、
   也不是不在活动范围，这条文案本身就是错的。

**修复**：
- 新增 `NO_CLAIMABLE_HINT`：明确写出「免费体验版每月只有两周能领（其余两周活动不开），
  这段时间领不到属正常；若账号在活动期内也这样，请到 Qoder 官方客户端确认活动状态」。
  与既有两条提示严格区分：`NOT_ACTIVATED_HINT`（没在官方客户端开通）、
  `NOT_REFRESHED_YET_HINT`（今日活动还没刷新）—— 那两条各有明确动作，本条无需操作；
- `claimsTodayByName` 把 `note` 一并带出（取**时间最新**那条，缺省沿用上一条），
  形状层透出为 `claimNote`（没有就不出现，不造空字段）；
- 账号卡改读 `claimNote` 显示真实原因，胶囊文案 `无法领取` → `无可领`；
- 一键领取报告里 `inactive` 的标签 `停用` → `无可领`（它从来不是「停用」）。

**回归**：新增 `tools/verify/claim-inactive-hint.mjs`，断言文案含两周窗口与下一步、
分支改用常量、`note` 从明细一路透传到 `claimNote`、无 note 时不造字段、
账号卡不再出现那句写死的猜测、报告标签已改。修复前跑**必然失败**，已接入 `regress.sh`。

## 1.7.16 — 2026-11-29

### 修：账号详情的「今日已领额度」提示被截断

**症状**：账号详情里那一行显示成
`1420 积分 · 本插件今日已到账（再次点击会显` —— 后半句被省略号吃掉。

**根因**：`.kv b` 的样式是 `overflow:hidden; text-overflow:ellipsis; white-space:nowrap`。
短值（有效期、凭据）需要它，但领取提示是**一整句话**，套上就被截断。

**修复**：新增 `.kv b.wrap` 例外 —— `white-space:normal` + `overflow-wrap:anywhere`
+ **`flex:1 1 auto; min-width:0`**（这最后一条是必须的：flex 项的 `min-width:auto`
会拒绝收缩到内容宽度以下，只把 `nowrap` 改成 `normal` 仍然溢出），完整换行显示。
文案本身也从「再次点击会显示已签到，不影响这笔」压成「再点会显示已签到，不影响这笔」，
换行后不至于占三行。

**顺带修同源的两处**（同一类「长文案套了省略号」）：「不可用原因」与「限流原因」也挂上 `wrap`。

**回归**：新增 `tools/verify/kv-wrap.mjs`，断言 `.kv b.wrap` 存在且含 `min-width:0`、
三个长文案都挂了 `wrap`、领取文案在代码里没有被 `slice` 截断、字号不得小于 10px
（不许靠压字号「解决」）。旧页面跑该用例**必然失败**，已接入 `regress.sh`。

## 1.7.15 — 2026-11-29

### 修：账号显示「限额」但明明能用；「重置」按钮是占位，只能靠重启

**用户报障**：Loomy 明明没限流，插件却显示「限额」；在插件里刷新状态仍是限额，
但切别的模型照常能用；重启 App 后恢复正常。

**查明两件事**：

1. **文案标错了**。那一格（`st==='warn'`）的真实语义是「该账号在**某个模型**上撞了
   限流/额度冷却，被自动跳过」，不是「余额用尽」。冷却有两种来源、时长不同：
   - 额度/积分用尽 → 重置到**北京时间当日 24:00**；
   - HTTP 429 限流 → **+1 小时**。
   标记是**按（账号, 模型）**记的 ⇒ 只有那一个模型被跳过，换别的模型当然能用。
   文案却叫「限额」，还在详情里写死了一句「近 1 小时调用超阈值」的猜测 ——
   与 429 的 +1h、额度的当日 24:00 都不吻合。

2. **「重置」按钮从来没接上**。它的 `onclick` 只是一句 `toast(...)`，文案里写着
   「原型仅提示，真实插件需长按确认」⇒ 用户遇到卡住的冷却**没有任何入口可清**，
   只能重启 App。而后端 `accountReset` 早就能清 `modelRateLimits`，只是没接线。

**修复**：
- 文案：`warn` 一律叫「限流」（详情、「限流跳过」、重测提示、状态徽标全部同步）；
- 详情面板改为读真实的 `modelRateLimits`，逐条列出**哪个模型**在冷却、**何时解禁**
  （「23 分钟后（14:32）」这种可读形式），最多 4 条并提示其余数量；
- 「重置」按钮接上真功能：清该渠道所有账号的冷却标记 —— **串行**调用（每次 reset 都是
  「读整表→改→写回」，并发会互相覆盖），清完自动刷新；没有冷却时直接提示、不发请求。

**回归**：新增 `tools/verify/rate-limit-ui.mjs`，断言文案已改、不再写死猜测、
解禁时刻格式化覆盖分钟/小时/天/已过期/非法输入、重置按钮真的调
`/accounts/{id}/reset` 且**不得并发**。旧页面跑该用例**必然失败**，已接入 `regress.sh`。

**没查实的部分（如实记录）**：那份卡住的标记在当前 `state.json` 里已找不到（已被清理），
所以「为什么刷新不消失、非要重启」无法从现有数据断定是哪一种成因。本次修的是
「文案误导」与「没有清除入口」这两个可确证的问题；有了真实解禁时间与一键清除，
同类现象以后能直接自查、自清。

## 1.7.14 — 2026-11-29

### 修复：切到肖恩AI / 小力孩AI 的模型特别慢（这两家没有目录缓存）

**症状**：在模型选择器里切到这两个渠道的模型时明显卡顿，比其他渠道慢得多。

**实测（真实账号、真实上游）**：

| 渠道 | 修复前 | 修复后 |
|---|---|---|
| 肖恩AI（4 个号） | 首次 4334ms，第 2 次 1700ms，第 3 次 1611ms，`resolveModel` 每次 1446–1546ms | 首次 1218ms，之后 **2–4ms** |
| 小力孩AI | 每次 100–485ms | 首次 357ms，之后 **0–1ms** |

**根因**：其余 12 家都用 `isCatalogFreshFor`（20 分钟 TTL）缓存目录，只有这两家**完全没缓存** ——
`loadCatalog` / `resolveModel` 每次调用都真的打一遍上游 `/v1/models`；
而肖恩还是按账号 **串行** `for (const slot of slots)` 打 4 次。

**修复**（两家同一套，照抄 `loomy` 的标准做法）：
- 加 `remoteModels` + `catalogAt`，入口用 `isCatalogFreshFor` 判新鲜度；命中直接返回，
  **一次上游请求都不发**；
- 账号读取改 `Promise.all` **并发**（肖恩首次从 4.3 秒降到 1.2 秒）；
- 每个账号加 8 秒超时（`AbortController`）：一个号在 DNS/TCP 挂住不再拖住整批；
- **拉取失败不写缓存**：保留上一次的远端目录，没有才回兜底表
  （原实现把兜底表当「已加载」返回，与缓存成功结果的纪律相反）；
- `refresh()` 先清时刻再拉，保证 20 分钟后台刷新器与「改设置后立刻重读」都真的强制拉。

**附带修掉一个隐藏 bug**：`syncCatalogEntries()` 原先写成 `async`，而骨架
`listAllModels()` 的写法是 `(cached ?? config.syncCatalog()).map(...)` ⇒
**冷启动**时这两个渠道会抛 `source.map is not a function`（已实测复现：
修复前的代码跑新用例第一行就崩）。现改为同步返回数组。

**回归**：新增 `tools/verify/catalog-cache.mjs`，断言：冷启动 `listAllModels()` 同步可用、
第二次起零上游请求、多账号并发（在飞峰值 > 1）、`refresh` 强制重拉、拉取失败不污染缓存。
修复前的代码跑该用例**必然崩**，已接入 `regress.sh`。

## 1.7.13 — 2026-11-27

### 修复：单个账号下的错误原因被截断、看不全

**症状**：账号卡片里，状态为「错误」的账号，下面那句错误原因只显示前十几个字，尾巴变成省略号，
排查时读不到完整原因。

**根因**（在后端确认过：`reason.msg` 落库完整，实测 27 字一个不少，不是后端截断）：
UI 把原因塞进 `.acc-line2` —— 那是与「凭据 / 到期」同一个 flex 行，样式又是
`white-space:nowrap; text-overflow:ellipsis; overflow:hidden` ⇒ 被挤成一行后截断。

**修复**：
- 原因改为**独占一行**（追加到 `.acc-body`），新增 `.acc-err` 样式：
  `white-space:normal` + `overflow-wrap:anywhere` + `word-break:break-word`，
  多长都完整换行显示，长串（URL、无空格）也能断行；
- 移除旧的 `.err-note` 单行省略号样式；
- 「重测」提示里对 `readError` 的 `.slice(0, 60)` 硬切一并去掉（同属「看不全」）。

**回归**：新增 `tools/verify/account-error-render.mjs` —— 断言样式不再用省略号、
渲染追加到 `.acc-body` 而非 `.acc-line2`、27 字与 200 字长报文都原样保留、
缺少 msg 时回落 code。旧页面跑该用例**必然失败**，已接入 `regress.sh`。

## 1.7.12 — 2026-11-27

### 修复：肖恩AI 余额读不出、每日签到领不了（站点改了一次下发两个 cookie）

**症状**：肖恩AI 账号余额显示不出来，自动/手动每日签到全部失败；4 个账号全挂。
插件文案是「肖恩AI：登录失败（登录成功但没有发会话）」，其实**账号密码是对的、网页能登进去**。

**根因**：站点在 2026-11-27 前后开始同一次登录下发**两个** `Set-Cookie`：
`xe_did=…`（访客标识）与 `auth_token=…`（登录态）。Node 的
`headers.get('set-cookie')` 会把它们**拼成一个字符串**，而插件两处解析都写的是
`raw.split(';')[0]` ⇒ 只取到第一个 `xe_did` ⇒ 永远匹配不到 `auth_token` ⇒ 返回空串
⇒ 一律报「登录成功但没有发会话」。

**修复**：新增 `lib/toter-cookie.js`，`toter-credits.js` 与 `toter-auth.js` 共用：
- 首选标准的 `headers.getSetCookie()`（一条一项，无歧义）；
- 不可用或返回空时回落到 `get('set-cookie')`，并按「逗号 + 空白 + `name=`」切分 ——
  **不能裸按逗号切**，因为 cookie 的 `Expires=Wed, 26 May 2027 06:37:12 GMT` 自带逗号。

**实测（真实站点、真实账号）**：
- 修复前：余额「登录失败（登录成功但没有发会话）」，签到 `failed`；
- 修复后：余额正常（总额 1147 / 永久 39 / 每日 1108），签到「已签到」正确识别。

**回归**：新增 `tools/verify/toter-cookie.mjs`，覆盖多 cookie 拼接、`Expires` 逗号不切断、
缺 `auth_token` 返回空、异常输入不抛、以及向后兼容（传数组/字符串）。
旧逻辑跑该用例**必然失败**，已接入 `tools/verify/regress.sh`。

## 1.7.11 — 2026-11-26

### 修复：聚合渠道每次请求都报 `Cannot read properties of undefined (reading 'options')`

**症状**：用聚合渠道（链路）发消息，必然失败，错误恒为
`Cannot read properties of undefined (reading 'options')`（HTTP 502，约 8–14 秒）。

**根因**：`lib/aggregate-adapter.js` 的 `dispatch()` 里，适配器实例存进了 `const self = this`，
但它返回的是**普通** `async function*`（不是箭头函数）⇒ 函数体内的 `this` **不是适配器**。
其中三处仍写成 `this`：

| 位置 | 原代码 | 后果 |
|---|---|---|
| 生成器第 2 行 | `this.options.now?.()` | 在 `try` **之前** ⇒ 直接抛，候选循环的 catch 抓不到 |
| 失败记忆写入 | `this.failureMemory = noteFailure(...)` | 写到 `undefined` 上 |
| 失败记忆读取 | `this.failureMemory` | 读到 `undefined` |

第一处在 `try` 之前，所以**七条候选一条都没发出去**；日志里也看不到任何「候选失败」。

**修复**：三处一律改用 `self`。

**判定过程（可复核）**：单渠道直打全部成功（qodercn 919ms、trae 1142ms、raccoon 1337ms），
只有走聚合必挂；不带思考档位 / `low` / `high` / `none` 四种结果完全相同（排除「档位调太高」）；
链路落盘 `combos.json` 正常；临时钩子证明 `prepareCall` 能正常返回、候选循环的 catch 从未触发。

**回归**：新增 `tools/verify/aggregate-dispatch.mjs`，直接驱动真实 `AggregateAdapter.dispatch`。
修复前**精确复现**同一句 TypeError，修复后通过。已接入 `tools/verify/regress.sh`。

## 1.7.10 — 2026-11-26

### 真测改并发 + 加进度条 + 失败给原因（用户报障「第二次就用不了、太慢、点了不知道在测」）

**慢**：真测能力原先**逐个模型串行**，一条 7 步链路实测 106 秒（其中 loomy、xlh 各撞满
45 秒超时，后面的全干等）。改为**按渠道分组并发**：不同渠道并行（上限 6 路），同一渠道
内部仍串行（同账号并发会撞各家的闸门，qoder 系是「本地账号并发已满」）。总体耗时 ≈ 最慢
的那一个模型。

**第二次用不了（两处，互相独立）**：
1. 真测能力给同一模型**同时**发识图、思考两发，撞上 qoder 系「同账号并发=1」的本地闸门，
   第二发被拒，思考恒「未确认」。改为同一模型两发**先后发**。
2. 真测连通沿用全局 25 秒超时，而它要连发多个模型；请求其实跑完了（日志 `7/7 可用`），
   但页面已不认。现在两个接口都走流式响应，前端也给足超时。

**不知道在测**：两个接口改为 NDJSON 流，每测完一个模型回传一行。链路卡片操作区下方加
一条 3px 细进度条 + 一句「真测能力：3/7（刚测完 xxx）」，按钮同时显示「测试中…」并禁止
重复点击（重复点击 = 重复花额度）。测完自动消失。

**失败不出原因**：失败的模型在其步骤行下方用红字写出具体原因（两类各一行，不截断）；
进度条结尾也带第一条原因。真测连通原先失败只写「上游回了错误终止」，现带上游原文。

**不把失败显示成成功**：后端整体报错（`phase:error`）会让流程走失败分支；进度流提前
中断也会报错；旧后端（未重启、仍返回普通 JSON）照常出结果，不会「点了没反应」。

链路里重复的模型只测一次。回归全绿；新增三组用例：`tools/verify/capability-probe.mjs`、
`capability-probe-concurrency.mjs`、`probe-progress.mjs`。

## 1.7.9 — 2026-11-26

### 新增「真测能力」：真实识图 + 可调思考

- 路由链路「真测连通」旁新增「真测能力」；模型管理 → 参数里的原「自动检测」
  也换成同一真测接口，不再把目录声明当实测结果。
- 识图：生成 8×8 纯红 PNG 并真实发给模型，答对红色才判支持；答错判未通过，
  网络、额度、超时等错误只报「未确认」，不冒充模型能力结论。
- 思考：带 `reasoningEffort:'high'` 发真实请求，收到真实 reasoning 才确认此档可调；
  请求成功但没有 reasoning 仍标「未确认」。
- 每模型最多两次请求，会消耗少量额度；界面明确提示，不自动批量扫全池。
- 结果持久化到 `jet-hub/capability-probes.json`；成功结果缓存 7 天，未确认结果
  缓存 30 分钟。两个按钮均强制重测，不拿旧缓存糊弄。
- 参数页仅预览实测确认的能力，用户点保存才写覆盖；false/未确认不自动覆盖原设置。
- 回归：343 个 JS 语法检查、入口求值、客户端 bundle、apply 指纹全绿；另测缓存、
  强制重测、落盘、答错与无思考三态。

## 1.7.8 — 2026-11-26

### 修「WorkBuddy 国际版活动没开的日子，模拟客户端发消息那发永远不发」

用户报障：国际版每日领取和别家不同——活动没开时积分靠「当日活跃」异步发放、
次日到账，而「当日活跃」只认 `POST /console/as/conversations/`（模拟客户端建会话）。
排查发现这发**从来没发出去**。

真实链路（只读排查确认）：

1. 预检 `fetchStatus` 回 `active:false` ⇒ `outcome={kind:'inactive'}`
   （实测账号 `active:false`、`activity_name:""`、`/daily-checkin` 回 `10001` 活动未开启）；
2. `afterClaimNote` 虽被调用，但 `keepWorkBuddyIntlActivity` 首行闸门
   `if(kind!=='claimed' && kind!=='already-claimed') return` ⇒ **`inactive` 被挡掉**；
3. 于是 `intlWebSession` 开关在这些天完全没机会生效，用户一分拿不到。

改（`lib/workbuddy-intl-activity.js`）：

- **放行 `inactive`**：活动没开的日子也发「网页会话」那发（只发会话、不发连登上报——
  那时上报无意义），让当日活跃成立、积分次日到账；
- `failed` 仍什么都不发（凭据/网络没成，发活跃无意义且污染诊断）；
- **按账号 + UTC+8 自然日去重**（`webSessionSentOn` Map）：同一天最多发一次会话，
  防当初加闸门要防的「00:00 / 10:00 两段各造一个 Hi 会话」。进程内去重，重启当天
  最多多发一次（上游对同日同账号建会话本就幂等）；
- `claimed`/`already-claimed` 行为不变（活动开着照旧上报 + 会话）。

实测四结局（桩，`keepWorkBuddyIntlActivity`）：

| outcome | 会话发出 | 说明 |
|---|---|---|
| inactive 第一次 | ✓ | 活动未开，靠活跃次日到账 |
| inactive 第二次 | ✗ | 当天已发过，跳过 |
| claimed | ✓ | 上报 + 会话 |
| failed | ✗ | 什么都不发 |

回归全绿。

## 1.7.7 — 2026-11-26

### 修「小力孩没有注册入口，只有肖恩有」（1.7.6 遗漏）

1.7.6 把 `signupUrl` 加在了 `methodsOfChannel` 的**通用 password 分支**里，肖恩走那条，
所以肖恩有入口。但小力孩走的是**另一个特殊分支**（「账号密码 + API Key 一次填完」）：
它先 `out.length = 0` 把通用分支的产物全部清空再重建 ⇒ 通用分支带的 `signupUrl`
被冲掉 ⇒ 小力孩没有注册入口。

修：在小力孩那个特殊分支里**再带一次** `signupUrl: XLH.signupUrl`。
现在两家都有「去官网注册」入口。

回归全绿。

## 1.7.6 — 2026-11-26

### 小力孩 / 肖恩：添加账号面板加「去官网注册」入口

这两家是账号密码登录，但用户没有账号时面板里没有任何指引。

- `xlh-product.js` / `toter-product.js` 各加 `signupUrl`（实测首页确有该链接）：
  - 小力孩 `https://www.ygxnhzy.cn/register`
  - 肖恩 `https://go.toter.me/register`
- `index.js` 的 `methodsOfChannel` 在 password 登录方式里带出 `signupUrl`；
- 前端 `addRender` 的密码表单下面加一行「还没有账号？去 XX 官网注册 ›」，
  走 `__openUrl`（iframe 里靠父页面开外部浏览器）。
  ⚠️ 只接受 `http(s)://` 开头的地址，防后端数据注入 `javascript:`（已测）。

**注意**：访问的是这两家自己的官网，与本插件无关；注册完成后拿账号密码回来填表单。
演示数据（未接接口）没有 `signupUrl`，不显示该入口，行为不变。

实测三例：带注册链接→显示、不带→不显示、`javascript:`→被过滤，全 PASS。
回归全绿。

## 1.7.5 — 2026-11-26

### 修「关掉的渠道仍会被链路调用」（用户确认要修）

排查结论（1.7.4 记过）：卡片开关与冻结都落到 `providerClosedFor(provider)===true`，
但链路（combo）派发的候选池有四处都不检查它 —— 被关渠道只要出现在链路里，
照样会收到推理请求；与「关掉就不进路由」的承诺矛盾。

改（`lib/aggregate-adapter.js` 的 `candidatesFor`）：

1. **建池时把已关闭渠道的成员标记为 `UNUSABLE`**（不是从数组里删 ——
   `rankCandidates` 只剔除 UNUSABLE，NEVER 是合法值会留在候选序里失败回落），
   并且**不再对它做账号可用性探测**（关掉的渠道连账号查询都不发）。
   链路全部成员被关 ⇒ 候选为空 ⇒ `prepareCall` 给明确的「无可用候选」错误。
2. **缓存键纳入每个成员的关闭状态指纹**：否则开关翻转后 60 秒 TTL 内仍命中
   旧 targets（含刚关掉的渠道），「关了还在用」。纳入后关/开**当次请求**即失配重算，
   无需等 TTL、也不依赖额外的清缓存钩子。

注意：这**不影响签到/领取** —— 那些走的是账号池的 `listAccounts` / credentials，
不经 aggregate 的候选池；被关渠道的账号照常连接、照常签到（设计如此）。

实测（Node 桩，用真实 `AggregateAdapter`）：

| 场景 | 结果 |
|---|---|
| 链路成员 xlh + trae，两者都关 | 候选数 0 |
| 只关 xlh | 候选只剩 trae |
| 同一实例内再打开 xlh（不清缓存）| 候选立即恢复 xlh,trae |

回归全绿（342 js 语法 / 入口求值 / 死代码 49 行 / 客户端求值 / apply 指纹）。

## 1.7.4 — 2026-11-25

### 修「管理渠道里冻结后，显示开关跟着变暗」

用户报：点「冻结」后，右侧「显示」开关不管开还是关都变暗了；应该开时亮、关时暗。

根因：`.chm-row.off{opacity:.52}` 把**整行**降透明度，而显示开关 `.chm-sw` 是子元素，
跟着一起暗。开关自身的类名判断是对的（`shown = !c.hidden`，与 `frozen` 无关），
纯粹被父行透明度拖累。

改：变暗范围从整行缩小到**只有头像与文字**
（`.chm-row.off .ava, .chm-row.off .chm-t{opacity:.52}`），显示开关与冻结按钮保持原亮度。
现在显示开 = 亮、显示关 = 暗，与是否冻结无关。

### 只读排查记录：渠道开关「不进路由、不显示模型」

- **不显示模型**：确认做到。已关卡片开关的 5 家 + 冻结的 codearts，`/v1/models` 里模型数全为 0。
  `model-catalog.js:416` 在 `providerClosedFor(provider)===true` 时返回 `[]`。
- **不进路由**：**未做到**。链路（combo）派发路径 `candidatesFor → availableByModel →
  getAvailableAccount → candidateAccounts`（以及主路径 `credential-resolver.candidatesOf`）
  四处都**不检查 providerClosed / frozen**；而卡片开关只写关闭意图、不停用账号（为保留签到）。
  故关掉开关的渠道若出现在某条链路里，该链路仍会尝试调用它。
  此项用户只要求排查，未修改；要修的话说一声。

## 1.7.3 — 2026-11-25

### 1. 修「渠道展开后收不回去」

`.mp-list{display:flex}` 是**作者样式**，而 `[hidden]` 的 `display:none` 来自
**浏览器默认样式表**，特异性最低 ⇒ `setAttribute('hidden','')` 被 `display:flex`
整个盖掉，看起来「点了没反应」。补一条 `.mp-list[hidden]{display:none}` 即可。

这不是 JS 的问题——按钮的 `open` 类、箭头旋转、`hidden` 属性都写对了，
只是视觉上没生效。

### 2. 选到链路里已有的模型，改成**拒绝 + 提示**，不再凭空少一行

用户场景：链路已有 7 步，其中第 1 步是小力孩；在第 8 步选小力孩 ⇒
后端 `normalizeCombos` 去重 ⇒ 保存回来的链路少一步 ⇒ 界面「7 行变 6 行」。

现在 chip 点击先查重（`ch\0m`，跳过当前这一步），命中就
**toast 说明「已经是第 N 步了；同一条链路里重复没有意义，换个模型」**，
**不改状态、不关选择器**，用户可以直接点别的模型。

刻意**不做**「确认后继续」：继续的后果仍然是去重少一行，而那正是要消除的行为。

实测（Node 复刻前端逻辑，用本机真实 `/channels`）：

| 操作 | 结果 |
|---|---|
| 选已在第 1 步的小力孩模型 | 弹提示，两步都没被改动 |
| 选未用过的新模型 | 第 2 步正常改成它，选择器关闭 |

## 1.7.2 — 2026-11-25

### 修「加一步，格子闪一下就没了」——真因终于找到（用户推断正确）

用户的推断完全正确：**小力孩只有一个模型，没法往下选同渠道的下一个**。

完整链路：

1. `addStep` 取「上一步所在渠道的下一个模型」= `models[1]`；当该渠道**可用模型不足 2 个**时
   回落成 `last.m` ⇒ **造出与上一步完全相同的一步**；
2. 后端 `normalizeCombos` 会**去重**（`seenMember`）⇒ 重复的那一步被**静默丢弃**；
3. 保存回来的链路少一步 ⇒ 前端 `__feedRoutes` 用服务端数据重画
   ⇒ **刚加的那一行消失** —— 正是「闪一下就没了」。

两个渠道会踩中：**小力孩**（总共 1 个模型）与**魔搭**（30 个模型曾被整体禁用，可用数 = 0）。
其它渠道可用模型 ≥ 2，所以正常 —— 与用户观察完全一致。

**修**（`lib/ui/zhishu.html`）：

- 新增 `pickUnusedModel(usedKeys, lastCh, lastModel)`：**在整条链路里挑一个还没用过的可用模型**；
  同渠道有就用同渠道的下一个，没有就换别的渠道（跳过冻结渠道与已关闭模型）。
  可用模型全部用完时**如实提示**「可用模型都已经在这条链路里了」，不再偷偷加一步再让它闪没。
- `__routesSave`：**保存失败时不再刷新**。原来两个请求都 `.catch(() => null)` 且无条件
  `Promise.all(jobs).then(after)` ⇒ 即使后端拒绝（409 / 去重少一步），`after()` 照样
  `refreshRoutesPicker()` ⇒ 用服务端旧数据覆盖本地 ⇒ 新行凭空消失且界面零报错。
  现在失败就保留本地状态并明确报错。

### 魔搭（ModelScope）的 30 个模型已恢复

`state.json` 里 `disabledModels.modelscope` 有 **30 条全为 true**（= 整个目录被拉黑），
`providerClosed.modelscope` 却为空 —— 于是派生判据「黑名单覆盖全目录 ⇒ 该渠道视为关闭」
成立，模型选择器里**一个模型都没有**。

已通过插件自己的端点恢复（`PATCH /dsh/channels/modelscope/models/<id> {enabled:true}` × 30），
现在 `models` 30 个、`off` 0 个。界面上的对应操作是「模型管理 → 全部开启」。

## 1.7.1 — 2026-11-25

### 1. 控制面与推理面分离：关网关后再也锁不死自己

真实事故：用户在另一台手机上关掉「启用本机网关」，之后**再也进不去插件控制页**
（`/ui` 与 `/dsh/*` 都由那个 HTTP 服务提供，服务一关就全没了），只能改状态文件恢复。

- `openai-gateway/runtime.js`：`convergeOnce` 的判据从
  `isGatewayEnabled(env) && desiredEnabled` 改成只认 `env` —— **服务进程常驻**；
- `openai-gateway/server.js`：新增推理面闸门，开关关闭时 `/v1` 与 `/v1/*` 一律回
  **503 `GATEWAY_DISABLED`**（带一句「控制页仍可用」），`/ui` 与 `/dsh/*` 照常；
- `openai-gateway/index.js`：注入 `isInferenceEnabled`（函数式，读 runtime 的当前期望态，
  翻转后**下一次请求**即生效，不需要重建实例）。

结论：**「不提供推理」与「不提供控制面」是两件事**，前者可以关，后者不该关。

### 2. 网关设置收敛补漏

`saveGateway`（网页端 PATCH `/gateway`）原来只写期望值、**不调收敛** ⇒
点「允许局域网访问」后地址不换绑。现在显式 `await applyGatewayDesiredState()`。

### 3. 本机地址 / 局域网地址分开给

`/dsh/gateway` 新增 `localBaseUrl`、`lanBaseUrl`、`lanAddress`、`port`：

- `localBaseUrl` 恒为 `http://127.0.0.1:<port>/v1`；
- `lanBaseUrl` 用本机网卡 IPv4（`os.networkInterfaces()`，跳过回环与 169.254 自分配，
  优先 192.168.* > 10.*）；
- 读不到时 `lanBaseUrl` 为 `null`，界面显示**示例** `http://192.168.x.x:8326/v1` 并说明去哪查，
  绝不编数字。

本机实测：`wlan0` = 192.168.31.157 ⇒ `http://192.168.31.157:8326/v1`。

### 4. 设备 Key 分作用域（本机 / 局域网）

- `device-keys.js`：新增 `scope: 'local' | 'lan'`；**老记录一律按 `lan`**
  （升级前「哪台设备都能连」的行为不变，已有 Key 不会被悄悄降权）。
- `server.js` 鉴权：`local` 作用域的 Key **只在回环请求上有效**，从局域网打进来直接拒
  —— 否则「本机 Key」等于「局域网 Key」，分了也没意义。
- `POST /devices` 接受 `{name, scope}`；RPC `device.add` 同步支持。
- 界面：设备列表每行标注「本机 / 局域网」，新增时可选作用域。

### 5. 界面文案

- 明确写出「关掉只停调用模型这一面，本页永远进得来」；
- 静态 IP 建议：DHCP 换地址后另一台设备填的局域网地址会失效，表现为「突然连不上」，
  建议给这台手机在路由器里按 MAC 绑定固定 IP。
- **依赖关系写进界面**（用户 2026-11-25 问「不是要本机开了、局域网开了才有用吗」）：
  「允许局域网访问」只是把本机网关**多绑一张网卡**，不能单独工作。局域网段落按三态渲染：
  ① 本机网关关 → 「不可用（先打开『启用本机网关』）」并说明所有地址都回 503；
  ② 本机开 + 局域网关 → 「未开启（打开后才有）」；
  ③ 两个都开 → 显示真实地址。

## 1.7.0 — 2026-11-25

### 「选模型闪一下就没」第二次返工：400ms 时间窗被证伪，改成语义判据 + 减量

1.6.9 的 400ms 时间窗用户实测**仍然闪**。原因：打开选择器要往 `#mpBody` 塞 144 个
chip（约 2.7 万字符），手机上主流程被占住几百毫秒，那一发**尾随 click 被排到渲染
结束之后**才派发 —— 早已超过 400ms，时间窗形同虚设。任何「多久之后」的判据都会
被渲染耗时推翻。

两处改：

1. **遮罩关闭改成语义判据**：`pointerdown`（capture 阶段）记录「这次按下的落点是不是
   遮罩本身」（`window.__pdOnMask`）。点 chip/按钮打开面板时落点在 chip 上，
   尾随 click 落到遮罩时判据为 false ⇒ 不关；真正点遮罩空白处会产生新的
   pointerdown ⇒ 正常关闭。时间无关，不再受渲染耗时影响。

2. **减少首屏渲染量**（真正的根因侧）：
   - 每个渠道折成一个可点的行（名称 + 模型数 + 箭头），**只有当前步骤的渠道默认展开**；
   - 折叠的渠道**完全不生成 chip DOM**（不是 `display:none` —— 那样照样要解析、
     照样建节点，省不下耗时）；
   - 展开时才拼该渠道的 chip，并用**一个**事件委托替代 144 个 `onclick` 闭包
     （顺带修掉「展开后新生成的 chip 收不到事件」）。

实测（本机真实 `/channels` 数据）：首屏 HTML 由 **27 000 → 9 478** 字符，
chip 节点由 **144 → 30**，渠道行 11。

## 1.6.9 — 2026-11-25

### 1. 紧急修：1.6.5 的 TDZ 让 `/dsh/channels` 整表空洞（用户：所有渠道都看不到了）

真因是**变量声明顺序**，不是逻辑：

```js
const counts = frozenCh ? … : countAccountStates(…)   // 1.6.5 写的：先用
…
const frozenCh = channelOptsStore.isFrozen(d.id);      // 声明在后
```

`frozenCh` 在 `counts` 之后才 `const` 声明 ⇒ **TDZ ReferenceError** ⇒ 被每个渠道
自己的 `try/catch` 吞掉（那段 catch 的初衷是「一个渠道坏了不拖垮整表」）⇒
`out[di]` 恒为 `undefined` ⇒ `/dsh/channels` 回来一整排空洞 ⇒ 前端
`applyChannels` 拿到带洞的数组 ⇒ 界面「渠道未接入 / 所有渠道都看不到」。

**代价**：这类错误不会被任何一个渠道报出来，只能靠静态检查发现。
已把 `frozenCh` 提到 `counts` 之前，并加了一个「声明早于使用」的静态检查
（按 `async channels(options)` 的函数体逐个 const/let 比对行列号）。

### 2. 修「链路选模型，格子闪一下就没」——真因找到了

用户线索决定性地排除了我之前两个猜测：**点得足够快就能选上并留住**。

真因是**手机上那发尾随 click**：

```
touchstart → touchend → [遮罩 show] → click 落在刚出现的遮罩上 → maskTap() → closeSheets()
```

遮罩是在 `touchend` 之后才被加上 `show` 的，而浏览器随后派发的 `click`
正好命中它 ⇒ 面板立刻被自己关掉。手指停得比 click 快，就能赶在关闭前点到 chip
—— 完全对上「闪一下、点得快能留住」。

**与模型数无关的旁证**：用户在 1.4.2 上把链路加到 20 多个模型也会犯 ——
步骤一多，抽屉高度变化，手指落点更容易压到遮罩上。

**改**：`openSheet` / `pickModel` 打开面板时记 `window.__sheetOpenedAt`，
`maskTap()` 在 400ms 内一律忽略。

（1.6.8 的三条改动保留，它们不是这条 bug 的病因，但确实修掉了「异步回调重建
链路抽屉」「索引失效导致 chip 点击抛错」两个真实隐患。）

## 1.6.8 — 2026-11-25

### 修「链路选模型，弹层闪一下就没」（按用户实测线索定位，第 3 版）

用户实测线索（决定性）：**闪的那一瞬间快速点下去，可以选中并保留**。这说明 DOM 确实
建好了，只是随后被别的东西收掉/重建 —— 不是数据问题。且**只有魔搭与小力孩会犯**，
另一台 1.4.2 的手机上没有这两个渠道，所以旧版一直没暴露。

三处真因，全部与「异步回调不管时序，照样重画链路抽屉」有关：

1. **`render()` 没有重入守卫**。`addStep` 加完步骤立刻 `probeRoute`，回调里
   `__rerenderRoutes()`；`__routesSave` 完成后 `refreshRoutesPicker()` →
   `__feedRoutes()` → `render()`。两个回调都会把 `#routeBody` 整个重建，
   而选择器是盖在它上面的另一层 —— 手机上一次重建 144 个 chip + 14 步链路，
   表现为「闪一下然后没了」。
   **改**：`render()` 先 `pickerOpen()`，开着就只置 `pendingRender` 并 return；
   `closeModelPicker` 里调 `__flushPendingRender()` 补画。

2. **`pick` 只按索引定位**。`__feedRoutes` 会 `ROUTES.length=0` 后整体替换，
   索引立刻失效 ⇒ chip 的 `onclick` 里 `ROUTES[pick.c].steps[pick.s]=…` 抛
   `Cannot read properties of undefined` ⇒ 整段脚本中断 ⇒ 选择器跟着消失。
   **改**：`pick` 同时记 `rid`（链路 id）、`rm`（模型 id）、`ch`（渠道 id），
   点击时按 `rid` 重新定位链路、按 `rm` 定位步骤，索引只作兜底；
   定位失败**如实 toast**，不再静默崩。

3. **当前步骤的渠道会被整组过滤掉**（用户报「选了小力孩，渠道从 16 个变 15 个」）。
   判据是「可选模型数为 0 就整组不画」，而小力孩只有 1 个模型，
   一旦它被后台刷新成 `off`，整组消失且再也选不回来。
   **改**：当前步骤所属渠道永不被过滤，模型为空时用 `cur.m` 占位。

### 实测记录（改前，Node 复刻前端逻辑）

用这台机器的真实 `/channels` 跑 `pickModel(0,0)`：不抛异常、27000 字符、
144 chip、11 渠道组，魔搭与小力孩的 chip 都在 —— 数据层无问题，
佐证了「闪」发生在渲染/时序层，而不是数据层。

## 1.6.7 — 2026-11-25

### 幸运儿卡片：只压外框，不压字（修正 1.6.6）

用户当场回：「你也不要把它压太小啊，太小了，它那个字都展示不全，鬼知道它的作用。」

1.6.6 把「太大」和「字多」当成一件事一起缩了 —— 字号 13.5→11.5、副标题 10.5→9.5，
还把解释压成「已开启 · 临期优先」四个字塞进 `title`（手机上长按出提示没人会做）。

现在分开处理：

- **外框**保持紧凑：`padding 9px 11px`、圆角 12px、背景更淡；
- **字号回到可读区间**：标题 13px，说明 11px / 行高 1.5，允许换行不 ellipsis；
- **说明写全**：「已开启：候选按『临期升序』排 —— 越早作废的额度先用掉，同档再挑便宜的」。

## 1.6.6 — 2026-11-25

### 内置「幸运儿」卡片压成一行（用户：太大了，看了难受）

它本来只是一句选号策略说明（`aggregateOrderMode` 的临期优先），却套着跟自建链路
一模一样的整张卡片：标题 + 「内置 · 排在最后 · 已开启（按临期升序选号）」+ 一整段解释，
比真正可编辑的链路还高。

改成紧凑卡片（`.rt-card.rt-builtin`）：

- 内边距 12px → `8px 10px`，圆角 14px → 11px，背景更淡；
- 标题 13.5px → 11.5px，副标题 10.5px → 9.5px；
- 状态只留一句「已开启 · 临期优先」/「已关闭 · 手工顺序」，完整解释挪到 `title`；
- 「内置」标签 10px → 9px，透明度降低。

高度从两行框体降到一行，开关和说明仍在原位。

## 1.6.5 — 2026-11-25

### 1. 修「点链路步骤，选模型的格子闪一下就没了」（用户报障）

根因是**两个抽屉同时开着**：`pickModel()` 直接给 `#modelSheet` 加 `show`，
而底下的路由链路抽屉还开着。`.sheet` 全都是 `bottom:0` 的同一位置，
选择器一出现就被压在下面 —— 用户看到的就是「闪一下」。

第二个 / 第八个步骤时才炸，是因为链路内容变高、盖得最严。

修法三处：

- `pickModel()` 先 `closeSheets()` 再开选择器，**不叠层**；
- 选完模型 `closeModelPicker(true)` 显式回到路由抽屉（原先 `below` 恒为空，
  会连链路面板一起关掉）；
- 加一步 / 换模型后的重绘只在**路由抽屉确实开着**时才跑。

`v1.4.2` 没有这几行（`pickModel` 那版还是旧的叠层写法），所以另一台手机正常。

### 2. 总览的账号数与总积分排除冻结渠道（用户要求）

冻结 = 「管理渠道」里关掉（不连接、不领取、界面隐藏）。既然渠道都从界面消失了，
它的积分和账号数不该还算在那个大数字里。

- `/stats/overview`：`total` 只累加未冻结渠道；`accounts.total` 同样排除；
- `/channels`：冻结渠道的 `accounts/* 状态计数` 与 `pts` 一律记 0 ——
  否则会出现「卡片上有分、总积分里没有」的分叉。

账号本身**不删**，解冻后立刻回来。实测冻结渠道里有一个 400 分的
（`minimaxintl`），这条改动会把它从总积分里拿掉。

⚠️ 「显示 / 隐藏」仍然只影响界面，**不影响**统计（用户 2026-11-25 明确区分）。

## 1.6.4 — 2026-11-24

### 国际版「网页会话」从隐藏环境变量变成面板开关（用户要求）

原实现只认 `DSH_WORKBUDDY_INTL_WEB_SESSION=1` —— 一个只写在源码注释里的开关，
用户问「为什么不做个开关？就隐藏的」。现在：

- `auto-checkin.json` 新增 `intlWebSession`（默认 **false**，只有显式 true 才算开）；
- 自动签到抽屉里多一行「国际版补一发网页会话」，保存时单独发一条 PATCH；
- **环境变量仍有效，关系是「或」** —— 面板误关不会抹掉运维设的环境开关；
- 启动时把开关推给执行层，避免「上次开着、重启后失效」。

### 为什么国际版需要这一发

实测（2026-11-24，账号 fjy54188）`POST /v2/billing/meter/checkin-activity-status` 返回：

```json
{"active":false,"today_checked_in":false,"streak_days":0,"daily_credit":100,"activity_name":""}
```

即**活动未开**（`active:false`、活动名为空）。这种情况下签到端点回 `41000`，
积分改由「当日活跃」异步发放，而 `/v2/report` 上报与 `/activity/growth/streak` 只开连登、
不进「当日活跃」计数 —— 只有 `POST /console/as/conversations/` 那一发才算。

## 1.6.3 — 2026-11-24

### 自检里把渠道明细直接铺出来（用户：别让我去点，点不出来）

`/doctor` 那一行下面常驻一行胶囊，每枚一个渠道：账号数 + 异常角标（`停用N` / `冷却N` / `封N`）。
不靠点击展开 —— 手机上的折叠交互既是多余的一步，也是这次「点也点不出来」的由来。

```
✓ 运行时诊断   24 个账号 · 冷却 1 · 被封 1 · 自动签到开
   buddy 1   qodercn 2 · 停用1 冷却1   toter 4 · 封1   …
```

### 加页面构建戳，专治「你看到的不是新版 HTML」

自检面板标题旁多一枚 `build 1.6.3` 小字。用户报「自检里没有运行时诊断那一行」时，
一眼就能分出两种情况：**功能没做**（新版也是 9 条）还是**页面没刷**（戳还是旧的）。
插件面板里的 iframe 不会因为插件重启而自动重载，这一枚戳就是给那种状态准备的。

## 1.6.2 — 2026-11-24

### 修 `/doctor` 500：`listAllAccounts()` 是 async，首版没 `await`

真机第一次点自检就现形：`pool.listAllAccounts is not a function or its return value is not iterable`。
原因是 `listAllAccounts()` 返回 Promise，`for (const account of pool.listAllAccounts())`
把 Promise 塞进了 for...of。

同一个坑在 `lib/index.js:1211` 已经踩过并留了注释，这版又复现了一次 —— 补 `await`，
并给每条账号加了 `null/非对象` 守卫：单条脏数据只该损失那一条，不该让整份诊断 500。

## 1.6.1 — 2026-11-24

### `/doctor` 接进「自检」流程（用户要求：加到健康检测里）

`lib/ui/zhishu.html` 的自检清单（`CHECKS`）新增一行 `运行时诊断`，排在「网关健康」之后：

```
✓ 网关健康      运行中 · 29 模型 / 31 供应商
✓ 运行时诊断    24 个账号 · 冷却 2 · 被封 1 · 停用 1 · 自动签到开
· 网关状态      …
```

**为什么加在自检里、而不是并进 `/health`**：

- 自检是**按需**跑的一次性流程（用户点「自检」才逐条走），多一条不增加任何常驻开销；
- `/health` 是页面加载时**自动跑一次**的那条，它只该回答「接口通不通」。把账号聚合塞进去，
  一旦变慢就会被判成「接口连不上」—— 那条路径上已经有过 8 秒误判史（见 `health()` 里的注释）。
- 结论：**健康 = 通不通，自检 = 里边是什么状态**，两件事分开。

自检条目只报异常角标：冷却 / 被封 / 停用，正常的渠道行不刷屏。

## 1.6.0 — 2026-11-24

### `doctor` 扩到运行时（用户要求「有用就加」）

1.5.0 的 `doctor` 只读磁盘，看不到「此刻」：几个号在冷却、自动签到开没开、被封的号有没有。
补上这一段：

- 新增 `GET /dsh/doctor`（`lib/openai-gateway/server.js` 路由 + `lib/index.js` 的
  `uiBridge.doctor()`），返回账号总量 / 启用 / 冷却中 / 被封，按渠道分组，外加
  `usage.autoCheckin` 的开关与最后一天、以及 `/health` 的模型数。
- **零网络**：账号表是池的内存副本（`listAllAccounts()`），自动签到走本地读写。
  诊断命令一旦开始打上游，跑一次就可能烧积分或卡 30 秒，那它就不会被随手用了。
- **不含凭据值**：只有 id / provider / 昵称 / 冷却到期时刻 / 封号标记。

`lib/doctor.js` 侧：

- 新增「运行时」段，渠道行只列有异常的角标（`冷却 N` / `封 N` / `停用 N`），正常的行保持干净。
- 探活端点从 `/v1/models` 换成 `/dsh/health`：前者要遍历全部渠道目录（实测 >4s，手机上一跑就超时），
  后者内部已有 2 秒兜底，是这条链路上唯一有上界的端点。
- 应用没启动 / 插件是旧版（404）时这一段**降级成一句说明**，其余输出不受影响。

自测：`JY_DOCTOR_URL` + `JY_DOCTOR_KEY` 两个环境变量可指向桩服务验证渲染，
正常路径永远是本地网关。

## 1.5.0 — 2026-11-24

### 1. 删掉右侧栏「Token 用量」标签页（用户要求）

聊天界面右上角面板里那个 `JY First! Token 用量` 入口整块移除：`sidebarRightTabs` 注册、
`guide` 引导项、`sidebar.right.pane.tab` 槽位组件全部删除（`lib/client/jet-hub.js` 减 57 行）。

保留的是**输入框上方胶囊里的用量读数**和 `TokenLedgerPanel` 本体 —— 删的只是「右侧栏那一页」。

判据：`apply` 行为日志从 23 条降到 20 条，消失的正是
`ctx.get-prop:inject` ×2 + `call:ctx.inject`（即 `ctx.inject(["sidebarRightTabs"], …)`）。
基线随之换成 `tools/verify/baseline/apply-log.v1.5.0.txt`（指纹 `cbc27f6b3ecaad31`）。

### 2. 新增 `doctor` 诊断命令（学自 dsh-xdpool）

```sh
node lib/doctor.js          # 或 npm run doctor / dsh plugin --profile web exec dsh-aggregation-free-jy
node lib/doctor.js --json
```

打印：插件身份与 `engines.node`、`DSH_HOME`、凭据库按渠道的**引用条数**（只有键名）、
`jet-hub/` 状态文档清单（大小 + 修改时间）、本地网关 `/v1/models` 探活结果。

三条设计约束（照抄 xdpool 的理由，不是我自己想的）：

- **只用 node 内置模块，不 import 插件 host 侧代码** —— `lib/index.js` 依赖宿主包，
  在宿主 node_modules 之外 import 不进来，一个跑不起来的诊断命令比没有更糟。
- **不打印任何凭据值**，所以整份报告可以直接贴出来排查。
- **纯只读**，不写文件。

### 3. 没做的两项（理由）

- **sticky 账号分配**：插件已有按会话的亲和选择（`orderAccountsForSession` /
  `getAvailableAccountForSession`，rendezvous 哈希 + 溢出阈值），与 xdpool 的 `sticky`
  是同一目的（保住上游按账号隔离的 prompt 缓存）。再叠一层只会产生两个真相，
  要改就改那一个，另开一版做。
- **错误分类细分**：插件已是**按渠道**分类（`accioFailureClassOf` 的
  `quota/rate/auth/other`、`classifyBaizhiError`、marvis 的 `risk` 等），
  并不缺 xdpool 那一层；统一成跨渠道枚举属于重构，风险高于收益。

## 1.0.0 — 2026-11-23

第一个独立身份版本。**只改身份，不动逻辑**：功能与 `dsh-providers-fjy@2.29.261118` 逐字一致（`lib/` 目录 diff 为空）。

### 身份改动（6 处）

| # | 文件 | 改动 |
|---|---|---|
| 1 | `package.json` | `name` → `dsh-providers-jy`；`version` → `1.0.0`；`description` / `author` / `keywords` 重写；删 `repository` |
| 2 | `package.json` | `scripts` 清空（原先的 `tsc` / `scripts/*.mjs` / `plugin-src` 构建链在本机不存在，保留会让 `npm pack` 因 `prepare` 失败而打不出包） |
| 3 | `package.json` | `files` 改为 `lib` / `locale/*.json` / `cordis.patch.yml` / `README.md` / `icon.svg` / `docs`（原先指向不存在的 `docs/DETAIL.md`） |
| 4 | `cordis.patch.yml` | `name` → `dsh-providers-jy`；**行 id `codearts-auth` 保持不变**（它是其它 patch 引用本行的锚点） |
| 5 | `lib/client/jet-hub.js:2` | bundle `id` → `dsh-providers-jy` |
| 6 | `lib/client/jet-hub.js:2668` / `:21100` | `PLUGIN_ID`、`plugins.bundle.config` slot `key` → `dsh-providers-jy` |

### 刻意不动

`SCHEMA='dsh-providers-fjy/...'`（8 处）、`Symbol.for('dsh-providers-fjy/loginNeedsExternalAction')`、客户端 `LEDGER_TAB_ID='dsh-providers-fjy/ledger'`、`lib/index.js` 导出的插件名 `codearts-auth`。

理由：数据文件名不由包名派生、读取不按 schema 过滤 → 改名不影响已有账号/积分/账本；`LEDGER_TAB_ID` 被侧栏座位配置引用；插件名与行 id 决定热加载做法（`include:codearts-auth`），单独改没有收益。

### 为什么这 5 处必须一起改

`@deepseek-ai/dsh-client-modules` 用**包名**当客户端模块注册键：`import(specifier)` → `graphRows.get(id)`，bundle 的 `id` 必须等于该行 id；`plugins.bundle.config` slot 也按 `entryKey: pkg.name` 派发。少改一处 → 客户端模块找不到注册项，控件（胶囊/面板）直接消失。

### 验证

- 341 个 `lib/**/*.js` 全部 `node --check` 通过。
- 身份一致性脚本：`package.json` / `cordis.patch.yml` / bundle `id` / `PLUGIN_ID` / slot `key` 五处同名。
- `npm pack --ignore-scripts`：4.3 MB / 352 文件；无 `node_modules`、`.bak`、`.tmp`、凭据、绝对路径。
- pnpm 安装 tgz 到空工程 → `dsh-providers-jy@1.0.0` 装上，`import.meta.resolve` 两个 exports 都对。
- 补齐 peer 后真实 `import` → 顶层求值成功，导出 `Config/apply/inject/makeReadImage/.../name/probeById`。
- 用包内代码起网关（`DSH_OPENAI_GATEWAY_PORT=18326`）→ `/ui` 返回 504 744 字节、含「账号中枢」。

### 未验证（需要 App 重启才能做）

侧栏出现、RPC 实调、真机网关 8326、各渠道重新登录。见 `tools/switch-to-jy.sh` 与 `tools/rollback.sh`。

## 1.1.0 — 2026-11-23

### 删掉客户端 bundle 的死代码（−12 346 行，−58.2%）

`lib/client/jet-hub.js`：21 210 行 → 8 864 行；1.15 MB → 0.61 MB。

做法：`tools/verify/dead-code.mjs` 从 bundle 的唯一入口出发做可达性分析（顶层作用域 = factory 体；根 = `apply` / `inject` / `name` / `module.exports` 那条导出语句），把「从入口永远走不到」的 273 条顶层声明整条删除，并连带吞掉紧挨在上的注释块。

删掉的主体是**旧 React 面板子树**：`JetHubPage`（1 221 行）、`ProviderPanel`（2 720 行）、以及它们的 20 多个子组件、旧设置弹窗、旧模型选择器、旧排序/拖拽辅助函数。当前界面走的是 `JetHubPanelEntryCard` + iframe(`/ui/zhishu.html`)，这条链完全没动。

### 为什么敢删（四道校验，全部通过）

1. **可达性**：从 `apply` 出发 298 条声明可达，273 条不可达；不可达里没有 `apply` 的任何出边。
2. **悬空引用扫描**：删掉的 273 个名字在删完的文件里**一次都不再出现** —— 不存在「活代码引用了被删符号」。
3. **副作用审查**：逐条看被删语句的初始化表达式，全部是 `Object.freeze([...])`、`__toESM(require("react"))`、`withErrorBoundary(...)` 这类纯构造，没有会执行注册/写入的语句。
4. **行为对齐**：用记录型 mock ctx 跑 `apply()`，删前删后日志**逐行一致**（23 条：2 effect / 6 slots.inject / 5 slots.register / 3 ctx 属性 / 2 rpc），指纹同为 `ebcdce2d4d43acec`；bundle 在模拟宿主里仍能求值，导出面仍是 `apply` / `inject` / `name`。


### 与 1.0.0 的差异只有删除

`diff` 两个版本的 `jet-hub.js`：**新增 0 行、删除 12 346 行**；样式字符串 `STYLES`（171 125 字符）**逐字相同**，所以外观零风险。

基线留档：`tools/verify/baseline/apply-log.v1.0.0.txt`、`tools/verify/baseline/deadcode.v1.0.0.txt`。

### 没动

服务端 `lib/*.js` 一行未改；`lib/ui/zhishu.html` 未改；胶囊样式（`--capv` 55 处、`dim-jh-cap` 134 处）与删前逐字相同。

## 1.2.0 — 2026-11-23

### `/dsh/channels` 打开慢：串行拉目录 → 并发（6.9s → 待实测）

根因：`channels()` 对 23 个未冻结渠道**串行** `await ctx.llm.listModels()`。缓存过期/上游慢时每个会真打网络（30s 级超时闸门），串行 = 耗时相加。实测基线 `/dsh/channels` 5 次平均 **6.91s**，其余接口均毫秒级 —— 这是打开账号中枢界面慢的全部来源。

改法：`lib/index.js` 的 `channels()` 一个函数内部，`for...of` + `push` 改为 `Promise.all(channelDefs.map(async (d, di) => ...))` + 定长数组按索引写入保序。循环体逻辑逐字未动。

并发安全依据：
- `RemoteCatalogGate` 自带 `inFlight` 并发去重（就是为并发设计的）。
- `acctBalBusy.add/delete` / `acctBal.get` 同步原子，JS 单线程无竞态。
- `refreshAccountBalance` 本就是 fire-and-forget 设计，并发调用是它的正常用法。
- 失败渠道的 `undefined` 槽位用 `filter` 去掉，与串行版「整条跳过」逐字同义；顺序按 registry 索引保持不变（前端依赖顺序）。

**注意：这次提速只是"并发等待"，不是"渐进式填充"。** 界面仍需等所有渠道返回才整体渲染，只是从 6.9s 降到约 1~2s。真正的秒开（骨架先出、模型名后填）是方案 B，未做。

回归：语法/Mock/导出/死代码/客户端 apply 指纹全过；真机隔离比对与耗时见下方实测。

## 1.3.0 — 2026-11-23

### 方案 B 秒开：渠道骨架先渲染，模型目录后台补齐

延续 1.2.0 的并发优化。1.2.0 已把 `/dsh/channels` 从 6.9s 降到冷启 3.5s / 日常 1.2~1.8s；但首屏必须等全部渠道的模型目录拉完才渲染，冷启动仍要等 3.5s。方案 B 把这一步也去掉：

**后端**（`lib/index.js` + `lib/openai-gateway/server.js`）
- `channels(options)` 支持 `options.skeleton`：跳过两处上游目录加载（`ctx.llm.listModels` / `adapter.listAllModels`），只返回账号/余额/开关/今日用量等骨架字段。非 skeleton 路径逐字不变。
- 新增 HTTP 路由 `GET /dsh/channels/skeleton`。老 bridge 无 skeleton 能力时回退完整 channels。

**前端**（`lib/ui/zhishu.html`）
- `bootLive()` 的 t2 改为两段：先 `/channels/skeleton` 毫秒级渲染整页（模型此刻为空），`done.ch=1` 让首屏不再等；后台再拉完整 `/channels`，回来后整体 apply 覆盖，把模型名/列表补齐。补模型失败保留骨架、内容不丢。
- 老后端没有 skeleton 端点（404）时 catch 回退到原来的完整 `/channels`。
- `loadChannels()`（DOMContentLoaded 那条）也改走 skeleton，去掉一次重复的慢请求。

**实测**（隔离环境真实启动）：
- `/channels/skeleton`：0.005~0.035s（对比完整端点冷启 3.5s）
- 骨架与完整的**非模型字段差异 0**，渠道数 31、顺序一致
- 有账号的 opencode 渠道：完整 models=9、骨架 models=0（证明 skeleton 只清模型、其余不动）

**体验**：进去立刻看到所有渠道卡片/账号/余额/用量；模型名在 0.5~3s 内逐个补齐，不阻塞操作。冷启动最明显，缓存热时几乎瞬间。

**安全**：只动 channels 周边（骨架端点 + 前端两段加载），未碰 cordis.patch.yml / bundle id / 插件加载链 / 任何注册不变式。工作区与线上安装副本的硬链已全部打破，改动不会串到线上。

tgz 产物见 `dsh-providers-jy-1.3.0.tgz`。

## 1.3.1 — 2026-11-23

### 真正的「正在加载账号中枢」卡顿：gateway.getEnabled 跳过目录采集

排查纠正：用户说的慢是点开插件时客户端 iframe 的「正在加载账号中枢…」占位，不是页面内渠道列表。该占位消失条件 = `ZhishuFrame` 的 `rpcCall("gateway.getEnabled")` 返回（jet-hub.js:5609）。这个 RPC 里 `collectGatewayCatalog` 冷启全量拉所有渠道目录（实测 `/v1/models` 6.9s），才是几秒卡顿的真凶——与 channels/方案 A/B 无关。

改法（只加可选分支，设置页完整调用不变）：
- `jet-hub-rpc.js`：`gateway.getEnabled` 支持 `payload.light`，light 时 `models: []`，跳过目录采集。该 RPC 全仓只有 ZhishuFrame 一处调用，设置页网关模型走独立 HTTP 端点、不读此字段，零损失。
- `client/jet-hub.js`：`ZhishuFrame` 调用改传 `{ light: true }`。

验证：静态确认 light 分支绕过 collectGatewayCatalog；客户端求值/apply 指纹 `ebcdce2d4d43acec` 无回归；两个文件语法通过。真机 RPC 通道因认证方式无法在隔离环境直接打，靠因果链 + 静态证据（向用户如实说明）。

回滚点：`/root/workspace/_backups/20261123-232313_light模式前/restore.sh`。

## 1.4.0 — 2026-11-24

### 包名与界面品牌彻底独立

- **包名**：`dsh-providers-jy` → `dsh-aggregation-free-jy`。身份链五处同步：package.json.name、cordis.patch.yml.name、客户端 bundle id / PLUGIN_ID / plugins.bundle.config slot key。
- **界面品牌**：所有用户可见的 `FJY First!` → `JY First!`（客户端 7 处：报错文案、providerLabel 默认、账号为空提示、侧栏 label、设置 section label、GUIDE_TITLE、CARD_DESC；面板 zhishu.html 品牌 tag + logo title）；插件管理器列表标题 `locale/*.json meta.title` 的 `Jet Hub` → `JY First!`。

**刻意保留**（内部标识，用户不可见，改了破坏兼容）：Cordis fiber 名 `codearts-auth`、patch 行 id `codearts-auth`、所有 SCHEMA（`dsh-providers-fjy/*` 与 `dsh-codearts-auth/*`）、`Symbol.for('dsh-providers-fjy/loginNeedsExternalAction')`、`LEDGER_TAB_ID`、`fjy-` 设备 key 前缀、所有作为渠道业务 id 的 `codearts`（CodeArts 华为云渠道）。

**验证**：341 个 js 语法全过；身份五处一致、patch 锚点保留；内部标识/渠道标识未误伤；客户端 bundle 用新 id 求值 OK；apply 注册日志 diff 仅一行（slot key 换新名），无结构变化；服务端回归全绿（死代码仍 49 行）。两个子代理独立排查结论一致。

切换：`tools/switch-to-aggregation.sh`（--dry 已过）；回滚 `tools/rollback-aggregation.sh <回滚点>`；重启后 `tools/verify-aggregation.sh`。

### 1.4.0 附加修复：领取界面反复刷新（inactive-only 渠道不该重试）

**现象**：QODER / WorkBuddy 国际版显示「未开启」（其实账号没禁用），但自动签到每分钟退避重试、每次还是那样，领取详情「积分今日」数字反复跳。

**根因**：渠道层故意把"上游无可领活动"归成 inactive 而非 failed（设计上就是为了避免重试，`credits.js` 注释明确）。但 `computeClaimSummary` 汇总时丢掉了 inactive 的原因，`auto-checkin.js` 的 `lagging` 判定没把"inactive-only（有账号但全无可领）"排除 → 判成待补 → 退避重试死循环。

**修法**（3 处小改）：
- `qoder-credits.js`：仅「等今天 10:00 刷新」那类 inactive 加 `coversToday:false`（结构化信号）。
- `jet-hub-rpc.js`：`computeClaimSummary` 新增 `inactiveRetryable` 计数（coversToday===false 的 inactive）。
- `auto-checkin.js`：`coversToday===0 && claimed===0 && alreadyClaimed===0 && inactiveRetryable===0` 的渠道归入 `unretryable`，不进待补。

**效果**：WorkBuddy 那种"当天没活动"不再重试；Qoder"等刷新"仍保留重试（不漏领）；Qoder"未开通"（要用户去官方客户端）也不再空转。界面文案「未开启」按用户要求暂不改。

**验证**：computeClaimSummary 四场景（mock）字段正确；auto-checkin 集成 mock 三场景——A: inactive-only 不写 pendingSlot（不重试）/ B: 等刷新保留 pendingSlot（重试）/ C: 全 inactive 走退避不待补；全量回归绿。

## 1.4.1 — 2026-11-24

### 修复：领取详情里同一条「+0 / −0」记录被无限追加

**现象**（用户实测）：领取详情「积分」区出现 `−0` 记录、「领取」区出现 `+0` 记录，每隔几分钟多一条，越积越多；两个渠道（QODER、WorkBuddy 国际版）反复如此。

**两个独立缺陷叠加**：

1. **明细账无条件堆叠**（`lib/jet-hub-rpc.js` → `lib/records-ledger.js`）
   `recordClaimOutcomes` 对**所有** outcome 都写一条 90 天明细（含 `inactive`）。自动签到每轮重试都会再调一次 claim，于是同一账号每轮多一条 `amount: 0` 的记录；`claims.detail` 又是**按条重建**回执 ⇒ `inactive` 计数按条累加，2 个账号会显示成 10 次「未开启」。
   修法：`recordDetail` 新增 `dedupeBy` 去重键；`inactive` / `failed` 这类**恒为 0 金额的状态**按「渠道+账号+状态」覆盖旧条；真到账（`claimed` / `already-claimed`）不传键，逐笔保留（金额不同，合并会算错）。

2. **「不可领」不跨轮次记忆**（`lib/auto-checkin.js`）
   上一版（1.4.0）把 inactive-only 渠道排除出了 `lagging`，但没有**记下来**。于是每一轮退避重试仍然重新 claim 它们——网络请求照发、明细照写。
   修法：新增持久化字段 `unretryableSlots`（与 `providerSlots` **分开**，混用会把「全都没活动」误判成「今天已跑完」并推进水位线 ⇒ 漏领一整天）；`proven.size === 0` 的早退分支也补上写入。

**覆盖范围**：不只这两个渠道。全仓返回 `inactive` 的还有 `codearts`（2 处）、`codely`、`doubao`、`lobsterai`（2 处）、`qoder`（未开通/无活动/等刷新 3 种）。修复做在 auto-checkin 与明细层，对全部渠道生效。

**保留的例外**：Qoder 的「等今天 10:00 刷新」inactive 带 `coversToday:false` → `inactiveRetryable` 计数 → 仍参与退避重试（不重试会当天漏领）。其余 inactive 一律不重试。

**验证**：
- `computeClaimSummary` 4 场景（工作Buddy 无活动 / Qoder 等刷新 / Qoder 未开通 / 正常领取）字段正确
- auto-checkin 多轮 mock：workbuddy 第 1 轮打 1 次、第 2~4 轮 **0 次**；qodercn 每轮仍重试（设计如此）
- `proven.size===0` 边界：3 轮内每渠道仅 1 次 claim，且 `lastSlot` 未被推进
- 明细去重：5 轮 inactive 只剩 1 条，2 笔真到账完整保留、金额合计正确
- 全量回归绿（341 js 语法 / 服务端导入 / 死代码 49 行 / 客户端求值 / apply 指纹）

## 1.4.2 — 2026-11-24

### 领取详情抽屉默认打开「今日」

用户要求：进插件点「详情」→ 用量 / 积分 / 领取三个页签，默认应停在**今天**，不要每次都是「近 7 日」。

改动（仅 `lib/ui/zhishu.html`，2 处）：
- `var DT='usage', DR=7, ...` → `DR=1`（详情抽屉默认范围 = 今日）
- 抽屉范围 chips：`data-dr="1">今日` 改为默认 active，`近 7 日` 去掉 active

**主页面柱状图保持近 7 日不变**（用户明确要求：那个柱状图本来就是看 7 天趋势的）。

抽屉内三页签（用量 / 积分 / 领取）共用同一个 `DR` 变量，故三处默认一起变成「今日」（符合用户描述）。

`RFROM` 已有 `1:1` 映射、`rangeName()` 已有 `DR===1 → '今日'` 分支，无需额外补；`fromIdx()` 对 `DR=1` 返回 `DS.length-1`（只取最后一天 = 今天），过滤逻辑正确。

验证：10 个 script 块语法全过；主页 `rangeKey='7'`、chip、图表标题「近 7 日」全部保持原样。

## 1.4.3 — 2026-11-24

### 修复：局域网网关路由「手动添加的模型」时工具全部失效

**现象**（用户实测）：另一台手机连本机网关，调用**本机手动添加的模型**（`custom-*`、`deepseek-*`）时，工具不可用 / 报「输入格式不对」/ 报「空内容」，每次报错都不一样；而走**插件渠道的模型**完全正常。

**根因**：网关把 [OI] 的 `role:"tool"` 转成 `role:"user"` + `tool-result` 包裹块 —— 那是 **DSH ≤0.1.6 的历史形状，0.2.0 已从 `ContentBlockMap` 删除**。只有本插件自己的 5 个适配器（经 `normalizeHarnessMessages` 降级）认识它，宿主适配器一律不认识：

- **`dsh-llm-pi-ai`**（全部 `custom-*`）：`flattenText`/`userContent` 只取 `text`/`image`，其余静默丢弃 ⇒ 工具结果消失、变成**空 user 消息**；pi-ai 的 `transform-messages` 再为孤儿 tool_call 插合成占位 `{role:"tool", content:"No result provided", isError:true}`。
- **`dsh-llm-deepseek`**（`deepseek-official`/`deepseek-account`）：直接抛 `UNSUPPORTED_CONTENT`「cannot represent user/tool-result content tool-result」。

**修复**（三处，`lib/openai-gateway/`）：

1. **`messages.js` 的 `convertMessage` tool 分支** → 产出 DSH 0.2.0 规范的**一等 `role:'tool'` 消息**（带顶层 `toolCallId`）。
2. **`responses.js` 的 `function_call_output` 分支** → 同样改为规范形状（两个端点必须同口径）。
3. **`stop` 参数按 provider 过滤**（`supportsStop()`）：`dsh-llm-pi-ai` 对 `GenerateOptions.stop` 直接抛 `UNSUPPORTED_OPTION`，而插件适配器与 deepseek 支持。方向取「默认不发、已验证的才发」——不发最多让模型多说两句，发了却会让整轮请求失败。非法 `stop`（非字符串/字符串数组）仍 400。
4. **`developer` 角色映射为 `system`**（原先直接 400）：[OI] 新版客户端（Codex 系）用它代替 `system`。

**验证（真实宿主适配器实测）**：

| 输入形状 | pi-ai 适配器最终产出 |
|---|---|
| 旧 `user + tool-result` | `{role:"user", content:""}` ← **工具结果完全丢失** |
| 新 `role:'tool'` | `{role:"toolResult", content:"文件内容ABC", toolCallId:"call_1"}` ← **真实结果保留** |

- **插件渠道零回归**：`serializeMessages` 对两种形状产出**逐字节相同**的 wire（实测 `true`）。
- `stop`：`custom-duxinapi` → 不下发；`buddy`/`deepseek-official` → 正常下发；非法值仍 400。
- `developer`：正确映射成 `system` 消息。
- 全量回归绿（341 js 语法 / 服务端导入 / 死代码 49 行 / 客户端求值 / apply 指纹）。
