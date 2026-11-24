# DSH 插件集

本仓库包含 DSH（DeepSeek Harness）Cordis 插件。当前主推 **`dsh-aggregation-free-jy`**（界面品牌 **JY First!**） —— 一个账号/额度聚合中枢 + 本地 OpenAI 兼容网关；另两个 `dsh-our-free-model*` 是早期改造版，作为历史存档保留。

---

## 目录

| 目录 | 状态 | 说明 |
|---|---|---|
| **`dsh-aggregation-free-jy/`** | ✅ 当前版本 **1.6.7** | 主推插件：31 家渠道聚合、多账号池、自动签到、用量账本、网关秒开面板 |
| `dsh-our-free-model/` | 📦 历史存档 | 基于 `@ebony-vinyl/dsh-our-free-model` 2.7.4 的改造版 |
| `dsh-our-free-model-balance-zxp/` | 📦 历史存档 | 早期余额徽标插件 |

---

## 主推插件：dsh-aggregation-free-jy

### 作用

一个插件管住所有 AI 编程渠道：把 **31 家渠道**的账号、额度、签到、用量集中到一处，并暴露一个本地 OpenAI 兼容网关给别的客户端调用。

- **多渠道聚合**：CodeArts、Buddy、WorkBuddy、Qoder、MiniMax、Trae、Cline、ZCode、小力孩、肖恩、WorkBuddy、CodeBuddy 等 31 家
- **多账号池**：每渠道可挂多号，按「快过期先用」轮换，只在没出首字时切换
- **静默续期**：凭证到期前自动刷新，失败留 journal
- **积分领取**：一键签到 / 自动签到、余额缓存、领取明细
- **本地网关**：`127.0.0.1:8326`，`/v1/chat/completions` 等标准端点
- **用量账本**：Token 用量、积分流水、调用日志；总览与明细同源
- **秒开面板**：账号中枢先骨架秒渲染，模型目录后台补齐

### 环境要求

- DSH（DeepSeek Harness）能提供 `@deepseek-ai/cordis ^4.0.2` 等 peer 的版本
- Node.js `^22.19.0 || >=24.0.0`（DSH 内置运行时）
- 客户端注入的 5 个官方包（由宿主提供）

### 安装

```bash
# 方式一：tgz（分发给别的手机）
dsh plugin --profile web add /path/to/dsh-aggregation-free-jy-1.4.2.tgz

# 方式二：本地目录（开发机，改完重启生效）
dsh plugin --profile web add file:/path/to/dsh-providers-jy
```

安装后在 `cordis.patch.yml` 确保有：

```yaml
- id: codearts-auth
  name: 'dsh-aggregation-free-jy'
```

然后**完全重启 DSH**（不是刷新网页）。

### 数据存放

账号凭据在 `$DSH_HOME/.credentials.yaml`；账号池/积分/账本/设置在 `$DSH_HOME/jet-hub/`。都不在插件目录里，升级插件不会丢数据。

### 版本要点

- **1.0.0** 独立身份基线（从旧包演化，代码逐字一致，只改身份）
- **1.1.0** 删客户端死代码 12 346 行（−58%）
- **1.2.0** 渠道列表串行改并发（6.9s → 1~2s）
- **1.3.0** 秒开骨架端点（渠道数据毫秒级，模型后台补齐）
- **1.3.1** 修复「正在加载账号中枢」卡顿（网关状态 RPC 跳过冷启全量目录采集，实测提速 10 倍+）
- **1.4.0** 包名改为 `dsh-aggregation-free-jy`，界面品牌统一为 `JY First!`
- **1.4.1** 修领取详情 `+0`/`−0` 记录无限追加（inactive 去重 + 不可领跨轮记忆）
- **1.4.2** 领取详情抽屉默认打开「今日」（主页面柱状图保持近 7 日）

详见 `dsh-aggregation-free-jy/CHANGELOG.md`。

---

## 历史存档（早期改造版）

两个 `dsh-our-free-model*` 目录是基于 `@ebony-vinyl/dsh-our-free-model` 2.7.4 的本地改造版，保留作历史参考，**不再是主推版本**。

每个插件目录里有：

| 文件 | 读者 | 内容 |
|---|---|---|
| `改造总说明-2.7.4.md` | 人 + AI | 完整版，含额度车道 |
| `改造总说明-2.7.4-不含车道.md` | 人 + AI | 精简版 |
| `重建记录.md` / `本地改动总账.md` | 人 | 逐轮改动与踩坑 |

### 主要改造内容（存档）

- 两条额度车道：外接免费额度来源，多账号、每日自动领取
- 链路可靠性：失败记忆（分级 TTL）、真实拨号、降级可见
- 模型能力探测：自动探测 + 磁盘缓存 + 手动重测
- 数据页：用量统计、日期范围、趋势图、模型榜单
- 模型选择器：按渠道分组、真名与渠道徽标

---

## 开发约定

- 环境：Android 手机上的 Ubuntu 24.04（proot），Node.js 24
- 主插件 `lib/` 是发布产物，**直接改它**；本仓库没有 `src/` 构建链
- 后端 `.js` 改动重启引擎；`lib/ui/*.html` 刷页面；`lib/client/*.js` 需完整重启 App
- **不要提交运行态数据**：凭据、账号池、账本都在 `$DSH_HOME/` 下，`.gitignore` 已挡常见文件名
- `src/engine-parts/`（34MB 引擎二进制分片）不进 Git，走 Releases 单独分发
- 改代码前读存档文档「已知易错点速查」：插件间不能走内部 HTTP、React hooks 统一前缀、依赖数组避免 TDZ、异步填充后触发重渲染

---

## 许可

`dsh-aggregation-free-jy` 为 MIT（见其 `LICENSE`）。历史存档插件的改造部分基于上游项目，上游版权归原作者所有，请遵守原项目许可。
