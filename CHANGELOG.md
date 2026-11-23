# 变更记录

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
