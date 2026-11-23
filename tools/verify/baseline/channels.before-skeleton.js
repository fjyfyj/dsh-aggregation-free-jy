        async channels() {
            const units = readChannelUnits();
            const snapshot = readBalanceSnapshot();
            const claimedByName = claimsTodayByName();
            const now = Date.now();
            // 今天（UTC+8）的 Token 用量按 provider 汇总一次，供每个渠道卡片用。
            const dayMapToday = new Map();
            try {
                const todayKey = formatDay(now);
                for (const [day, buckets] of readTokenLedgerDayMap()) {
                    if (day !== todayKey) continue;
                    for (const [key, bucket] of buckets) {
                        const parts = String(key).split('|');
                        if (parts.length !== 4) continue;
                        const [, provider] = parts;
                        const tk = (bucket.inputTokens ?? 0) + (bucket.outputTokens ?? 0)
                            + (bucket.cacheReadTokens ?? 0) + (bucket.reasoningTokens ?? 0);
                        const list = dayMapToday.get(provider) ?? [];
                        list.push(tk);
                        dayMapToday.set(provider, list);
                    }
                }
            }
            catch { /* 账本读不到就全 0 */ }
            let pointsToday = [];
            try { pointsToday = readPointsDay(formatDay(now)) ?? []; }
            catch { pointsToday = []; }
            // ⚠️ 并发而非串行（2026-11-23）：每个渠道的 `await ctx.llm.listModels(d.id)`
            //    在缓存过期/上游慢时会真的打网络（30s 级超时），串行 = 所有慢渠道耗时**相加**
            //    （实测 /dsh/channels 冷启 5~8s）。并发后总耗时降到「最慢那一个」。
            //    用定长数组按 registry 索引写入保序（前端依赖渠道顺序），
            //    RemoteCatalogGate 自带 inFlight 并发去重、acctBalBusy.add/delete 同步原子，均无竞态。
            const channelDefs = PROVIDER_REGISTRY.filter((x) => x.channel === true);
            const out = new Array(channelDefs.length);
            await Promise.all(channelDefs.map(async (d, di) => {
                // 单渠道出错**不能拖垮整张列表**（否则页面看起来「渠道全没了、按钮全哑」）。
                try {
                let entries = [];
                try { entries = pool.listAccountsByProvider(d.id) ?? []; } catch { entries = []; }
                let models = [];
                // 展示名：网页端原来只拿到 id（Qoder 那边全是 `dmodel` 这种裸串），
                // 而 DSH 对话界面的模型选择里是有中文名的 ⇒ 这里把名字一起带出去。
                const modelNames = {};
                try {
                    const listed = await ctx.llm.listModels(d.id);
                    if (Array.isArray(listed)) {
                        for (const m of listed) {
                            if (typeof m?.id === 'string') models.push(m.id);
                        }
                    }
                } catch { models = []; }
                // ⚠️ 宿主 `LlmRuntime.listModels()` 会**按白名单重建**模型对象，
                // 展示名可能在这一步被裁掉（实测：Qoder 中国版网页端只剩裸 id，
                // 而对话框里名字正常）。故名字改从**适配器自己的全量目录**取，
                // 它不经宿主裁剪，且含已关闭模型（`listAllModels`）。
                // 冻结/关闭的渠道：宿主只回 1 个模型，展示上要按适配器全量目录补齐，
                // 否则「模型管理」里整条渠道只剩一行（用户 2026-11-21 报障）。
                const showAllModels = channelOptsStore.isFrozen(d.id) || pool.providerClosedFor?.(d.id) === true;
                const adapter = modelAdapters[d.id];
                try {
                    const full = typeof adapter?.listAllModels === 'function' ? adapter.listAllModels() : undefined;
                    if (Array.isArray(full)) {
                        for (const m of full) {
                            if (typeof m?.id !== 'string') continue;
                            if (showAllModels && !models.includes(m.id)) models.push(m.id);
                            const label = m.name ?? m.displayName;
                            if (typeof label === 'string' && label !== '' && label !== m.id) modelNames[m.id] = label;
                        }
                    }
                } catch { /* 目录读不到就只用宿主给的名字 */ }
                const counts = countAccountStates(entries, now);
                const modelOn = modelToggles(d.id, models);
                // 渠道卡片上的「今日消耗 / 今日 Token」：两个数都必须来自真实账本
                //（用户 2026-11-21 报障：一直显示 0，因为 `tk` 被写死在渠道基座、
                //  `use` 这个字段以前**根本不存在**）。
                const todayTokensOf = (providerId) => {
                    let sum = 0;
                    for (const bucket of dayMapToday.get(providerId) ?? []) sum += bucket;
                    return sum;
                };
                const todayUseOf = (providerId) => {
                    let sum = 0;
                    for (const rec of pointsToday) {
                        if (rec?.kind !== 'spend' || rec.channel !== providerId) continue;
                        sum += Math.abs(Number(rec.amount ?? 0));
                    }
                    return sum;
                };
                out[di] = {
                    ...shapeChannelBase({
                        id: d.id,
                        name: d.label ?? d.displayName ?? d.id,
                            // `on` = 该渠道的**模型**是否参与路由/展示（卡片开关）；
                        // 与「冻结」（整体停用）是两件事，见下面 frozen。
                        on: pool.providerClosedFor?.(d.id) !== true,
                        // 口径以静态声明为准（xlh = Token），扫描器推断只作兜底
                        unit: resolveUnit(d.id, units),
                        // 快照空时用账号级缓存求和兜底（与 overview 同一口径）
                        pts: (() => {
                            let sum = 0;
                            let any = false;
                            for (const entry of entries) {
                                const hit = balanceOfAccount(entry);
                                const pts = Number(hit?.pts);
                                if (Number.isFinite(pts)) { sum += pts; any = true; }
                            }
                            if (any) return sum;
                            const cached = snapshot?.get(d.id);
                            return typeof cached === 'number' && Number.isFinite(cached) ? cached : 0;
                        })(),
                        tk: 0,
                    }),
                    models,
                    modelNames,
                    // 每日免费额度（没声明的渠道给 null，前端不显示，不编数字）
                    dailyQuota: dailyQuotaOf(d.id),
                    modelOn,
                    // 三个开关都读**真实持久化值**（hdr=永久积分锁定 / strict=严格顺序 / skip=限流跳过）
                    opts: optsOf(d.id),
                    // 各渠道**真的支持**哪些添加方式（账号密码 / 浏览器授权 / 粘贴 Key）。
                    // ⚠️ 以前这里恒为空数组 ⇒ 面板上「添加账号」点了没有任何反应
                    //（用户 2026-11-21 报障「基本上全部渠道都添不了」）。
                    auth: { methods: methodsOfChannel(d.id) },
                    // 冻结 = 在「管理渠道」里关掉：不连接、不领取、界面隐藏。
                    // ⚠️ 与卡片上的 `on` **不同**：卡片关掉只是不用它的模型，照常连接与签到。
                    frozen: channelOptsStore.isFrozen(d.id),
                    // 渠道卡片用：今日消耗积分（按渠道的差值记账）与今日 Token 量
                    use: todayUseOf(d.id),
                    todayTokens: todayTokensOf(d.id),
                    ...counts,
                    // ⚠️ `off` 在前端是**已关闭模型 id 的数组**（模型抽屉、全开/全关都按它算）。
                    // 账号计数里也有个 `off`（停用账号数），同名撞车会让前端 `o.indexOf` 抛错、
                    // 整张渠道列表渲染中断——这是 2026-11-21「设置打不开、渠道出不来」的根因，故改名。
                    off: models.filter((m) => modelOn[m] === false),
                    offAccounts: counts.off,
                    accounts: entries.map((entry) => {
                        // 顺手排一轮余额刷新（不 await）；这次没查到就先给空态。
                        refreshAccountBalance(d.id, entry);
                        const bal = balanceOfAccount(entry);
                        return {
                            ...shapeAccount(entry, {
                                claimedByName, now,
                                pts: bal?.pts ?? 0,
                                buckets: bal?.buckets ?? [],
                            }),
                            ...(bal?.quotaLimit !== undefined ? { quotaLimit: bal.quotaLimit } : {}),
                            ...(bal?.quotaUsed !== undefined ? { quotaUsed: bal.quotaUsed } : {}),
                        };
                    }),
                };
                }
                catch (error) {
                    // 该渠道整块出问题：记一条日志、跳过它，**其余渠道照常返回**。
                    ctx.logger?.warn?.(`[fjy] 渠道 ${d.id} 生成失败，已跳过: ${String(error?.message ?? error)}`);
                    // out[di] 保持 undefined，下面 filter 掉 —— 与串行版「整条跳过」逐字同义。
                }
            }));
            // 并发按索引写入保序；失败渠道的 undefined 槽位过滤掉，等价于串行版的跳过。
            return out.filter((x) => x !== undefined && x !== null);
        },
