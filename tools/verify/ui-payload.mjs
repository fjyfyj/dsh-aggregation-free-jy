// 账号中枢的传输开销（2026-12-09）：
// 用户报障「另一台更好的手机点开插件再切回对话直接卡死」——
// 这页原先 635KB 明文、其中 27% 是 base64 内嵌字体，且网关不压缩。
// 拆出字体 + gzip 后：HTML 454KB → 传输 170KB，字体单独缓存。
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = new URL('../../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');

// ① 字体必须已拆出，HTML 里不许再有 base64 字体
{
    const html = read('lib/ui/zhishu.html');
    const fontPath = fileURLToPath(new URL('lib/ui/material-icons.woff2', root));
    assert.ok(existsSync(fontPath), '图标字体必须拆成独立文件');
    const fontBytes = statSync(fontPath).size;
    assert.ok(fontBytes > 50_000, `字体文件太小（${fontBytes}），可能没拆全`);
    assert.doesNotMatch(html, /url\(data:font\/woff2;base64,/, 'HTML 里不许再有 base64 内嵌字体');
    assert.match(html, /url\('material-icons\.woff2'\)/, 'CSS 要指向独立字体文件');
    assert.ok(html.length < 560_000, `HTML 字符数应在预算内（2.5.24 加了正负柱状图与活跃联动），实测 ${html.length}`);
    /* 真正影响手机加载卡顿的是**网络传输字节数（gzip 后）**，单独锁死 < 210KB */
    const gzBytes = gzipSync(Buffer.from(html, 'utf-8')).length;
    assert.ok(gzBytes < 210 * 1024, `gzip 传输体积应 < 210KB，实测 ${(gzBytes / 1024).toFixed(1)}KB`);
}

// ② 网关必须：能发字体（带长缓存）、HTML 支持 gzip
{
    const server = read('lib/openai-gateway/server.js');
    assert.match(server, /'\/ui\/material-icons\.woff2'/, '网关要能发字体文件');
    assert.match(server, /immutable/, '字体必须带长缓存（否则拆了也白拆：iframe 每次重建都重下）');
    assert.match(server, /gzipSync/, 'HTML 要支持 gzip 传输');
    /* ⚠️ 光 import/调用还不够：必须**真的把压缩结果写进响应**并带上
       `content-encoding`（反向验证实测：删掉那两行后，只查 gzipSync 的断言照样绿）。 */
    assert.match(server, /'content-encoding': 'gzip'/, '要把 content-encoding 置为 gzip');
    const uiSeg = server.slice(server.indexOf("reqPath === '/ui'"), server.indexOf("reqPath === '/ui/material-icons.woff2'"));
    assert.match(uiSeg, /response\.end\(zipped\)/, '必须发送压缩后的字节（不是明文）');
    assert.match(server, /accept-encoding/i, '必须看客户端是否声明支持 gzip');
    assert.match(server, /vary: 'accept-encoding'/, '必须带 vary，否则中间缓存会发错版本');
}

// ③ 真压一遍：压缩率必须显著
{
    const html = read('lib/ui/zhishu.html');
    const gz = gzipSync(Buffer.from(html, 'utf-8'));
    const ratio = 1 - gz.length / Buffer.byteLength(html, 'utf-8');
    assert.ok(ratio > 0.5, `gzip 压缩率应 >50%，实测 ${(ratio * 100).toFixed(0)}%`);
    console.log(`  HTML ${(Buffer.byteLength(html) / 1024).toFixed(0)}KB → gzip ${(gz.length / 1024).toFixed(0)}KB（省 ${(ratio * 100).toFixed(0)}%）`);
}

console.log('✓ 页面开销：字体独立可缓存 / gzip 压缩 / 长缓存头');
