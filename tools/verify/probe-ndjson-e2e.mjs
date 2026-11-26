// 新版网关的真测 NDJSON 流：起**真实** createOpenAiGateway（隔离的临时 DSH_HOME + 空闲端口），
// 用假桥验证真实 HTTP 输出：逐条到达、start 计数、失败项带原因、桥抛错回 phase:error。
// 运行：node tools/verify/probe-ndjson-e2e.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { createOpenAiGateway } from '../../lib/openai-gateway/server.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const home = mkdtempSync(join(tmpdir(), 'jy-ndjson-'));

// 找一个肯定空闲的端口（先占后放；只用于测试）。
const probe = createServer();
await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));

const env = {
    ...process.env,
    DSH_HOME: home,
    DSH_OPENAI_GATEWAY_ENABLED: '1',
    DSH_OPENAI_GATEWAY_PORT: String(port),
};

const bridge = {
    async probeCapabilities(body, { onProgress } = {}) {
        const rows = [
            { provider: 'a', model: 'm1', image: { status: true, detail: '红图识别正确' }, reasoning: { status: true, detail: 'ok' } },
            { provider: 'b', model: 'm2', image: { status: null, detail: 'upstream 500' }, reasoning: { status: 'rejected', detail: 'high 被拒' } },
        ];
        for (const row of rows) { await sleep(40); onProgress?.(row); }
        return { ok: true, items: rows };
    },
    async probeRealModels(body, { onProgress } = {}) {
        const rows = [
            { provider: 'a', model: 'm1', ok: true, ms: 12 },
            { provider: 'b', model: 'm2', ok: false, ms: 50, error: 'upstream 503' },
        ];
        for (const row of rows) { await sleep(40); onProgress?.(row); }
        return { ok: true, items: rows };
    },
};

const quiet = { info() {}, warn() {}, error() {} };
const gateway = createOpenAiGateway({ env, uiBridge: bridge, logger: quiet, options: { isInferenceEnabled: () => false } });
const base = `http://127.0.0.1:${port}`;

async function readStream(path, body, key) {
    const response = await fetch(base + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-device-key': key },
        body: JSON.stringify(body),
    });
    const ctype = response.headers.get('content-type') ?? '';
    const text = await response.text();
    const lines = text.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
    return { status: response.status, ctype, lines, text };
}

try {
    await gateway.start();
    // 网关在隔离 home 里自己生成的 key（不碰真实 ~/.dsh）。
    const key = readFileSync(join(home, 'openai-gateway', 'api-key'), 'utf8').trim();
    assert.ok(key.length > 0, '网关应生成 api-key');

    // 1) 真测能力：start → 两条 item → done；失败项带原因。
    {
        const r = await readStream('/dsh/models/probe-capabilities', { items: [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }], force: true }, key);
        assert.equal(r.status, 200);
        assert.match(r.ctype, /application\/x-ndjson/, `content-type 不对：${r.ctype}`);
        assert.deepEqual(r.lines.map((l) => l.phase), ['start', 'item', 'item', 'done']);
        assert.equal(r.lines[0].total, 2);
        assert.equal(r.lines[1].item.provider, 'a');
        assert.equal(r.lines[2].item.provider, 'b');
        assert.equal(r.lines[2].item.image.detail, 'upstream 500');
        assert.equal(r.lines[2].item.reasoning.status, 'rejected');
        assert.equal(r.lines.at(-1).items.length, 2);
    }
    // 2) 真测连通：同一套流格式，失败项带上游原因。
    {
        const r = await readStream('/dsh/models/probe-real', { items: [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }] }, key);
        assert.deepEqual(r.lines.map((l) => l.phase), ['start', 'item', 'item', 'done']);
        assert.equal(r.lines[2].item.error, 'upstream 503');
    }
    // 3) 逐条到达（不是攒到最后）：边读边记时刻，第二条应明显晚于第一条。
    {
        const response = await fetch(`${base}/dsh/models/probe-real`, {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-device-key': key },
            body: JSON.stringify({ items: [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }] }),
        });
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const started = performance.now();
        const arrivals = [];
        let buffer = '';
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let i;
            while ((i = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1);
                if (line) arrivals.push({ at: performance.now() - started, phase: JSON.parse(line).phase });
            }
        }
        assert.ok(arrivals[0].at < 30, `首行 ${arrivals[0].at}ms 才到，不像流式`);
        const firstItem = arrivals.find((a) => a.phase === 'item');
        const secondItem = arrivals.filter((a) => a.phase === 'item')[1];
        assert.ok(secondItem.at - firstItem.at >= 30, `两条结果只隔 ${secondItem.at - firstItem.at}ms，是攒着一起发的`);
    }
    // 4) 桥抛错：HTTP 已 200，末行 phase:error 带原因（前端据此走失败分支）。
    {
        const port2 = await freePort();
        const broken = createOpenAiGateway({
            env: { ...env, DSH_OPENAI_GATEWAY_PORT: String(port2) },
            uiBridge: { probeCapabilities: async () => { throw new Error('桥炸了'); } },
            logger: quiet, options: { isInferenceEnabled: () => false },
        });
        await broken.start();
        try {
            const response = await fetch(`http://127.0.0.1:${port2}/dsh/models/probe-capabilities`, {
                method: 'POST', headers: { 'content-type': 'application/json', 'x-device-key': key },
                body: JSON.stringify({ items: [{ provider: 'a', model: 'm1' }] }),
            });
            assert.equal(response.status, 200, '流已开始，状态码只能是 200');
            const lines = (await response.text()).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
            assert.deepEqual(lines.map((l) => l.phase), ['start', 'error']);
            assert.match(lines.at(-1).msg, /桥炸了/);
        }
        finally {
            await broken.close({ drainActiveMs: 0 }).catch(() => {});
        }
    }
    console.log('PASS 网关真测流：NDJSON 逐条到达 / start 计数 / 失败项带原因 / 桥抛错回 phase:error');
}
finally {
    await gateway.close({ drainActiveMs: 0 }).catch(() => {});
    rmSync(home, { recursive: true, force: true });
}

async function freePort() {
    const s = createServer();
    await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
    const p = s.address().port;
    await new Promise((resolve) => s.close(resolve));
    return p;
}
