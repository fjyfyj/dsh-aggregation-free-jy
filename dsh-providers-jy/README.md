# dsh-providers-jy

聚合多渠道 AI 账号中枢 —— DSH（DeepSeekRuntime / Harness）Cordis 插件。

当前版本 **1.0.0**：第一个独立身份基线，功能与打包前的 `dsh-providers-fjy@2.29.261118` 完全一致，只改身份、不动逻辑。

## 做什么

- **31 家渠道**接入（肖恩AI、小力孩AI、CodeArts、Qoder、MiniMax、Buddy、Cline、ZCode、WorkBuddy、CodeBuddy 等），每家有独立的产品画像与适配器。
- **多账号池**：一个渠道可挂多号，按「快过期先用」排序，只在没出首字时切换。
- **静默续期**：凭证到期前抖动刷新（`到期前 − 60s ~ 0s` 的加性窗口），失败进 journal。
- **积分领取**：多渠道一键签到 / 自动签到，领取明细、余额缓存、账号级回退。
- **本地 OpenAI 兼容网关**：`127.0.0.1:8326`，`/v1/chat/completions` 等多协议入口。
- **用量账本**：token 用量、积分流水、调用日志，总览与明细同源（明细只留最近 500 条，合计不随挤掉变少）。

## 安装

```bash
# 目标机：DSH App 升到能提供 @deepseek-ai/cordis ^4.0.2 的版本
dsh plugin --profile web add /path/to/dsh-providers-jy-1.0.0.tgz
# cordis.patch.yml 里确保有：
#   - id: codearts-auth
#     name: 'dsh-providers-jy'
# 然后重启 DSH
```

开发机可以直连目录：`dsh plugin --profile web add file:/root/workspace/dsh-providers-jy`。

## 运行契约（不要乱改）

| 项 | 值 | 说明 |
|---|---|---|
| 入口 | `lib/index.js` | ESM，`type: module` |
| 客户端 | `./client` → `lib/client/jet-hub.js` | bundle `id` **必须等于包名**，否则 `client-modules` 找不到注册项 |
| 客户端注入 | `dsh.client.inject` 5 个官方包 | 宿主要提供 |
| Node | `^22.19.0 \|\| >=24.0.0` | |
| peer 依赖 | `@deepseek-ai/{cordis,dsh-commands,dsh-credentials,dsh-llm,schemastery}` | 宿主提供，不打包 |
| 打包依赖 | `jose` `undici` `wreq-js` `@deepseek-ai/{cosmokit,schemastery}` | 随包安装 |

## 数据落在哪

`$DSH_HOME/jet-hub/`（默认 `/root/.dsh/jet-hub/`），与包名无关：

`state.json` 账号池 · `points-ledger.json` 积分流水 · `token-ledger.json` 用量账本 · `records-ledger.json` 调用明细 · `channel-opts.json` 渠道开关 · `ui-settings.json` 界面设置 · `device-keys.json` 设备密钥 · `auto-checkin.json` 自动签到

凭据在 `$DSH_HOME/.credentials.yaml`，不进插件包。

## 内部标识为什么保留旧前缀

`SCHEMA='dsh-providers-fjy/...'`、`Symbol.for('dsh-providers-fjy/loginNeedsExternalAction')`、客户端 `LEDGER_TAB_ID='dsh-providers-fjy/ledger'` **刻意不改**：

- 读取时**不按 schema 过滤**，数据文件名也不由包名派生 → 改名不影响已有账号/积分/账本。
- `LEDGER_TAB_ID` 被侧栏座位配置引用，改它要同步 `ui.json`。
- 收益为零、风险非零，所以冻结。

## 版本线

- `1.0.0`：身份独立基线（本包），冻结、可分发。
- `1.1+`：渐进精简（删客户端旧面板死代码 → 下沉共享工具 → 抽适配器基类 → 拆巨型文件）。每版独立提交、可回滚，先在一台设备验证再分发。

## 许可证

MIT（见 `LICENSE`）。
