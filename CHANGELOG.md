# 变更记录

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
