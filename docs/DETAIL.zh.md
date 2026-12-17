# JY First! · 聚合渠道中枢

把 31 家 AI 编程渠道的账号、积分、签到、用量集中到一处，并在本机开一个
OpenAI 兼容网关。一个插件管住全部渠道，不必在十几个 App 之间来回切。

## 能做什么

- **多账号池**：一个渠道挂多个号，凭据过期自动续期。
- **聚合链路**：把几家渠道的同名或不同模型串成一条，一家失败自动换下一家。
  排序是「免费优先 → 临期升序」，不跨渠道比倍率。
- **积分签到**：一键领取、自动签到（到点执行，点了给回执不静默）。
- **本地网关**：`http://127.0.0.1:8326`，支持 `/v1/chat/completions`、
  `/v1/responses`、`/v1/models`、`/health`。
- **用量账本**：Token 用量、积分流水、调用记录，总览与明细同源。
- **输入框胶囊**：显示当前渠道余额，长按打开全池读数与逐账号明细。
  尺寸可在插件设置里调，也能直接在聊天界面点胶囊换档（9 / 10 / 11 号字）。

## 安装

```bash
dsh plugin --profile web add https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/latest/download/dsh-aggregation-free-jy-2.5.9.tgz
```

装完要**完全重启 DSH**（不是刷新网页）后端改动才生效。

## 使用提示

- 渠道在插件面板里逐个登录，登录方式随渠道而异（OAuth / API Key / 账号密码）。
- 模型选择器里的「聚合」条目就是链路入口。
- 胶囊太宽会把输入框挤到下一行：点胶囊换字号，或到插件设置里调面板尺寸。
- 数据存在 `$DSH_HOME/dsh-aggregation-free-jy/`，环境变量
  `DSH_AGGREGATION_FREE_JY_STATE_DIR` 可改位置。

## 更多

完整说明、渠道列表与已知限制见仓库 README：
<https://github.com/fjyfyj/dsh-aggregation-free-jy>
