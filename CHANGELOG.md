# 变更记录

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
