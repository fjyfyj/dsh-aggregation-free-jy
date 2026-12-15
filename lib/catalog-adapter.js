/**
 * 「目录委托型」适配器的**公共基类**。
 *
 * ## 它在消除什么（2026-12-04 实测）
 *
 * 27 个渠道适配器里有 **24 个**把同一批方法逐字抄了一遍，合计 **71 份**：
 *
 * | 方法 | 抄了几份 | 方法体 |
 * |---|---|---|
 * | \`providerInfo\` | 17 | 取 \`this.product.id\` / \`displayName\` |
 * | \`prepareCall\` | 20 | \`resolveModel(...)\` + \`stream(options)\` |
 * | \`resolveModel\` | 17 | \`return this.catalog.resolveModel(...)\` |
 * | \`listModels\` | 17 | \`return this.catalog.listModels(...)\` |
 *
 * 判据本身没错，错在**份数**：任何一次改动（比如以后 \`prepareCall\` 要多带一个字段）
 * 都得改 20 处，漏一处不会报错 —— 只会让那一个渠道的行为跟其余 19 个悄悄不一样。
 * 这正是本仓库那条「同一语义两套判据，必有一处是错的」的 71 副本版本。
 *
 * ## ⚠️ 只放**逐字相同**的那几份
 *
 * 各适配器里凡是**有自己逻辑**的同名方法（\`aggregate\` 的 \`resolveModel\` 要先判中止、
 * \`qoder\` 要先拉远端目录、\`officeace\`/\`opencode\`/\`qiniu\` 的 \`listModels\` 走
 * \`this.skeletonCatalog\`、\`zcode\` 有凭据门控……）**一律保留在原文件里**，
 * 由子类覆盖本基类 —— 抽取的边界是「逐字相同」，不是「名字相同」。
 *
 * ## ⚠️ 为什么是基类而不是 mixin / \`Object.assign(prototype)\`
 *
 * 后两种都能省下同样的重复行，但会让「这个方法从哪来」在源码里**看不见**
 * （IDE 跳转、\`grep\` 全部失效），而本仓库的排障习惯正是靠 \`grep\` 定位。
 * 基类继承则在两侧都留得下痕迹：子类 \`extends CatalogBackedAdapter\`、
 * 基类里一眼看到全部共享实现。
 *
 * @module lib/catalog-adapter.js
 */
import { LlmAdapter } from '@deepseek-ai/dsh-llm';

/**
 * 只做「转发给目录」的适配器基类。
 *
 * 子类只需提供 \`this.product\`（\`{ id, displayName }\`）与 \`this.catalog\`
 * （带 \`resolveModel\` / \`listModels\` 的目录对象），其余四个方法从这里继承。
 */
export class CatalogBackedAdapter extends LlmAdapter {
    /**
     * 该适配器负责的 provider 描述。
     *
     * @param provider 调用方给的 provider id；空串/非字符串 ⇒ 回落到本产品自己的 id。
     *   ⚠️ 保留这个回落是**契约**：DSH 在部分路径上会以 \`''\` 询问「你是哪个 provider」。
     */
    providerInfo(provider) {
        const id = typeof provider === 'string' && provider.length > 0 ? provider : this.product.id;
        return { id, name: this.product.displayName };
    }

    /**
     * 把「模型 id」解析成带能力信息的模型条目 —— 完全交给目录（含兜底表与远端校正）。
     *
     * @param signal 中止信号**必须原样透传**：目录加载可能走网络，
     *   用户在模型选择器里切换时靠它取消上一次。
     */
    async resolveModel(provider, model, signal) {
        return this.catalog.resolveModel(provider, model, signal);
    }

    /**
     * 列模型（给模型选择器用）。
     *
     * ⚠️ 参数名带 \`_\` 是历史写法（DSH 会传一个 provider 进来，但目录对象已经
     * 绑定到本渠道）——**不改名**，避免无意义地搅动 17 个调用点的语义。
     */
    async listModels(_provider) {
        return this.catalog.listModels(_provider);
    }

    /**
     * **这个渠道的目录是从哪来的**（供 `/dsh/channels` 的 `catalog` 字段与「重新拉取目录」用）。
     *
     * ## ⚠️⚠️ 为什么默认实现放在基类（2026-12-12 用户报障）
     *
     * 用户：「那个重新拉取目录的功能，你只做在了 WB 和 CB 两个渠道而已，其他的没做。」
     * —— 这句话是对的：`refreshCatalog` 的判据是
     * `typeof adapter.catalogSources === 'function'`，而这个方法**只有 buddy 适配器有**
     * （它需要区分「企业端点 / 配置端点」两路结果）。其余十几家目录型适配器
     * 根本没有这个方法 ⇒ 面板上点「重新拉取目录」只会得到
     * 「该渠道不支持重拉目录」，用户以为那个按钮坏了。
     *
     * ⇒ 基类提供**单来源**的默认实现（`scopedOk` 恒 false、「配置端点」承载真实结果），
     *   buddy 继续用自己那份（它有多来源语义，覆盖基类即可）。
     *
     * ⚠️ 这里刻意**不假装**成功：没拉过（`remoteModels` 为空）时 `models: 0` 如实上报。
     */
    catalogSources() {
        const remote = Array.isArray(this.remoteModels) ? this.remoteModels : undefined;
        return {
            // 单来源渠道没有「企业端点」这一层，恒 false 且**不显示成失败**
            // （前端只在 `catalog` 存在时画「来源」条，单来源渠道会看到
            //  「配置端点 成功」这一行 —— 对它们而言那就是唯一来源）。
            scopedOk: false,
            configOk: remote !== undefined,
            complete: remote !== undefined,
            models: remote?.length ?? 0,
            fetchedAt: this.catalogAt || undefined,
        };
    }

    /**
     * **强制重拉目录**（供「重新拉取目录」按钮）。
     *
     * 走目录对象自己的 `refresh()`（它在各家的 `createModelCatalog` 配置里已经接好）；
     * 没有 `refresh` 的渠道如实返回 `supported: false`，不假装拉过。
     */
    async refreshCatalog() {
        if (typeof this.catalog?.refresh !== 'function')
            return { supported: false };
        await this.catalog.refresh();
        const remote = Array.isArray(this.remoteModels) ? this.remoteModels : [];
        return { supported: true, throttled: false, models: remote.length };
    }

    /**
     * **目录内容签名** —— 供 \`RemoteCatalogGate\` 判「这次拉到的东西跟上次一不一样」。
     *
     * ## 为什么放在基类（2026-12-08，用户要求「改 B」）
     *
     * 14 个目录型适配器都自己 \`new RemoteCatalogGate(...)\`。要让「内容没变就别广播」
     * 覆盖全部，签名逻辑只有一处实现才不会漂移 —— 各写一份必然出现「有的家比 id、
     * 有的家比 name」这种分叉，而分叉的后果是**部分渠道仍然每次刷新都广播**
     * （用户要修的那个卡顿只修好一半，且看不出是哪一半）。
     *
     * ## 签什么
     *
     * 取**用户看得见的那份视图**（\`toCatalogEntry\` 的产物）里的稳定字段：
     * \`id\` / \`name\` / \`bareName\` / 模态 / 窗口 / 输出上限 / 推理档位。
     *
     * - 只比 \`id\` 不够：改名、改上下文窗口、上游收回图片能力，用户都看得见，
     *   漏判会让界面停在旧值上（本仓库最怕的「改了没用，重启才好」形态）。
     * - 比整个对象不够：各家 remote 条目常带 \`etag\` / 抓取时刻之类每次都变的字段，
     *   那会让签名恒变 ⇒ 等于没改。
     *
     * ## 取不到时返回 \`undefined\`
     *
     * 目录还没落地（\`remoteModels\` 不是数组）、或某家 \`toCatalogEntry\` 需要额外的
     * 兜底参数而这里给不出 —— 一律返回 \`undefined\`，闸门据此**退回恒广播**（旧行为）。
     * 宁可多播一次（慢一点），不可少播一次（界面停在旧目录）。
     */
    catalogSignatureOf() {
        const models = this.remoteModels;
        if (!Array.isArray(models) || models.length === 0) return undefined;
        const parts = [];
        for (const model of models) {
            if (model === null || typeof model !== 'object') continue;
            let entry;
            try {
                /* ⚠️ 部分家的 `toCatalogEntry` 需要兜底参数（`fallback` / `all`），这里
                   给不出 ⇒ 它会抛或返回残缺对象。两种情况都按「取不到」处理：
                   退回原始字段，绝不因为签名去干扰真实目录构造。 */
                entry = this.toCatalogEntry?.(model);
            }
            catch {
                entry = undefined;
            }
            const id = String(entry?.id ?? model.id ?? '');
            if (id === '') continue;
            /**
             * ⚠️⚠️ **每个字段都要「视图 ∪ 原始条目」两处取**（实测缺陷，2026-12-08）。
             *
             * 有几家的 `toCatalogEntry` **不是**从入参 model 取字段，而是回查另一份索引：
             * `trae` 查 `this.remoteMeta`、`loomy` / `raccoon` / `zcode` 查 `fallbackIndex`、
             * `buddy` 的第二个参数就是「全量目录」。那份索引在签名时刻**可能还没建好**
             * （或与 `remoteModels` 不同步）⇒ 视图里该字段是 `undefined`。
             *
             * 只信视图的后果实测到了：给 `trae` 换一个 `contextWindow`，签名**一点没变**
             * ⇒ 改窗口被判成「没变」⇒ 界面停在旧值上（正是本仓库最怕的
             * 「改了没用、重启才好」形态）。
             *
             * ⇒ 两处都取、`??` 串联：视图优先（那是用户真正看到的），视图缺就用原始条目。
             *   两边都缺才算空 —— 那种情况本来就无从判定。
             */
            const pick = (fromView, fromRaw) => fromView ?? fromRaw ?? '';
            const name = String(pick(entry?.name, model.name));
            const bare = String(pick(entry?.bareName, model.bareName));
            const modalities = Array.isArray(entry?.inputModalities)
                ? entry.inputModalities.join('+')
                : Array.isArray(model.inputModalities) ? model.inputModalities.join('+') : '';
            const window = pick(entry?.contextWindow, model.contextWindow);
            const maxTokens = pick(entry?.maxTokens, model.maxTokens);
            const efforts = Array.isArray(entry?.reasoning?.efforts)
                ? entry.reasoning.efforts.map((effort) => String(effort?.id ?? '')).join('+')
                : Array.isArray(model.reasoningLevels) ? model.reasoningLevels.join('+') : '';
            parts.push([id, name, bare, modalities, window, maxTokens, efforts].join('\u0001'));
        }
        if (parts.length === 0) return undefined;
        /* 顺序也是内容：上游把两个模型对调，选择器的顺序就变了，用户看得见。 */
        return parts.join('\u0002');
    }

    /**
     * 发消息前的准备：先解析模型，再把 \`stream\` 包成适配器契约要的形状。
     *
     * ⚠️ 这里**不得**再塞 \`inputModalities\` 之类的字段（2026-10-21 的教训）：
     * 那些字段是 \`resolveModel\` 的产物，重复写一次会与目录给出的值打架。
     */
    async prepareCall(provider, model, signal) {
        return {
            model: await this.resolveModel(provider, model, signal),
            stream: (options) => this.stream(options),
        };
    }
}
