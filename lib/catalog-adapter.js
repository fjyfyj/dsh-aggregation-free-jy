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
