# dsh-aggregation-free-jy

聚合多渠道 AI 账号中枢 —— DSH（DeepSeek Harness）Cordis 插件。界面品牌 **JY First!**。

当前版本 **1.4.0**。

## 作用

一个插件管住所有 AI 编程渠道：把 **31 家渠道**的账号、额度、签到、用量集中到一处，并暴露一个本地 OpenAI 兼容网关给别的客户端调用。

- **多渠道聚合**：CodeArts、Buddy、WorkBuddy、Qoder、MiniMax、Trae、Cline、ZCode、小力孩、肖恩、CodeBuddy 等 31 家
- **多账号池**：每渠道可挂多号，按「快过期先用」轮换，只在没出首字时切换
- **静默续期**：凭证到期前自动刷新，失败留 journal
- **积分领取**：一键签到 / 自动签到、余额缓存、领取明细
- **本地网关**：`127.0.0.1:8326`，`/v1/chat/completions` 等标准端点
- **用量账本**：Token 用量、积分流水、调用日志；总览与明细同源
- **秒开面板**：账号中枢先骨架秒渲染，模型目录后台补齐；网关状态 RPC 跳过冷启全量目录采集

## 环境要求

- DSH（DeepSeek Harness）能提供 `@deepseek-ai/cordis ^4.0.2` 等 peer 的版本
- Node.js `^22.19.0 || >=24.0.0`（DSH 内置运行时）
- 客户端注入的 5 个官方包（由宿主提供）

## 安装

```bash
# 分发包（别的手机）
dsh plugin --profile web add /path/to/dsh-aggregation-free-jy-1.4.0.tgz

# 本地目录（开发机，改完重启生效）
dsh plugin --profile web add file:/path/to/plugin
```

安装后在 `cordis.patch.yml` 确保有：

```yaml
- id: codearts-auth
  name: 'dsh-aggregation-free-jy'
```

然后**完全重启 DSH**（不是刷新网页）。

## 数据存放

账号凭据在 `$DSH_HOME/.credentials.yaml`；账号池/积分/账本/设置在 `$DSH_HOME/jet-hub/`。都不在插件目录里，升级或改插件名不会丢数据。

## 命名说明

| 名字 | 用途 | 当前值 |
|---|---|---|
| 包名（npm / 安装标识） | `package.json.name`、`cordis.patch.yml.name`、客户端 bundle id / PLUGIN_ID / slot key | `dsh-aggregation-free-jy` |
| 界面品牌名 | 插件栏标题 `locale/*.json meta.title`、侧栏/设置 label、面板品牌 tag | `JY First!` |
| Cordis fiber 名 | `lib/index.js` 的 `export const name`，日志/诊断前缀 | `codearts-auth`（内部标识，保留） |
| patch 行 id | `cordis.patch.yml` 的 `id`，跨 patch 引用锚点 + settings 命名空间 | `codearts-auth`（内部标识，保留） |

内部持久化标识（`SCHEMA='dsh-providers-fjy/...'`、`Symbol.for('dsh-providers-fjy/...')`、`LEDGER_TAB_ID`、`fjy-` 设备 key 前缀）**刻意保留旧前缀**：读取不按 schema 过滤、数据文件名不由包名派生，改了反而会让旧数据读不到。用户不可见，无收益。

## 版本要点

- **1.0.0** 独立身份基线（从旧包演化，代码逐字一致，只改身份）
- **1.1.0** 删客户端死代码 12 346 行（−58%）
- **1.2.0** 渠道列表串行改并发（6.9s → 1~2s）
- **1.3.0** 秒开骨架端点（渠道数据毫秒级，模型后台补齐）
- **1.3.1** 修复「正在加载账号中枢」卡顿（网关状态 RPC 跳过冷启全量目录采集，提速 10 倍+）
- **1.4.0** 包名改为 `dsh-aggregation-free-jy`，界面品牌统一为 `JY First!`

详见 `CHANGELOG.md`。

## 许可证

MIT（见 `LICENSE`）。
