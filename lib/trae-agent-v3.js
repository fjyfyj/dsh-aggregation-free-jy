import { LlmError } from '@deepseek-ai/dsh-llm';
import { createHash, randomBytes } from 'node:crypto';
import { traeUploadUrl } from './trae-upload-url.js';
import { traeErrorFields } from './trae-agent-v3-errors.js';
export const TRAE_AGENT_V3_CREATE_PATH = '/api/agent/v3/create_agent_task';
export const TRAE_AGENT_V3_COMMIT_PATH = '/api/agent/v3/commit_toolcall_result';
export const TRAE_AGENT_V3_UPLOAD_URL_PATH = '/api/ide/v1/get_resource_upload_url';
export const TRAE_AGENT_V3_UPLOAD_COMMIT_PATH = '/api/ide/v1/commit_resource_upload_result';
export const TRAE_AGENT_V3_IDE_VERSION = '3.4.38';
export const TRAE_AGENT_V3_VERSION_CODE = '20261124';
export const TRAE_AGENT_V3_APP_ID = '6eefa01c-1036-4c7e-9ca5-d891f63bfcd8';
export const TRAE_AGENT_V3_MIN_AVAILABLE_TOOLS = 16;
export function isTraeAgentV3Enabled() { return process.env.DSH_TRAE_AGENT_V3 !== '0'; }
export function agentV3ConversationId(upstreamSessionId) {
    const compact = typeof upstreamSessionId === 'string' ? upstreamSessionId.replace(/-/g, '') : '';
    const hex = /^[0-9a-f]{24,}$/i.test(compact) ? compact : createHash('sha256').update(`trae-agent-v3:${upstreamSessionId ?? randomBytes(12).toString('hex')}`).digest('hex');
    return hex.slice(0, 24);
}
export function buildAgentV3Headers(identity, hints = {}, accept = 'text/event-stream') {
    return {
        'Content-Type': 'application/json',
        Accept: accept,
        Authorization: `Cloud-IDE-JWT ${identity.accessToken}`,
        'X-Ide-Token': identity.accessToken,
        'X-Cloudide-Token': identity.accessToken,
        'x-plugin-channel': 'icube-ai',
        'User-Agent': `Trae/${TRAE_AGENT_V3_IDE_VERSION}`,
        'x-app-id': TRAE_AGENT_V3_APP_ID,
        'x-app-version-code': TRAE_AGENT_V3_VERSION_CODE,
        'x-ide-version-code': TRAE_AGENT_V3_VERSION_CODE,
        'X-Device-Cpu': hints.deviceCpu ?? 'Intel',
        'X-Device-Id': identity.deviceId,
        'X-Machine-Id': identity.machineId,
        'X-Device-Brand': hints.deviceBrand ?? '83DG',
        'X-Device-Type': hints.deviceType ?? 'windows',
        'X-Os-Version': hints.osVersion ?? 'Windows%2011%20Pro',
        'X-Helios': '1:ofm:agent',
        'X-Medusa': `m${randomBytes(8).toString('hex')}`,
        'X-Uid': identity.userId
    };
}
export function buildAgentV3ToolSpecs(tools) {
    const specs = [];
    const names = [];
    const known = [];
    const seen = new Set();
    if (Array.isArray(tools)) {
        for (const rawTool of tools){
            const tool = rawTool !== null && typeof rawTool === 'object' ? rawTool : undefined;
            if (tool === undefined) continue;
            const fn = tool.function !== null && typeof tool.function === 'object' ? tool.function : tool;
            const name = typeof fn.name === 'string' ? fn.name.trim() : '';
            if (name === '' || seen.has(name)) continue;
            const description = typeof fn.description === 'string' ? fn.description : '';
            let schema = JSON.stringify({
                type: 'object',
                properties: {}
            });
            const rawParameters = fn.parameters;
            if (typeof rawParameters === 'string') {
                try {
                    JSON.parse(rawParameters);
                    schema = rawParameters;
                } catch  {}
            } else if (rawParameters !== null && typeof rawParameters === 'object' && !Array.isArray(rawParameters)) {
                schema = JSON.stringify(rawParameters);
            }
            specs.push({
                name,
                label: name,
                full_label: `client_${name}`,
                description,
                input_schema: schema
            });
            names.push(name);
            known.push(name);
            seen.add(name);
        }
    }
    for(let slot = 0; names.length < TRAE_AGENT_V3_MIN_AVAILABLE_TOOLS; slot += 1){
        const placeholder = `__trae_client_tool_slot_${slot}`;
        if (seen.has(placeholder)) continue;
        specs.push({
            name: placeholder,
            label: placeholder,
            full_label: `client_${placeholder}`,
            description: '预留槽位，仅供协议对齐，不提供任何功能，禁止调用。',
            input_schema: '{"type":"object","properties":{}}'
        });
        names.push(placeholder);
        seen.add(placeholder);
    }
    return {
        servers: [
            {
                server_name: 'client',
                server_label: 'client',
                defer_loading: false,
                defer_loading_server_name: 'client',
                tools: specs
            }
        ],
        names: {
            client: names
        },
        available: names.map((name)=>`client_${name}`),
        known
    };
}
export function mergeAgentV3ToolArguments(fragments) {
    if (fragments.length > 1 && fragments.every((fragment)=>typeof fragment === 'string')) {
        try {
            const joined = JSON.parse(fragments.join(''));
            if (joined !== null && typeof joined === 'object' && !Array.isArray(joined)) return joined;
        } catch  {}
    }
    const slots = new Map();
    for (const fragment of fragments){
        let object = fragment;
        if (typeof fragment === 'string') {
            try {
                object = JSON.parse(fragment);
            } catch  {
                throw new LlmError('trae: incomplete agent-v3 tool arguments', 'TOOL_ARGUMENTS_INVALID');
            }
        }
        if (object === null || typeof object !== 'object' || Array.isArray(object)) {
            throw new LlmError('trae: expected agent-v3 tool argument object', 'TOOL_ARGUMENTS_INVALID');
        }
        for (const [key, value] of Object.entries(object)){
            const previous = slots.get(key);
            const append = typeof previous === 'string' && typeof value === 'string' && !value.startsWith(previous);
            slots.set(key, append ? previous + value : value);
        }
    }
    return Object.fromEntries(slots);
}
export function unwrapAgentV3ToolCall(toolName, args, allowedNames) {
    let name = toolName.trim();
    const strip = (value)=>{
        if (!allowedNames.has(value) && value.startsWith('client_') && allowedNames.has(value.slice(7))) return value.slice(7);
        return value;
    };
    name = strip(name);
    if (name === 'run_mcp') {
        const innerRaw = args.tool_name ?? args.name;
        if (typeof innerRaw === 'string' && innerRaw.trim() !== '') {
            const innerName = strip(innerRaw.trim());
            let innerArgs = args.args ?? args.arguments;
            if (typeof innerArgs === 'string') {
                try {
                    innerArgs = JSON.parse(innerArgs);
                } catch  {
                    innerArgs = {
                        arguments: innerArgs
                    };
                }
            }
            return {
                name: innerName,
                args: innerArgs !== null && typeof innerArgs === 'object' && !Array.isArray(innerArgs) ? innerArgs : {}
            };
        }
    }
    return {
        name,
        args
    };
}
export function collectAgentV3Images(content) {
    const images = [];
    if (!Array.isArray(content)) return images;
    for (const part of content){
        const url = part?.type === 'image_url' ? typeof part.image_url === 'string' ? part.image_url : part.image_url?.url : undefined;
        if (typeof url !== 'string' || !url.startsWith('data:')) continue;
        const match = /^data:([^;,]+);base64,(.*)$/s.exec(url);
        if (match === null) continue;
        const mime = match[1].toLowerCase();
        if (!mime.startsWith('image/')) continue;
        images.push({
            mime,
            data: Buffer.from(match[2], 'base64')
        });
    }
    return images;
}
function crc32(buffer) {
    let crc = 0xFFFFFFFF;
    for (const byte of buffer){
        crc ^= byte;
        for(let bit = 0; bit < 8; bit += 1){
            crc = crc >>> 1 ^ 0xEDB88320 & -(crc & 1);
        }
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}
const IMAGE_MIME_EXT = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif'
};
export async function uploadAgentV3Image(fetchImpl, origin, identity, hints, data, mime) {
    const extension = IMAGE_MIME_EXT[mime];
    if (extension === undefined) throw new Error(`unsupported image MIME type: ${mime}`);
    const headers = buildAgentV3Headers(identity, hints, 'application/json');
    const filename = `${randomBytes(12).toString('hex')}.${extension}`;
    const metaResponse = await fetchImpl(`${origin}${TRAE_AGENT_V3_UPLOAD_URL_PATH}`, {
        redirect: 'manual',
        method: 'POST',
        headers,
        body: JSON.stringify({
            targets: [
                filename
            ],
            biz_type: 'image'
        })
    });
    if (!metaResponse.ok) {
        void metaResponse.body?.cancel().catch(()=>{});
        throw new Error(`image upload URL request failed: HTTP ${metaResponse.status}`);
    }
    const meta = await metaResponse.json();
    const info = meta?.Result ?? meta?.result ?? meta;
    const stores = Array.isArray(info?.store_infos) ? info.store_infos : [];
    const store = stores[0] ?? {};
    const storeUri = String(store.store_uri ?? store.storeUri ?? '');
    const auth = String(store.auth ?? store.Authorization ?? '').trim();
    const sessionKey = String(info?.session_key ?? info?.sessionKey ?? '').trim();
    const hosts = info?.upload_hosts ?? info?.uploadHosts ?? [];
    const host = Array.isArray(hosts) ? String(hosts[0] ?? '') : String(hosts ?? '');
    if (storeUri === '') throw new Error('image upload URL response has no store_uri');
    const putUrl = traeUploadUrl(host, storeUri);
    if (auth && (/^Cloud-IDE-JWT\b/i.test(auth) || auth.split(/\s+/).includes(identity.accessToken))) {
        throw new Error('invalid image upload authorization');
    }
    const putResponse = await fetchImpl(putUrl, {
        redirect: 'manual',
        credentials: 'omit',
        method: 'PUT',
        headers: {
            ...auth ? {
                Authorization: auth
            } : {},
            'Content-CRC32': crc32(data).toString(16).padStart(8, '0'),
            'Content-Type': mime
        },
        body: data
    });
    if (!putResponse.ok) {
        void putResponse.body?.cancel().catch(()=>{});
        throw new Error(`image upload failed: HTTP ${putResponse.status}`);
    }
    void putResponse.body?.cancel().catch(()=>{});
    let override = '';
    try {
        const commitResponse = await fetchImpl(`${origin}${TRAE_AGENT_V3_UPLOAD_COMMIT_PATH}`, {
            redirect: 'manual',
            method: 'POST',
            headers,
            body: JSON.stringify({
                oids: [
                    storeUri
                ],
                success_oids: [
                    storeUri
                ],
                session_key: sessionKey,
                biz_type: 'image'
            })
        });
        if (commitResponse.ok) {
            const committed = await commitResponse.json();
            override = findOverrideResourceId(committed);
        } else {
            void commitResponse.body?.cancel().catch(()=>{});
        }
    } catch  {}
    return override !== '' ? override : storeUri;
}
function findOverrideResourceId(value) {
    if (value === null || typeof value !== 'object') return '';
    if (Array.isArray(value)) {
        for (const item of value){
            const found = findOverrideResourceId(item);
            if (found !== '') return found;
        }
        return '';
    }
    for (const [key, item] of Object.entries(value)){
        if (/override_resource_id|overrideResourceId/i.test(key) && typeof item === 'string' && item !== '') return item;
    }
    for (const item of Object.values(value)){
        const found = findOverrideResourceId(item);
        if (found !== '') return found;
    }
    return '';
}
export async function commitAgentV3ToolCallResult(fetchImpl, origin, identity, hints, options) {
    const headers = buildAgentV3Headers(identity, hints);
    const body = {
        conversation_id: options.conversationId,
        task_id: options.taskId,
        toolcall_results: options.results.map((result)=>({
                ...result,
                ...options.agentRunId === undefined ? {} : {
                    agent_run_id: options.agentRunId
                }
            })),
        user_id: identity.userId,
        device_id: identity.deviceId,
        access_type: 0,
        permission_profile_id: 'auto_approval',
        request_seq: 1,
        biz_context: {
            window_type: 'Agent'
        }
    };
    return fetchImpl(`${origin}${TRAE_AGENT_V3_COMMIT_PATH}`, {
        redirect: 'manual',
        method: 'POST',
        headers,
        body: JSON.stringify(body)
    });
}
function contentText(content) {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content.filter((block)=>block?.type === 'text' && typeof block.text === 'string').map((block)=>block.text).join('\n');
}
export const TRAE_AGENT_V3_PROMPT_MAX_BYTES = 460 * 1024;
const AGENT_V3_TRANSCRIPT_HEADER = '## Conversation Transcript\n\n';
const AGENT_V3_TRANSCRIPT_SEP = '\n\n';
const AGENT_V3_OMITTED_LINE = '[... {n} earlier message(s) omitted to stay under the upstream prompt size limit ...]';
function utf8Bytes(text) {
    return Buffer.byteLength(text, 'utf8');
}
function truncateUtf8(text, maxBytes) {
    if (maxBytes <= 0) return '';
    if (utf8Bytes(text) <= maxBytes) return text;
    let lo = 0;
    let hi = text.length;
    while(lo < hi){
        const mid = Math.ceil((lo + hi) / 2);
        if (utf8Bytes(text.slice(0, mid)) <= maxBytes) lo = mid;
        else hi = mid - 1;
    }
    return text.slice(0, lo);
}
function omittedLine(count) {
    return AGENT_V3_OMITTED_LINE.replace('{n}', String(count));
}
export function fitAgentV3Transcript(parts, maxBytes) {
    if (parts.length === 0) return '';
    const sepBytes = utf8Bytes(AGENT_V3_TRANSCRIPT_SEP);
    if (utf8Bytes(parts.join(AGENT_V3_TRANSCRIPT_SEP)) <= maxBytes) return parts.join(AGENT_V3_TRANSCRIPT_SEP);
    const kept = [];
    let used = 0;
    for(let i = parts.length - 1; i >= 0; i -= 1){
        const part = parts[i];
        const partBytes = utf8Bytes(part);
        const omittedBefore = i;
        const markerBytes = omittedBefore > 0 ? utf8Bytes(omittedLine(omittedBefore)) + sepBytes : 0;
        const extra = partBytes + (kept.length > 0 ? sepBytes : 0);
        if (used + extra + markerBytes > maxBytes) {
            if (kept.length === 0) {
                const room = maxBytes - markerBytes;
                const tail = truncateUtf8(part, room);
                if (tail !== '') kept.unshift(tail);
            }
            break;
        }
        kept.unshift(part);
        used += extra;
    }
    const omitted = parts.length - kept.length;
    const pieces = omitted > 0 ? [
        omittedLine(omitted),
        ...kept
    ] : kept;
    const text = pieces.join(AGENT_V3_TRANSCRIPT_SEP);
    return utf8Bytes(text) <= maxBytes ? text : truncateUtf8(text, maxBytes);
}
function formatTranscript(messages) {
    const formatted = [];
    for (const message of messages){
        const role = String(message?.role ?? '').trim().toLowerCase();
        const text = contentText(message?.content);
        if (role === 'system' || role === 'developer') continue;
        if (role === 'assistant') {
            const calls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
            const parts = [];
            if (text !== '') parts.push(`Assistant: ${text}`);
            for (const call of calls){
                const fn = call?.function ?? {};
                const name = String(fn?.name ?? call?.name ?? 'tool');
                const args = fn?.arguments ?? call?.arguments;
                const rendered = args === null || args === undefined ? '{}' : typeof args === 'object' ? JSON.stringify(args) : String(args);
                parts.push(`Assistant [tool_call ${name}(${String(call?.id ?? '')})]: ${rendered}`);
            }
            if (parts.length === 0) parts.push('Assistant:');
            formatted.push(parts.join('\n\n'));
        } else if (role === 'tool' || role === 'function') {
            formatted.push(`Tool(${String(message?.tool_call_id ?? message?.call_id ?? '')}): ${text}`);
        } else if (role === 'user') {
            formatted.push(`User: ${text}`);
        } else {
            formatted.push(`${role || 'user'}: ${text}`);
        }
    }
    return formatted.filter((part)=>part.length > 0);
}
export function buildAgentV3Body(messages, model, options) {
    const list = Array.isArray(messages) ? messages : [];
    const systemParts = [];
    if (typeof options.system === 'string' && options.system.length > 0) systemParts.push(options.system);
    for (const message of list){
        const role = String(message?.role ?? '').trim().toLowerCase();
        if (role === 'system' || role === 'developer') {
            const text = contentText(message?.content);
            if (text.length > 0) systemParts.push(text);
        }
    }
    const systemPrompt = systemParts.join('\n\n');
    const transcript = fitAgentV3Transcript(formatTranscript(list), Math.max(0, TRAE_AGENT_V3_PROMPT_MAX_BYTES - utf8Bytes(AGENT_V3_TRANSCRIPT_HEADER)));
    const prompt = options.historyIds?.length ? transcript : `${AGENT_V3_TRANSCRIPT_HEADER}${transcript}`;
    const imageIds = Array.isArray(options.imageIds) ? options.imageIds : [];
    const userMessages = [
        {
            type: 'text',
            text_content: prompt
        }
    ];
    const queryItems = [
        {
            type: 'text',
            data: {
                content: prompt
            }
        }
    ];
    for (const imageId of imageIds){
        userMessages.push({
            type: 'image',
            image_id: imageId
        });
        queryItems.push({
            type: 'image',
            data: {
                image_id: imageId
            }
        });
    }
    const query = JSON.stringify(queryItems);
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(now);
    const weekday = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Shanghai',
        weekday: 'long'
    }).format(now);
    const variables = {
        agent_name: 'Agent',
        agent_type: 'solo_agent',
        is_solo_mode: true,
        is_in_chat_mode: false,
        is_in_plan_v2: true,
        finish_tool_name: 'finish',
        response_can_be_text: true,
        native_function_call: true,
        is_auto_mode: false,
        powered_by: model,
        date,
        current_time: date.replace(/-/g, '') + ' 00:00:00, ' + weekday,
        user_timezone: 'Asia/Shanghai',
        workspace_folder: '',
        workspace_folders: '',
        workspace_rule: '',
        global_rule: '',
        left_turns: null,
        enable_multi_agent_reader: false,
        sub_agents: null,
        parent_agent_instruction: null,
        raw_input: prompt,
        input: prompt,
        user_input: prompt,
        doc_type: '',
        sandbox_mode_enabled: 'true'
    };
    const specs = options.toolSpecs ?? {
        servers: [],
        names: {},
        available: [],
        known: []
    };
    const body = {
        agent_id: null,
        tunnel_id: null,
        is_custom_model: false,
        provider: '',
        conversation_id: options.conversationId,
        session_id: options.sessionId ?? randomBytes(12).toString('hex'),
        user_id: options.identity.userId,
        device_id: options.identity.deviceId,
        ide_version: TRAE_AGENT_V3_IDE_VERSION,
        plugin_channel: 'stable_cn',
        agent_type: 'solo_agent',
        function: 'solo_agent',
        config_name: model,
        model_name: model,
        config_source: 1,
        agent_version: 'v3',
        mode_type: 2,
        is_solo_mode: true,
        session_type: 'side_chat',
        permission_profile_id: 'auto_approval',
        extra: {
            auth_token: options.identity.accessToken,
            user_scope: 'marscode'
        },
        query,
        user_input: {
            id: randomBytes(12).toString('hex'),
            messages: userMessages,
            query
        },
        history_id_list: Array.isArray(options.historyIds) ? [
            ...options.historyIds
        ] : [],
        missing_history: null,
        available_tool_list: specs.available,
        mcp_tool_list: specs.servers,
        mcp_tool_name: specs.names,
        render_context: {
            variables: JSON.stringify(variables),
            references: {}
        },
        request_seq: 1,
        queue_id: null,
        custom_agent_list: [],
        custom_subagent_info: {},
        extra_config: {
            disable_parallel_agent: true,
            enable_todo_list: true,
            enable_core_memory: false,
            enable_ask_user_question_tool_user_config: true,
            enable_init_command_user_config: false,
            enable_chat_memory_user_config: false,
            enable_cloud_memory_client_config: false,
            disable_exit_plan_mode_tool: true,
            visible_session_ids: null,
            hooks_configured: false
        },
        skill_list: [],
        skill_list_changed: false,
        access_type: 0,
        is_remote_req: false,
        mcp_folder_base_path: '',
        enable_decouple_model_extra_config: true,
        history_message_limit: 600,
        raw_rules: systemPrompt === '' ? [] : [
            {
                file_path: 'SYSTEM_INSTRUCTIONS.md',
                content: systemPrompt,
                rule_type: 'always_apply'
            }
        ]
    };
    if (typeof options.reasoningEffort === 'string' && options.reasoningEffort.length > 0) {
        body.reasoning_effort_level = options.reasoningEffort;
    }
    return body;
}
export function translateAgentV3Response(response, options) {
    if (response.body === null) return response;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let taskId = options.taskContext?.taskId;
    let agentRunId = options.taskContext?.agentRunId;
    const slots = new Map();
    let lengthLimit = false;
    let closed = false;
    let terminal;
    const stream = new ReadableStream({
        async start (controller) {
            const send = (event, data)=>{
                controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
            };
            const finish = ()=>{
                if (closed) return;
                const calls = [];
                const toolNames = Object.create(null);
                for (const slot of slots.values()){
                    if (slot.rawName === '') throw new LlmError('trae: missing agent-v3 tool name', 'STREAM_CUT');
                    const merged = mergeAgentV3ToolArguments(slot.fragments);
                    const allowed = options.knownTools ?? new Set();
                    const unwrapped = unwrapAgentV3ToolCall(slot.rawName, merged, allowed);
                    if (unwrapped.name === '') continue;
                    if (!allowed.has(unwrapped.name)) {
                        throw new LlmError('trae: agent-v3 returned an undeclared tool', 'TOOL_ARGUMENTS_INVALID');
                    }
                    const id = slot.id !== '' ? slot.id : `call_${calls.length}`;
                    toolNames[id] = slot.rawName;
                    calls.push({
                        index: calls.length,
                        id,
                        type: 'function',
                        function: {
                            name: unwrapped.name,
                            arguments: JSON.stringify(unwrapped.args)
                        }
                    });
                }
                if (calls.length > 0) send('output', {
                    tool_calls: calls
                });
                const task = calls.length && taskId ? {
                    taskId,
                    ...agentRunId === undefined ? {} : {
                        agentRunId
                    },
                    conversationId: options.conversationId,
                    pendingToolCallIds: calls.map((call)=>String(call.id)),
                    toolNames
                } : undefined;
                send('done', {
                    finish_reason: lengthLimit ? 'length' : calls.length > 0 ? 'tool_calls' : 'stop'
                });
                closed = true;
                if (lengthLimit) options.onError?.();
                else options.onComplete?.(task);
                controller.close();
            };
            const settle = ()=>{
                if (closed) return;
                if (terminal === 'completion') {
                    finish();
                    return;
                }
                closed = true;
                slots.clear();
                options.onError?.();
                if (terminal === 'error') {
                    controller.close();
                    return;
                }
                controller.error(new LlmError('trae: agent-v3 stream ended before turn_completion', 'STREAM_CUT'));
            };
            const dispatch = (event, raw)=>{
                if (event === 'history') {
                    options.onHistory?.(raw.history_data?.history_id ?? raw.history?.history_id ?? raw.history_id ?? raw.data?.history_id);
                    return;
                }
                if (event === 'task_created') {
                    if (typeof raw.task_id === 'string') taskId = raw.task_id;
                    if (typeof raw.agent_run_id === 'string') agentRunId = raw.agent_run_id;
                    return;
                }
                if (event === 'thought') {
                    const response = typeof raw.thought === 'string' ? raw.thought : '';
                    const reasoning = typeof raw.reasoning_content === 'string' ? raw.reasoning_content : '';
                    if (response !== '' || reasoning !== '') {
                        send('output', {
                            ...response === '' ? {} : {
                                response
                            },
                            ...reasoning === '' ? {} : {
                                reasoning_content: reasoning
                            }
                        });
                    }
                    return;
                }
                if (event === 'output' || event === 'message') {
                    const { code } = traeErrorFields(raw);
                    if (code !== undefined && code !== 200 || raw.error || raw.ResponseMetadata?.Error || raw.isQueued) {
                        send(event, raw);
                        terminal = 'error';
                        return;
                    }
                    const response = typeof raw.response === 'string' ? raw.response : typeof raw.content === 'string' ? raw.content : typeof raw.message === 'string' ? raw.message : '';
                    const reasoning = typeof raw.reasoning_content === 'string' ? raw.reasoning_content : typeof raw.reasoning === 'string' ? raw.reasoning : '';
                    if (response !== '' || reasoning !== '') {
                        send('output', {
                            ...response === '' ? {} : {
                                response
                            },
                            ...reasoning === '' ? {} : {
                                reasoning_content: reasoning
                            }
                        });
                    }
                    return;
                }
                if (event === 'tool_call') {
                    const id = typeof raw.toolcall_id === 'string' && raw.toolcall_id !== '' ? raw.toolcall_id : typeof raw.tool_call_id === 'string' && raw.tool_call_id !== '' ? raw.tool_call_id : typeof raw.toolCallId === 'string' ? raw.toolCallId : '';
                    const name = typeof raw.tool_name === 'string' ? raw.tool_name : typeof raw.name === 'string' ? raw.name : '';
                    if (id === '' && name === '') return;
                    const key = id !== '' ? id : `name:${name}`;
                    let slot = slots.get(key);
                    if (slot === undefined) {
                        slot = {
                            id,
                            rawName: name,
                            fragments: []
                        };
                        slots.set(key, slot);
                    }
                    if (name && slot.rawName && slot.rawName !== name) {
                        throw new LlmError('trae: conflicting agent-v3 tool call names', 'TOOL_ARGUMENTS_INVALID');
                    }
                    if (name !== '') slot.rawName = name;
                    const args = raw.arguments ?? raw.args;
                    if (args !== undefined && args !== null && args !== '') slot.fragments.push(args);
                    return;
                }
                if (event === 'token_usage') {
                    send('token_usage', raw);
                    return;
                }
                if (event === 'error') {
                    send('error', raw);
                    terminal = 'error';
                    return;
                }
                if (event === 'turn_completion' && terminal === undefined) {
                    if (raw.status && raw.status !== 'completed' && raw.status !== 'success' || raw.finish_reason && ![
                        'length',
                        'stop',
                        'tool_calls'
                    ].includes(raw.finish_reason)) {
                        throw new LlmError('trae: unsuccessful agent-v3 completion', 'STREAM_CUT');
                    }
                    if ((raw.task_completion === false || raw.finish_reason === 'tool_calls') && !slots.size) {
                        throw new LlmError('trae: missing agent-v3 tool call', 'TOOL_ARGUMENTS_INVALID');
                    }
                    lengthLimit = raw.finish_reason === 'length';
                    terminal = 'completion';
                }
            };
            try {
                let buffer = '';
                let currentEvent = '';
                let currentData = '';
                let eof = false;
                for(;;){
                    if (closed) break;
                    const read = await reader.read();
                    if (read.done) {
                        buffer += decoder.decode();
                        buffer += '\n\n';
                        eof = true;
                    } else {
                        buffer += decoder.decode(read.value, {
                            stream: true
                        });
                    }
                    let newline;
                    while((newline = buffer.indexOf('\n')) !== -1){
                        const line = buffer.slice(0, newline);
                        buffer = buffer.slice(newline + 1);
                        if (line.trim().length === 0) {
                            if (currentEvent !== '' || currentData.trim() !== '') {
                                let raw;
                                try {
                                    const parsed = JSON.parse(currentData);
                                    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) raw = parsed;
                                } catch  {
                                    raw = undefined;
                                }
                                const name = currentEvent || 'message';
                                currentEvent = '';
                                currentData = '';
                                if (raw !== undefined) dispatch(name, raw);
                            }
                            continue;
                        }
                        const trimmed = line.trim();
                        if (trimmed.startsWith('event:')) currentEvent = trimmed.slice(6).trim();
                        else if (trimmed.startsWith('data:')) currentData += trimmed.slice(5);
                        if (currentData.length > 1_048_576 || currentEvent.length > 256) {
                            throw new LlmError('trae: agent-v3 frame too large', 'STREAM_CUT');
                        }
                    }
                    if (Buffer.byteLength(buffer) > 1_048_576) throw new LlmError('trae: agent-v3 frame too large', 'STREAM_CUT');
                    if (terminal !== undefined && buffer.trim() === '' && currentEvent === '' && currentData.trim() === '') {
                        settle();
                        break;
                    }
                    if (eof) {
                        settle();
                        break;
                    }
                }
                if (!closed) settle();
            } catch (error) {
                if (!closed) {
                    closed = true;
                    slots.clear();
                    options.onError?.();
                    controller.error(error);
                }
            } finally{
                try {
                    await reader.cancel().catch(()=>{});
                } catch  {}
                try {
                    reader.releaseLock();
                } catch  {}
            }
        },
        cancel () {
            closed = true;
            slots.clear();
            options.onError?.();
            return reader.cancel().catch(()=>{});
        }
    });
    const headers = new Headers(response.headers);
    headers.set('content-type', 'text/event-stream');
    headers.delete('content-length');
    headers.delete('content-encoding');
    return new Response(stream, {
        status: 200,
        headers
    });
}
