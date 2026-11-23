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
