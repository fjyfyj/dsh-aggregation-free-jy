/**
 * 「环形缓冲 + 去抖落盘」的共用骨架。
 *
 * ## 为什么单独成模块
 *
 * 三个环形表都要同一套动作：**读盘 → 归一化 → 裁到上限 → 去抖写回**：
 *
 * | 使用者 | 文件 | 记什么 |
 * |---|---|---|
 * | `ui-settings.js` 的操作日志 | `op-log.json` | 人做的动作（加号/删号/领取/改设置） |
 * | `call-log.js` 的调用记录 | `call-log.json` | 每一次模型调用的成功/失败流水 |
 * | `dispatch-trace.js` 的派发时间线 | `dispatch-trace.json` | 每轮派发先试谁、等多久、为什么换 |
 *
 * 三者**互不相同、互不覆盖**，但写盘逻辑逐字一样（tmp + rename 防并发抢文件、
 * 去抖避免每笔调用都写一次盘、写失败只影响「重启后还能看」而绝不反噬主流程）。
 * 各写一份必然漂移 —— 本仓库既有约定就是这类原语只留一份实现。
 *
 * ## 纪律
 *
 * - **不写凭据**：调用方负责在写入前做脱敏（见 `call-log.js` / `dispatch-trace.js`）。
 * - **路径为空串 = 纯内存**（测试替身、home 解析不到时退化）。
 * - **读盘损坏 = 按空处理**并留一条 warn，绝不让一条坏文件把面板/调用路径带崩。
 *
 * @module lib/ring-persist
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** 落盘去抖：调用比操作频繁得多，逐笔写盘毫无必要（几百行 × 每请求）。 */
export const PERSIST_DEBOUNCE_MS = 3_000;

/**
 * 环形缓冲的文件读写骨架。
 *
 * 只负责「把一份数组读写到磁盘」，**不负责**上限裁剪与数据形状 —— 那是使用者的事。
 */
export class RingFileStore {
    /**
     * @param {{ path?: string, logger?: object, debounceMs?: number }} [options]
     *        `path` 为空串 = 纯内存（不读写任何文件）。
     */
    constructor(options = {}) {
        this.path = options.path ?? '';
        this.logger = options.logger;
        this.debounceMs = options.debounceMs ?? PERSIST_DEBOUNCE_MS;
        this.timer = null;
        this.readOnce = false;
        this.data = null;
    }

    /**
     * 读盘（幂等）。返回 `{ schema, items }`；文件不存在 / 损坏 / 无路径都返回空数组。
     *
     * ⚠️ **读失败只留 warn、返回空**：坏文件不该让调用方看到「记录莫名消失」之外的
     * 任何行为，更不该把主路径带崩（用户看到的是面板数据为空，不是请求报错）。
     */
    read() {
        if (this.readOnce) return this.data;
        this.readOnce = true;
        const empty = { schema: null, items: [] };
        if (this.path === '') {
            this.data = empty;
            return this.data;
        }
        try {
            if (!existsSync(this.path)) {
                this.data = empty;
                return this.data;
            }
            const parsed = JSON.parse(readFileSync(this.path, 'utf-8'));
            const items = Array.isArray(parsed) ? parsed : parsed?.items;
            this.data = {
                schema: typeof parsed?.schema === 'string' ? parsed.schema : null,
                items: Array.isArray(items) ? items : [],
            };
        }
        catch (error) {
            this.logger?.warn?.(`[fjy] 读取 ${this.path} 失败，按空处理: ${String(error)}`);
            this.data = empty;
        }
        return this.data;
    }

    /** 立即写盘（tmp + rename，避免多 profile 并发抢固定 tmp 名）。 */
    write(schema, items) {
        if (this.path === '') return;
        try {
            mkdirSync(join(this.path, '..'), { recursive: true });
            const tmp = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
            writeFileSync(tmp, JSON.stringify({ schema, items }), 'utf-8');
            renameSync(tmp, this.path);
        }
        catch (error) {
            /* 落盘失败只影响「重启后还能看」，不影响主流程。 */
            this.logger?.warn?.(`[fjy] 写 ${this.path} 失败: ${String(error)}`);
        }
    }

    /** 去抖写盘：常驻引擎里不让待写定时器拖住进程退出（`unref`）。 */
    schedule(schema, items) {
        if (this.path === '' || this.timer !== null) return;
        this.timer = setTimeout(() => {
            this.timer = null;
            this.write(schema, items);
        }, this.debounceMs);
        this.timer?.unref?.();
    }
}
