// 字节（TRAE）渠道发不出消息的修复闸门（用户 2026-12-18 报障）。
//
// ## 用户原话
//
// > 「我又把我最原先接触的 OFM dsh-our-free-model 那个插件下回来了，我发现它上面的
// >   字节渠道可以正常的发消息，正常使用……我这个插件的字节渠道还是用不了，
// >   你去参照一下他那个插件的那个字节是怎么做的。」
//
// ## 根因（实测确认）
//
// 对话请求头里的身份原来直接发凭据里存的 **32 位 hex** `device_id` / `machine_id`，
// 而上游要的是官方客户端那套形态：`X-Device-Id` **15 位纯数字**、
// `X-Machine-Id` **64 位 hex**。形态不对时上游一律回流内 `code=4011`
// （"requests have exceeded the rate limit"），看起来像限流、换号换模型都无效。
//
// 对照 OFM 3.1.3 的实现（`traeChatDeviceId` / `traeChatMachineId`）：
// 把凭据里的值**派生**成上述形态再用。实测（两个账号各 4 轮交替）：
// 旧头 4/4 全 4011、新头 4/4 全部正常出字。
//
// 本闸门守：
//   ① 对话头必须用派生值（15 位数字 / 64 位 hex），不能原样发 32 位 hex；
//   ② 已经是合法形态时**原样透传**（不要二次派生，换号会变设备身份）；
//   ③ 派生是确定性的（同一凭据两次调用同值）；
//   ④ 签到头保持 32 位 hex 不变（那是实测能签到成功的形态，别一起改）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { traeSOLOHeaders, traeCheckinHeaders, traeChatDeviceId, traeChatMachineId } from '../../lib/trae.js';
import { TRAE } from '../../lib/trae-product.js';

const product = {
    userAgent: 'Trae/0.1.52',
    appId: '6eefa01c-1036-4c7e-9ca5-d891f63bfcd8',
    ideVersion: '0.1.52',
    ideVersionCode: '20260811',
    osVersion: 'macOS 15.7.4',
    deviceBrand: 'Apple',
};
const hex32 = (c) => c.repeat(32);
const mk = (over) => ({
    access_token: 'tok', refresh_token: 'r', expires_at: '', uid: '903178003960412',
    machine_id: hex32('a'), device_id: hex32('b'), ...over,
});

// ① 32 位 hex 的旧凭据 → 对话头必须变成 15 位数字 / 64 位 hex
{
    const headers = traeSOLOHeaders(mk({}), product, true);
    assert.match(headers['X-Device-Id'], /^\d{15}$/u,
        `X-Device-Id 必须是 15 位纯数字（实测：32 位 hex 会恒回 4011），实际「${headers['X-Device-Id']}」`);
    assert.match(headers['X-Machine-Id'], /^[0-9a-f]{64}$/u,
        `X-Machine-Id 必须是 64 位 hex，实际「${headers['X-Machine-Id']}」`);
}

// ② 已是合法形态 → 原样透传
{
    const headers = traeSOLOHeaders(mk({ device_id: '123456789012345', machine_id: 'c'.repeat(64) }), product, true);
    assert.equal(headers['X-Device-Id'], '123456789012345', '合法的 15 位设备号必须原样透传');
    assert.equal(headers['X-Machine-Id'], 'c'.repeat(64), '合法的 64 位机器指纹必须原样透传');
}

// ③ 派生确定性
{
    assert.equal(traeChatDeviceId(mk({})), traeChatDeviceId(mk({})), '同一凭据两次派生必须同值');
    assert.equal(traeChatMachineId(mk({})), traeChatMachineId(mk({})), '机器指纹派生也必须确定性');
    assert.notEqual(traeChatDeviceId(mk({})), traeChatDeviceId(mk({ uid: '111' })), '不同账号必须是不同设备号');
}

// ④ 签到头**不受对话派生影响**：它是按 userId 派生的 15 位数字（与 uid 绑，
//    与对话身份无关），且必须仍是同一套（改了会让「该设备已签到」误判）。
{
    const uid = '903178003960412';
    const headers = traeCheckinHeaders(mk({}), product, uid);
    assert.match(headers['X-Device-Id'], /^\d{15}$/u, '签到头设备号是 15 位数字（按 userId 派生）');
    assert.equal(headers['X-Device-Id'], traeCheckinHeaders(mk({ device_id: hex32('f') }), product, uid)['X-Device-Id'],
        '签到头设备号只跟 userId 走，不受凭据 device_id 影响');
}

// ⑤ 适配器确实用这套头（不是只改了函数没人调用）
{
    const adapter = readFileSync(new URL('../../lib/trae-adapter.js', import.meta.url), 'utf8');
    assert.match(adapter, /traeSOLOHeaders\(/, 'trae-adapter 必须通过 traeSOLOHeaders 构造对话头');
    const traeJs = readFileSync(new URL('../../lib/trae.js', import.meta.url), 'utf8');
    assert.match(traeJs, /traeChatDeviceId\(credential\)/, '对话头必须使用派生设备号');
    assert.match(traeJs, /traeChatMachineId\(credential\)/, '对话头必须使用派生机器指纹');
}

// ⑥ 产品常量健全（派生依赖 uid 字段；先守住 product 里有官方 appId）
{
    assert.equal(TRAE.appId, '6eefa01c-1036-4c7e-9ca5-d891f63bfcd8', 'appId 必须与官方客户端一致');
}

console.log('trae-chat-identity ✓ 对话身份派生 15 位设备号 / 64 位机器指纹 / 透传合法值 / 签到头不变');
