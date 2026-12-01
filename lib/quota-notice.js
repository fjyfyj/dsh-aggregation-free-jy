/**
 * 上游把「额度用尽」包装成 **HTTP 200 + 正文广告文案** 时的识别判据。
 *
 * ## 为什么需要这个模块（用户 2026-12-01 报障，真实故障）
 *
 * 肖恩AI（go.toter.me）余额耗尽时，不返回 402，而是回 **200 + 一段中文开卡文案**
 *（「🔔 「xxx」标价 200 额度/次，你的可用额度已于当前到期…你的肖恩AI（Sean AI）
 * 免费额度已经用完啦～…」）。适配器按「200 即成功」处理，把这段文案当作模型正文
 * 流给下游。
 *
 * 后果正是用户描述的现象：
 * - **不换号**：账号轮换只看 `response.ok` / 402 / 429，200 直接算成功；
 * - **不换渠道**：聚合层看到的是一轮「有内容、正常结束」的回答，零输出改道、
 *   首字超时、续写改道**全部不触发**；
 * - 用户看到的是通篇推销文案，而且同一个坏账号会一直占着首位（因为没有任何
 *   失败事实被记录，连冷却都不会记）。
 *
 * ## 判据为什么必须是「高置信短语」而不是「含额度二字」
 *
 * 正常回答里出现「额度」「余额」「套餐」太常见（用户就是在问 API 计费）。
 * 用关键词会**误杀真回答** —— 那是比漏判更糟的错误：用户的问题被一句
 * 「额度不足」顶掉，还没有任何报错。
 *
 * ⇒ 只认**广告文案独有**的整句短语（「不够扣一次」「每日签到领额度」
 * 「直充本号免换」这类），以及「额度词 + 该站点域名」的强组合。
 *
 * ⚠️ 本模块只做**纯文本判定**，不碰网络、不读时钟，便于单测。
 *
 * @module lib/quota-notice.js
 */

/**
 * 嗅探窗口：累计正文达到这么多字符还没命中，就认定「不是广告」并放行。
 *
 * ⚠️ 取值权衡：广告文案的开头 40 字内就同时含「标价」与「额度」，
 * 120 字足够覆盖「分帧到达」的抖动；而正常回答最多因此延迟 120 字
 *（几帧的量，通常几百毫秒），不值得为了消除这点延迟去冒误判风险。
 */
export const QUOTA_NOTICE_SNIFF_LIMIT = 120;

/**
 * 高置信短语：**任何一条**命中即判定为额度提示。
 *
 * ⚠️ 新增条目必须满足两个条件：
 * 1. 是**整句/半句**的固定说法，不是单个词 —— 单词会误杀正常回答；
 * 2. 在该站点的广告文案里稳定出现（宁可少收一条，也不要收一条会误判的）。
 */
const QUOTA_NOTICE_PHRASES = Object.freeze([
  '免费额度已经用完',
  '额度已经用完',
  '可用额度已于',
  '不够扣一次',
  '每日签到领额度',
  '直充本号免换',
  '全模型无限月卡',
  '免登录直充',
  '额度用完啦',
]);

/**
 * **错误消息**里的额度用尽判据（宽松版）。
 *
 * ⚠️ 为什么不和 {@link QUOTA_NOTICE_PHRASES} 合并：这两个函数用在**完全不同的
 * 证据强度**上 ——
 *
 * | 用途 | 输入 | 误判的代价 |
 * |---|---|---|
 * | {@link looksLikeQuotaNotice} | 模型**正文** | 用户的正常回答被顶掉（极严重） |
 * | 本函数 | 上游**错误消息** | 一个本来就失败的请求被归类得更准（几乎无代价） |
 *
 * 正文里出现「额度已用完」可能只是模型在正常回答用户的问题（「我的额度已用完了怎么办」），
 * 所以正文判据只认**广告文案独有**的整句；而错误消息本来就已经是失败，
 * 归类成 quota 只会让它更快被冷却，不会误伤任何正常内容。
 */
const QUOTA_EXHAUSTED_HINTS = Object.freeze([
  '额度已用完',
  '额度用尽',
  '额度不足',
  '余额不足',
  '余额已用尽',
  '每日额度已用完',
  '共享额度',
  'quota exceeded',
  'insufficient quota',
  'insufficient_quota',
  'rate limit exceeded',
]);

/**
 * **错误消息**里是否在说「额度/余额用尽」（宽松判据，只用于已失败的请求）。
 *
 * @param {unknown} message 上游或适配器给的错误消息
 * @returns {boolean}
 */
export function mentionsQuotaExhausted(message) {
  if (typeof message !== 'string' || message === '') return false;
  // ⚠️ 两边都要**去掉空白**再比：只规范化输入时，`quota exceeded` 这类**带空格**
  //    的词条永远匹配不上被压平成 `quotaexceeded` 的输入（实测被用例抓住）。
  const flat = message.toLowerCase().replace(/\s+/g, '');
  return QUOTA_EXHAUSTED_HINTS.some((hint) => flat.includes(hint.toLowerCase().replace(/\s+/g, '')));
}

/** 广告文案里必然出现的站点域名（与额度词组合时才作为判据）。 */
const QUOTA_NOTICE_HOSTS = Object.freeze(['go.toter.me', 'toter.me', 'ygxnhzy.cn']);

/** 与域名组合使用的「额度」词。 */
const QUOTA_NOTICE_WORDS = Object.freeze(['额度', '余额', '套餐', '周卡', '月卡']);

/**
 * 推销话术词：**必须与域名、额度词三者同现**才作为判据。
 *
 * ⚠️ 为什么组合要收到三要素（实测踩过的误杀）：只用「域名 + 额度」时，
 * 用户自己问「go.toter.me 的额度还剩多少？」会命中 —— 那是**正常提问**，
 * 被顶成「额度用尽」会静默换号并让用户的问题消失。推销词是广告文案独有的
 *（用户不会同时说「额度」「周卡」「签到」还带个购买链接）。
 */
const QUOTA_NOTICE_PITCH = Object.freeze(['周卡', '月卡', '开通', '直充', '签到', '购买']);

/**
 * 这段正文像不像「额度用尽的广告文案」。
 *
 * @param {string} text 已累积的正文（可以只有前几十字）
 * @returns {boolean}
 */
export function looksLikeQuotaNotice(text) {
  if (typeof text !== 'string' || text === '') return false;
  // 广告文案不会很长；超长文本几乎一定是真回答，直接放行（也省掉字符串扫描）。
  if (text.length > 4_000) return false;
  // 去掉空白再匹配：广告文案里有多处分段与全角空格，原样比对会漏。
  const flat = text.replace(/\s+/g, '');
  for (const phrase of QUOTA_NOTICE_PHRASES) {
    if (flat.includes(phrase)) return true;
  }
  // 组合判据：站点域名 + 额度词。单独域名可能是用户自己在讨论这个站；
  // 单独「额度」更常见。两者同现才判。
  const hasHost = QUOTA_NOTICE_HOSTS.some((host) => flat.includes(host));
  if (!hasHost) return false;
  return QUOTA_NOTICE_WORDS.some((word) => flat.includes(word))
    && QUOTA_NOTICE_PITCH.some((word) => flat.includes(word));
}