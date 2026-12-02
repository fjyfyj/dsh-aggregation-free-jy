#!/usr/bin/env bash
# 引擎升级后恢复「团队成员可指定模型」改动。
# 背景：改动在 /opt/dsh/node_modules/ 的两个包里，ds h-app 升级引擎会覆盖它们。
# 用法：引擎更新后执行  bash tools/恢复-团队选模型.patch.sh
# 可重复执行（幂等）：已打过补丁会跳过。
set -euo pipefail

TOOL=/opt/dsh/node_modules/@deepseek-ai/dsh-experimental-tool-agent-team/lib/index.js
TEAM=/opt/dsh/node_modules/@deepseek-ai/dsh-experimental-agent-team/lib/index.js

fail=0
for f in "$TOOL" "$TEAM"; do
  if [ ! -f "$f" ]; then echo "找不到 $f（引擎版本变了？）"; fail=1; fi
done
[ "$fail" = 0 ] || exit 1

# ── 改动 1：工具 schema 加 provider/model/reasoning_effort 参数 + execute 组装 agentOptions ──
if grep -q 'Child LLM provider id (optional)' "$TOOL"; then
  echo "tool-agent-team: 已打补丁，跳过"
else
  cp -f "$TOOL" "$TOOL.bak-团队选模型-$(date +%Y%m%d%H%M%S)"
  python3 - "$TOOL" <<'PY'
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
old = '''				context: {
					type: "string",
					enum: ["fresh", "fork"],
					description: "fresh starts without Lead history; fork inherits completed Lead turns. Defaults to fresh."
				}
			},
			output: jsonOutput(SPAWN_VALUE_SCHEMA),
			async execute(args, exec) {
				const agent = callingAgent(exec.agent, "spawn_teammate");
				const context = args.context ?? "fresh";
				return { member: modelMember((await ctx.agentTeams.spawnTeammate(agent, {
					name: args.name,
					description: args.description,
					prompt: [{
						type: "text",
						text: args.prompt
					}],
					context,
					provider: context === "fork" ? config.forkProvider : config.freshProvider,
					signal: exec.signal
				})).member) };'''
new = '''				context: {
					type: "string",
					enum: ["fresh", "fork"],
					description: "fresh starts without Lead history; fork inherits completed Lead turns. Defaults to fresh."
				},
				provider: {
					type: "string",
					description: "Child LLM provider id (optional). Overrides the configured subagent provider for fresh teammates."
				},
				model: {
					type: "string",
					description: "Model id within that provider (optional). Lets each teammate use a different model."
				},
				reasoning_effort: {
					type: "string",
					description: "Model-specific reasoning effort id (optional)."
				}
			},
			output: jsonOutput(SPAWN_VALUE_SCHEMA),
			async execute(args, exec) {
				const agent = callingAgent(exec.agent, "spawn_teammate");
				const context = args.context ?? "fresh";
				return { member: modelMember((await ctx.agentTeams.spawnTeammate(agent, {
					name: args.name,
					description: args.description,
					prompt: [{
						type: "text",
						text: args.prompt
					}],
					context,
					provider: context === "fork" ? config.forkProvider : config.freshProvider,
					// 团队可选模型：把工具传入的 model 路由转成 agentOptions，交给底层 startLocal 覆盖父模型。
					...args.model !== void 0 ? {
						agentOptions: {
							...(args.provider !== void 0 ? { provider: args.provider } : {}),
							model: args.model,
							...(args.reasoning_effort !== void 0 ? { reasoningEffort: args.reasoning_effort } : {})
						}
					} : {},
					signal: exec.signal
				})).member) };'''
if old not in s:
  print("tool-agent-team: 没找到待替换文本（引擎版本变了？），跳过"); sys.exit(2)
open(p, 'w', encoding='utf-8').write(s.replace(old, new, 1))
print("tool-agent-team: 已打补丁")
PY
fi

# ── 改动 2：团队层透传 agentOptions ──
if grep -q 'request.agentOptions !== void 0 ? { agentOptions: request.agentOptions }' "$TEAM"; then
  echo "agent-team: 已打补丁，跳过"
else
  cp -f "$TEAM" "$TEAM.bak-团队选模型-$(date +%Y%m%d%H%M%S)"
  python3 - "$TEAM" <<'PY'
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
old = '''				request: {
					prompt: request.prompt,
					parent: root
				},
				signal
			});
			await this.checkpointInitialPrompt(childId, started.messageId, signal);'''
new = '''				request: {
					prompt: request.prompt,
					parent: root,
					...request.agentOptions !== void 0 ? { agentOptions: request.agentOptions } : {}
				},
				signal
			});
			await this.checkpointInitialPrompt(childId, started.messageId, signal);'''
if old not in s:
  print("agent-team: 没找到待替换文本（引擎版本变了？），跳过"); sys.exit(2)
open(p, 'w', encoding='utf-8').write(s.replace(old, new, 1))
print("agent-team: 已打补丁")
PY
fi

echo "=== 语法校验 ==="
node --check "$TOOL" && echo "tool-agent-team: OK"
node --check "$TEAM" && echo "agent-team: OK"
echo "完成。重启 DSH App 生效。"
