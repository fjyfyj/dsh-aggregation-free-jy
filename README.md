# dsh-aggregation-free-jy · JY First!

> 一个插件，管住 **31 家** AI 编程渠道的账号、积分、签到和用量，
> 再把所有模型拧成一根管子，从 `127.0.0.1:8326` 喂给任何客户端。

DSH（DeepSeek Harness）Cordis 插件。装上它，你的 DSH 就长出这些本事：

- 🏊 **账号池**：一个渠道挂多个号，凭证过期悄悄续，不烦你；
- 🎁 **签到官**：到点自动领积分，领到多少、哪个号、什么时候，笔笔有账；
- 🔌 **本地网关**：OpenAI 兼容端点，`chat/completions`、`responses`、模型列表一应俱全；
- 🔀 **聚合链路**：几家渠道串一条链，一家挂了自动换下一家，你这边毫无感知。

[![版本](https://img.shields.io/github/v/release/fjyfyj/dsh-aggregation-free-jy?label=版本&color=blue)](https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/latest)
[![下载](https://img.shields.io/github/downloads/fjyfyj/dsh-aggregation-free-jy/total?label=下载)](https://github.com/fjyfyj/dsh-aggregation-free-jy/releases)
[![许可证](https://img.shields.io/badge/许可-MIT-green)](LICENSE)
[![DSH 插件](https://img.shields.io/badge/DSH-Cordis%20插件-4c8dff)](package.json)
[![Node](https://img.shields.io/badge/Node-%5E22.19%20%7C%7C%20%3E%3D24-brightgreen)](package.json)
[![dsh-plugin](https://img.shields.io/badge/topic-dsh--plugin-4c8dff)](https://github.com/topics/dsh-plugin)

---

## 这是什么

一个人手上往往有好几个 AI 编程助手的账号：字节 TRAE、腾讯 CodeBuddy、讯飞 Loomy、
商汤小浣熊、MiniMax、魔搭、七牛云……每家每天送一点免费积分，散在十几个 App 里，
既记不住哪个号还能用、也不知道今天领没领。积分白白蒸发，账号在 App 里吃灰。

这个插件把这些账号**收进一个池子**，统一做四件事：

1. **管账号** —— 一个渠道挂多个号，凭证过期自动续；
2. **薅积分** —— 到点自动签到，领了多少记进账本；
3. **当网关** —— 在 `127.0.0.1:8326` 上开一个 OpenAI 兼容端点，任何客户端都能调；
4. **会改道** —— 把几家渠道串成一条「链路」，一家挂了自动换下一家。

**当前接入：31 家渠道 / 551 个模型条目**（其中 18 家此刻已启用）。
积分制 29 家、Token 制 2 家（ZCode、小力孩AI）。

---

## 📦 下载安装

> **仓库结构**：本仓库根目录**就是插件本身**（`package.json` / `cordis.patch.yml` /
> `lib/` 都在根），可以直接装。旧的子目录结构与两个早期存档在
> `archive-1.6.9-subdir` 分支，不在 `main` 上。

### 最新版本

**[`dsh-aggregation-free-jy-2.5.15.tgz`](https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/latest)**
· 所有历史版本见 [Releases](https://github.com/fjyfyj/dsh-aggregation-free-jy/releases)
（71 个版本，每个都挂 `.tgz`，可挑任意版本回退）。

```bash
# 方式一：直接从 GitHub 装最新（推荐）
dsh plugin --profile web add https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/latest/download/dsh-aggregation-free-jy-2.5.15.tgz

# 方式二：下载 .tgz 后本地安装
dsh plugin --profile web add ./dsh-aggregation-free-jy-2.5.15.tgz

# 方式三：直接装仓库目录（改完重启生效）
dsh plugin --profile web add github:fjyfyj/dsh-aggregation-free-jy
```

### ⚠️ 装完必须完全重启 DSH

**不是刷新网页** —— 后端 `.js` 改动要重启 App 才生效；纯前端改动（界面文案、
胶囊样式）刷新页面即可。

### 安装后确认

`cordis.patch.yml` 应当有这一行（安装包自带，不用手动改）：

```yaml
- id: codearts-auth
  name: 'dsh-aggregation-free-jy'
```

> `.tgz` **不含 `node_modules`**。目标机 profile 的顶层依赖版本偏旧时，直接整目录
> 替换会让插件加载挂在 `undici` 上 —— 用 `dsh plugin add` 让 pnpm 按声明装依赖最稳。
> 详见 [`docs/发布流程.md`](docs/发布流程.md)。

---

## 🧩 核心能力

### 一、多账号池

每个渠道可挂多个账号。调度规则：

- **免费优先** —— 不消耗积分的模型先用（判定依据是目录展示名里的「免费」或 `isFree`）；
- **快过期先用** —— 付费模型按「什么时候重置」排序，先烧今天就过期的；
- **不跨渠道比倍率** —— 各家 1 积分的口径不同，比大小没有意义，故不参与排序；
- **每个账号各自 20 秒首字窗口** —— 一个号没出字只换这个号，不牵连整条链路；
- **临时故障只降级不封号**，几分钟自愈；只有真·账号级封禁才写永久标记。

### 二、聚合链路（路由）

把任意几家渠道的同名模型、或不同模型**串成一条链路**，模型选择器里只显示一个
「聚合」条目：

| 特性 | 说明 |
|---|---|
| 自动改道 | 一家失败自动换下一家，对上层完全透明 |
| 排序规则 | **免费优先 → 临期升序**；不按倍率（跨渠道比价无意义）|
| 顺序可调 | 链路里每一步都可以单独调整顺序 |
| 每步可调 | 每步可单独设 maxTokens、思考强度、提示词前缀 |
| 排队等待 | 高级模式可调，默认 20 秒（排队不产出任何帧，等不到就立刻换下家）|
| 只降级不封号 | 临时故障留冷却，不写永久标记 |

模型选择器里的分组名是 **「聚合（跨渠道 · 顺序可调）」**，一眼可辨。

### 三、积分签到

- 一键签到、「全部领取」、自动签到开关（点下去给回执，不静默）；
- 领取明细逐条记账（哪个号、多少分、什么时候）；
- 余额保鲜：面板显示的是缓存读数，带刷新时间；
- 每家签到方式不同 —— 有的 OAuth、有的 API Key、有的账号密码，插件各自适配。

### 四、本地网关

`http://127.0.0.1:8326`，OpenAI 兼容：

| 端点 | 说明 |
|---|---|
| `POST /v1/chat/completions` | 标准 Chat Completions，支持流式 SSE |
| `POST /v1/responses` | OpenAI Responses 形态 |
| `GET /v1/models` | 模型列表 |
| `GET /health` | 健康检查 |

另有 `/dsh/*` 一组面板数据接口，需要 `X-Device-Key` 头。局域网访问可开关，
多设备各持一把独立 device key。

### 五、用量账本

Token 用量、积分流水、调用记录。**总览与明细同源** —— 不会出现「上面说用了 10 万、
点进去加起来 8 万」这种对不上的情况。调用记录带时间线，能看每次请求走了哪家、
用了哪个号。

### 六、输入框旁的余额胶囊

输入框右边一颗小胶囊显示当前渠道余额。**点击**打开完整面板：全池读数、逐账号
额度、一键领取、自动签到开关、轮换设置；**长按**循环换字号（7 / 8 / 9 / 10 / 11 档，
默认最小档 7，告别把输入框顶到下一行）。切到聚合渠道时显示「聚合 · 待发」占位，
发完第一条消息自动换成真实渠道与积分。

---

## 🏢 支持的渠道（31 家）

| 渠道 | 标识 | 登录方式 |
|---|---|---|
| CodeArts（华为云） | `codearts` | OAuth |
| CodeBuddy（腾讯） | `buddy` | 手机号登录 |
| WorkBuddy（国际版） | `workbuddy` | 账号密码 |
| LobsterAI（有道） | `lobsterai` | OAuth |
| Qoder / Qoder 中国版 | `qoder` / `qodercn` | OAuth |
| TRAE（字节） | `trae` | 手机号 + Token 续期 |
| Cline | `cline` | OAuth |
| Loomy（讯飞） | `loomy` | OAuth |
| Raccoon（商汤） | `raccoon` | OAuth |
| MiniMax Code 中国版 / 国际版 | `minimax` / `minimaxintl` | 账号密码 |
| ZCode（智谱） | `zcode` | OAuth |
| OpenCode | `opencode` | API Key |
| Gemini Code Assist | `gemini` | OAuth |
| OfficeAce（华为 ModelArts） | `officeace` | 华为云 OAuth + DPoP |
| Accio（阿里） | `accio` | OAuth |
| AStudio（讯飞） | `astudio` | OAuth |
| AutoClaw 智谱版 / 国际版 | `autoclaw` / `autoclawintl` | OAuth |
| ModelScope（魔搭） | `modelscope` | API Key |
| Qiniu（七牛云） | `qiniu` | API Key |
| Codely（Unity） | `codely` | OAuth |
| MonkeyCode / 国际站 | `monkeycode` / `monkeycodeintl` | OAuth |
| 百智云 | `baizhi` | API Key |
| 腾讯 Marvis | `marvis` | OAuth |
| 超级麦吉 / 国际版 | `magicrew` / `magicrewintl` | OAuth |
| 小力孩AI | `xlh` | 账号密码（Token 制） |
| 肖恩AI | `toter` | 账号密码 |

> 渠道的上游接口随时会改。插件按「一个渠道一个适配器」组织，改一家不影响别家。

---

## ⚙️ 环境要求

| 项 | 要求 |
|---|---|
| DSH | 能提供 `@deepseek-ai/cordis ^4.0.2` 等 peer 的版本 |
| Node.js | `^22.19.0 \|\| >=24.0.0`（DSH 内置运行时） |
| 客户端注入 | 5 个官方包（由宿主提供，不用自己装） |
| 磁盘 | 插件本体约 4.3 MB（不含依赖） |

---

## 💾 数据存放

| 内容 | 位置 |
|---|---|
| 账号凭据 | `$DSH_HOME/.credentials.yaml` |
| 账号池 / 积分 / 账本 / 设置 | `$DSH_HOME/dsh-aggregation-free-jy/`（首次启动自动从旧 `jet-hub/` 复制，旧目录保留） |

**都不在插件目录里** —— 升级、改名、换版本都不会丢数据。

---

## 🛠️ 开发与校验

仓库自带 **125 项**回归闸门（`tools/verify/`），每条都对应一个真实踩过的坑：

```bash
# 全量回归
bash tools/verify/regress.sh

# 单跑某条
node tools/verify/gateway-body-budget.mjs
```

| 目录 | 内容 |
|---|---|
| `lib/` | 338 个模块：适配器、账号池、网关、账本、客户端 |
| `lib/client/jet-hub.js` | 客户端面板（浏览器 bundle） |
| `lib/ui/zhishu.html` | 账号中枢页面 |
| `tools/verify/` | 回归闸门 |
| `tools/pack.sh` | 打 `.tgz`（排除 `tools`，避免包变胖） |
| `docs/` | 结构地图、胶囊规格、发布流程 |

> **改完代码必须重启引擎**才生效。验证 `apply` 行为指纹不变可确认只是修 bug、
> 没动已验过的行为。

---

## 🏷️ 命名说明

| 名字 | 用途 | 当前值 |
|---|---|---|
| 包名 | `package.json.name`、`cordis.patch.yml.name`、客户端 bundle id | `dsh-aggregation-free-jy` |
| 界面品牌名 | 插件栏标题、侧栏/设置 label、面板品牌 tag | `JY First!` |
| Cordis fiber 名 | `lib/index.js` 的 `export const name`，日志前缀 | `dsh-aggregation-free-jy`（2026-12-17 对齐包名） |
| patch 行 id | `cordis.patch.yml` 的 `id`，跨 patch 引用锚点 | `codearts-auth`（锚点保留，改名会让已安装用户的 patch 对不上） |
| 数据目录 | `$DSH_HOME/dsh-aggregation-free-jy/`（旧 `jet-hub/` 首次启动自动复制迁移，不删旧数据） | `dsh-aggregation-free-jy` |
| schema 前缀 | 各状态文档的 `schema` 字段 | `dsh-aggregation-free-jy/*`（读兼容旧 `dsh-providers-fjy/*` / `dsh-codearts-auth/*`） |
| 环境变量 | 覆盖数据根目录 | `DSH_AGGREGATION_FREE_JY_STATE_DIR`（旧 `DSH_JET_HUB_STATE_DIR` 继续认） |

内部持久化标识（`SCHEMA='dsh-providers-fjy/...'`、`fjy-` 设备 key 前缀）**刻意保留
旧前缀**：改了反而会让旧数据读不到。用户不可见，无收益。

---

## 📖 文档

| 文件 | 内容 |
|---|---|
| [`CHANGELOG.md`](CHANGELOG.md) | 逐版本变更记录，含每次改动的原因与踩过的坑 |
| [`docs/B4-拆分结构地图.md`](docs/B4-拆分结构地图.md) | 模块拆分后的结构地图 |
| [`docs/capsule-v4-spec.md`](docs/capsule-v4-spec.md) | 输入框胶囊 v4 的接口与口径 |
| [`docs/路由链路待改问题本.md`](docs/路由链路待改问题本.md) | 路由/链路的待办与已知问题 |
| [`docs/发布流程.md`](docs/发布流程.md) | 打包、打 tag、发 Release 的完整步骤 |
| [`BUG审查清单-2026-12-02.md`](BUG审查清单-2026-12-02.md) | 一次全量 BUG 审查的清单与结论 |

---

## 📈 版本要点

| 版本 | 内容 |
|---|---|
| 1.0.0 | 独立身份基线（从旧包演化，只改身份） |
| 1.1.0 | 删客户端死代码 12 346 行（−58%） |
| 1.2.0 | 渠道列表串行改并发（6.9s → 1~2s） |
| 1.3.0–1.3.1 | 秒开骨架端点；修「正在加载账号中枢」卡顿（提速 10 倍+） |
| 1.4.0 | 包名改为 `dsh-aggregation-free-jy`，品牌统一 `JY First!` |
| 1.7.0–1.7.3 | 聚合派发改**每账号各自首字预算**；临时故障软降级 |
| 1.7.70–1.7.72 | 清死代码：1 335 行永不执行的 JS + 2 195 行死 CSS |
| 1.7.75–1.7.77 | 三组逐字节相同的实现收敛成共享模块 |
| 1.8–1.9 | 网关多端点、设备 key、局域网访问 |
| 2.0–2.4 | 用量账本、调用记录时间线、商汤设备号派生与多账号错开 |
| 2.5.0–2.5.2 | 商汤签到状态如实上报；设备号按账号稳定派生 |
| 2.5.3 | TRAE 流内 4011 如实说明「SOLO 通道被限流」，不再报成额度不足 |
| 2.5.4 | 代码审查修复 6 条：请求体上限、密钥不进 URL、失败路径走 logger、落盘节流、探针裁剪、重复 stop |
| 2.5.12 | TRAE 对话身份对齐官方客户端（`X-Device-Id` 15 位数字、`X-Machine-Id` 64 位 hex），上游不再误判限流 |
| 2.5.13 | 积分胶囊字号扩到 7–11（默认 7）；真测进度条去掉只留文字；面板白底控件全压平；字节 4011 改为同账号退避重试 3 次 + 冷却 60s→10s |
| 2.5.14 | 排队等待默认 2 分钟 → **20 秒**；胶囊「刷新」同时刷折叠态数字（此前只刷全池列表，徽标缓存 120 秒不动）；介绍文档重写 |
| **2.5.15** | 面板改成一整块滚动（分区不再各自限高，缩放后不再切掉半行字）；尺寸抽屉按四组重排、派生值与实际生效值同口径；聚合链路「余额查不到」不再一票否决，改为降级排在最后 |

完整记录见 [`CHANGELOG.md`](CHANGELOG.md)。

---

## ⚠️ 已知限制

- **TRAE 4011 是上游随机短拒**，与模型名、请求体、频率均无关；实测原地等待 4–8 秒即恢复。
  插件现在同账号退避重试 3 次（1.5s / 3s / 4.5s），失败才换号，冷却也收紧到 10 秒，
  不再把一次抖动放大成一分钟黑障。
- **商汤小浣熊签到**目前需要人机验证，插件会如实提示「去点」，不会伪造验证。
- **登录态在沙箱里读不到**：插件只对自己的账号池负责，不读系统里其它 App 的数据。
- 各家上游接口随时可能变，某个渠道突然不可用通常是上游改了东西。

---

## 📄 许可证

MIT（见 [`LICENSE`](LICENSE)）。
