# dsh-aggregation-free-jy

> 聚合多渠道 AI 账号中枢 —— DSH（DeepSeek Harness）Cordis 插件。界面品牌 **JY First!**。

[![版本](https://img.shields.io/github/v/release/fjyfyj/dsh-providers-jy?label=版本&color=blue)](https://github.com/fjyfyj/dsh-providers-jy/releases/latest)
[![下载](https://img.shields.io/github/downloads/fjyfyj/dsh-providers-jy/total?label=下载)](https://github.com/fjyfyj/dsh-providers-jy/releases)
[![许可证](https://img.shields.io/badge/许可-MIT-green)](LICENSE)
[![DSH 插件](https://img.shields.io/badge/DSH-插件-4.0.2%2B-orange)](package.json)
[![dsh-plugin](https://img.shields.io/badge/topic-dsh--plugin-4c8dff)](https://github.com/topics/dsh-plugin)

把 **31 家** AI 编程渠道的账号、额度、签到、用量集中到一处，并暴露一个本地
OpenAI 兼容网关（`127.0.0.1:8326`）给别的客户端调用。

---

## 📦 下载安装

> **仓库结构**：本仓库根目录**就是插件本身**（`package.json` / `cordis.patch.yml` /
> `lib/` 都在根），所以可以直接 `dsh plugin --profile web add github:fjyfyj/dsh-providers-jy`。
> 旧版的子目录结构和两个早期存档分支已移到 `archive-1.6.9-subdir` 分支，不再在 `main` 上。


**最新版本：[`dsh-aggregation-free-jy-2.5.4.tgz`](https://github.com/fjyfyj/dsh-providers-jy/releases/latest)**

所有历史版本见 <https://github.com/fjyfyj/dsh-providers-jy/releases>
（每个版本都有 `.tgz` 附件，可按需挑版本回退）。

### 装到 DSH

```bash
# 方式一：下载 .tgz 后本地安装（推荐，最稳）
dsh plugin --profile web add ./dsh-aggregation-free-jy-2.5.4.tgz

# 方式二：直接从 GitHub 装最新
dsh plugin --profile web add https://github.com/fjyfyj/dsh-providers-jy/releases/latest/download/dsh-aggregation-free-jy-2.5.4.tgz

# 方式三：开发机直接装目录（改完重启生效）
dsh plugin --profile web add file:/path/to/dsh-providers-jy
```

### 装完必须完全重启 DSH

**不是刷新网页** —— 后端 `.js` 改动要重启 App 才生效；纯前端改动（界面文案、
胶囊样式）刷新页面即可。

### 安装后确认

`cordis.patch.yml` 应当有这一行（安装包自带，不用手动改）：

```yaml
- id: codearts-auth
  name: 'dsh-aggregation-free-jy'
```

---

## 🧩 它能做什么

| 能力 | 说明 |
|---|---|
| **多渠道聚合** | CodeArts、Buddy、WorkBuddy、Qoder、MiniMax、Trae、Cline、ZCode、小力孩、肖恩、CodeBuddy 等 31 家 |
| **多账号池** | 每渠道可挂多号，按「快过期先用」轮换，**每个账号各自 20 秒首字窗口**，全挂了才换渠道 |
| **聚合渠道** | 把多家渠道组成一条「链路」，任一家失败自动改道；临时故障只降级不封号，几分钟自愈 |
| **静默续期** | 凭证到期前自动刷新，失败留 journal |
| **积分领取** | 一键签到 / 自动签到（带点击回执）、余额保鲜、领取明细 |
| **本地网关** | `127.0.0.1:8326`，`/v1/chat/completions`、`/v1/models` 等标准端点 |
| **用量账本** | Token 用量、积分流水、调用日志；总览与明细同源 |
| **秒开面板** | 账号中枢先骨架秒渲染，模型目录后台补齐 |

### 输入框右侧的余额胶囊

输入框旁那颗小胶囊显示当前渠道的余额；点开是完整面板：全池读数、逐账号额度、
一键领取、自动签到开关、轮换设置。切到聚合渠道时它会显示「聚合 · 待发」占位，
发完第一条消息后自动换成真实渠道与积分。

---

## ⚙️ 环境要求

- DSH（DeepSeek Harness）能提供 `@deepseek-ai/cordis ^4.0.2` 等 peer 的版本
- Node.js `^22.19.0 || >=24.0.0`（DSH 内置运行时）
- 客户端注入的 5 个官方包（由宿主提供）

---

## 💾 数据存放

账号凭据在 `$DSH_HOME/.credentials.yaml`；账号池 / 积分 / 账本 / 设置在
`$DSH_HOME/jet-hub/`。**都不在插件目录里** —— 升级或改插件名不会丢数据。

---

## 🏷️ 命名说明

| 名字 | 用途 | 当前值 |
|---|---|---|
| 包名（npm / 安装标识） | `package.json.name`、`cordis.patch.yml.name`、客户端 bundle id / PLUGIN_ID / slot key | `dsh-aggregation-free-jy` |
| 界面品牌名 | 插件栏标题 `locale/*.json meta.title`、侧栏/设置 label、面板品牌 tag | `JY First!` |
| Cordis fiber 名 | `lib/index.js` 的 `export const name`，日志/诊断前缀 | `codearts-auth`（内部标识，保留） |
| patch 行 id | `cordis.patch.yml` 的 `id`，跨 patch 引用锚点 + settings 命名空间 | `codearts-auth`（内部标识，保留） |

内部持久化标识（`SCHEMA='dsh-providers-fjy/...'`、`Symbol.for('dsh-providers-fjy/...')`、
`LEDGER_TAB_ID`、`fjy-` 设备 key 前缀）**刻意保留旧前缀**：读取不按 schema 过滤、
数据文件名不由包名派生，改了反而会让旧数据读不到。用户不可见，无收益。

---

## 📖 文档

| 文件 | 内容 |
|---|---|
| [`CHANGELOG.md`](CHANGELOG.md) | 逐版本变更记录（含每次改动的原因与踩过的坑） |
| [`docs/B4-拆分结构地图.md`](docs/B4-拆分结构地图.md) | 模块拆分后的结构地图 |
| [`docs/capsule-v4-spec.md`](docs/capsule-v4-spec.md) | 输入框胶囊 v4 的接口与口径 |
| [`docs/路由链路待改问题本.md`](docs/路由链路待改问题本.md) | 路由/链路的待办与已知问题 |
| [`BUG审查清单-2026-12-02.md`](BUG审查清单-2026-12-02.md) | 一次全量 BUG 审查的清单与结论 |

---

## 📈 版本要点

- **1.0.0** 独立身份基线（从旧包演化，代码逐字一致，只改身份）
- **1.1.0** 删客户端死代码 12 346 行（−58%）
- **1.2.0** 渠道列表串行改并发（6.9s → 1~2s）
- **1.3.0** 秒开骨架端点（渠道数据毫秒级，模型后台补齐）
- **1.3.1** 修复「正在加载账号中枢」卡顿（网关状态 RPC 跳过冷启全量目录采集，提速 10 倍+）
- **1.4.0** 包名改为 `dsh-aggregation-free-jy`，界面品牌统一为 `JY First!`
- **1.5.0** 下线侧栏 Token 用量标签页
- **1.7.0–1.7.3** 聚合派发改为**每账号各自首字预算**；临时故障软降级（不封号）
- **1.7.70–1.7.72** 清理客户端死代码：删掉 1 335 行永不执行的 JS + 2 195 行死 CSS
- **1.7.73** 肖恩余额改取「永久额度」字段（真实剩余）；失败文案不再自相矛盾
- **1.7.74** 自动签到开关点下去给回执
- **1.7.75–1.7.77** 三组逐字节相同的实现收敛成共享模块
- **1.7.78–1.7.79** 修回被误删的占位胶囊样式并把它改小改短

详见 [`CHANGELOG.md`](CHANGELOG.md)。

---

## 📄 许可证

MIT（见 [`LICENSE`](LICENSE)）。
