window.__ModuleLoader__.load({
  id: 'dsh-our-free-model-balance-zxp',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /**
     * Render-error boundary. An occupant that throws takes the composer down
     * with it, so nothing this plugin draws is allowed to escape upward.
     */
    class Boundary extends React.Component {
      constructor(props) { super(props); this.state = { err: '' }; }
      static getDerivedStateFromError(error) { return { err: String((error && error.message) || error) }; }
      componentDidCatch(error, info) {
        // 静默返回 null 会把「插件坏了」和「这里什么都不该显示」变成同一种表现。
        // 留一条 console.error，用户报「闪一下就没了」时能直接看到原因。
        try {
          console.error('[our-free-model-balance-zxp] 渲染失败：', error, info && info.componentStack);
        } catch { /* console 都没有就算了 */ }
      }
      render() {
        // 出错时显示一行小字而不是 null。返回 null 会让「插件坏了」和
        // 「这里本来就不该有东西」变成同一种表现，用户只能报「没显示」，
        // 而没有任何线索说明是哪一种。
        if (this.state.err !== '') {
          return React.createElement('span', {
            style: { fontSize: 11, color: '#D92D33', opacity: 0.9 },
            title: this.state.err,
          }, '余额插件出错');
        }
        return this.props.children;
      }
    }

    // Resolved against the page base rather than an origin-absolute path: the
    // harness can be mounted under a reverse-proxy sub-path, where a leading
    // slash drops the prefix and the request misses the app entirely.
    const ENDPOINT = (() => {
      try { return new URL('api/our-free-model-balance-zxp', document.baseURI).pathname; }
      catch { return '/api/our-free-model-balance-zxp'; }
    })();

    const STYLE_ID = 'ofm-balance-styles';

    /**
     * A readout, not a dashboard.
     *
     * Only channels this person is actually signed into appear, so the panel is
     * what they own rather than what exists. Within it, exactly one colour is
     * allowed to alarm: a filled red tag says a channel is used up, and it is
     * the only saturated thing on the surface. Everything with fuel stays quiet,
     * the figure set large and tabular so the column compares down the page, and
     * the current channel — the one the composer's model belongs to — is the
     * only row wearing its vendor's colour.
     *
     * Deliberately absent: per-row cards, gradient decoration, ALL-CAPS tracked
     * labels, dotted meta strings, a rule under every row.
     */
    const CSS = `
      .ofm-balance-wrap { position: relative; display: inline-flex; }

      .ofm-balance-chip {
        display: inline-flex; align-items: center; gap: 6px;
        height: 22px; padding: 0 9px 0 8px; border-radius: 11px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128, 132, 140, .38));
        background: transparent; color: inherit; font: inherit; font-size: 11px;
        line-height: 1; white-space: nowrap; cursor: pointer; opacity: .82;
        transition: opacity .12s ease-out;
      }
      .ofm-balance-chip:hover { opacity: 1; }
      .ofm-balance-chip:focus-visible {
        outline: 2px solid var(--ofm-focus, #4C7DFF); outline-offset: 2px;
      }
      .ofm-balance-mark {
        width: 6px; height: 6px; border-radius: 2px; flex: 0 0 auto;
        background: var(--ofm-mark, #8A8F98);
      }
      .ofm-balance-chip-figure { font-variant-numeric: tabular-nums; font-weight: 600; }
      .ofm-balance-chip-unit { opacity: .6; }
      .ofm-balance-chip[data-spent="true"] { border-color: rgba(217, 45, 51, .55); }

      /* The one alarm in the whole surface: a filled tag, so its contrast is
         guaranteed on any theme instead of depending on a red text colour that
         only works on light backgrounds. */
      .ofm-balance-tag {
        flex: 0 0 auto; font-size: 11px; font-weight: 700; line-height: 1;
        padding: 3px 6px; border-radius: 5px;
        background: #D92D33; color: #FFFFFF;
      }
      .ofm-balance-chip .ofm-balance-tag { font-size: 10px; padding: 2px 5px; }

      .ofm-balance-panel {
        position: absolute; bottom: calc(100% + 8px); left: 0; z-index: 40;
        box-sizing: border-box; width: 300px;
        max-width: min(300px, calc(100vw - 28px));
        border-radius: 12px; overflow: visible;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128, 132, 140, .34));
        background: var(--dsw-alias-bg-layer-1, Canvas);
        color: var(--dsw-alias-label-primary, CanvasText);
        box-shadow: 0 12px 28px -10px rgba(0, 0, 0, .30), 0 2px 6px rgba(0, 0, 0, .10);
        font-size: 12px; text-align: left;
      }

      .ofm-balance-head {
        display: flex; align-items: center; gap: 8px;
        padding: 9px 8px 8px 13px;
        border-bottom: 1px solid var(--ofm-hair, rgba(128, 132, 140, .20));
      }
      .ofm-balance-title { flex: 1; min-width: 0; font-size: 11.5px; }
      .ofm-balance-stamp {
        flex: 0 0 auto; font-size: 10px; opacity: .5;
        font-variant-numeric: tabular-nums;
      }
      .ofm-balance-stamp[data-stale="true"] { opacity: .32; }
      .ofm-balance-refresh {
        flex: 0 0 auto; width: 20px; height: 20px; padding: 0;
        display: inline-flex; align-items: center; justify-content: center;
        border: none; border-radius: 6px; background: transparent;
        color: inherit; cursor: pointer; font-size: 13px; line-height: 1; opacity: .7;
      }
      .ofm-balance-refresh:hover { opacity: 1; background: rgba(128, 132, 140, .14); }
      .ofm-balance-refresh:focus-visible {
        outline: 2px solid var(--ofm-focus, #4C7DFF); outline-offset: 1px;
      }
      .ofm-balance-refresh[data-busy="true"] {
        opacity: 1; animation: ofm-balance-spin .9s linear infinite;
      }
      @keyframes ofm-balance-spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) {
        .ofm-balance-refresh[data-busy="true"] { animation: none; opacity: .45; }
      }

      .ofm-balance-note {
        padding: 7px 13px 8px; font-size: 10.5px; line-height: 1.5; opacity: .7;
      }

      .ofm-balance-list { padding: 5px 0 4px; }
      .ofm-balance-row {
        position: relative;
        display: flex; align-items: baseline; gap: 8px;
        padding: 5px 13px 5px 0;
      }
      /* Rows are focusable so the card is reachable without a mouse. */
      .ofm-balance-row:focus-visible {
        outline: 2px solid var(--ofm-focus, #4C7DFF); outline-offset: -2px;
      }
      .ofm-balance-row:last-child:hover,
      .ofm-balance-row:last-child:focus-within {
        border-bottom-left-radius: 12px; border-bottom-right-radius: 12px;
      }
      .ofm-balance-row:hover { background: rgba(128, 132, 140, .09); }
      .ofm-balance-spine {
        flex: 0 0 3px; width: 3px; height: 15px; border-radius: 0 2px 2px 0;
        align-self: center; background: var(--ofm-row-mark, #8A8F98); opacity: 0;
      }
      .ofm-balance-spine[data-on="true"] { opacity: 1; }
      .ofm-balance-name {
        flex: 1 1 auto; min-width: 0; overflow: hidden;
        text-overflow: ellipsis; white-space: nowrap;
        font-size: 11.5px; opacity: .92;
      }
      .ofm-balance-unit { flex: 0 0 auto; font-size: 10px; opacity: .5; }
      .ofm-balance-figure {
        flex: 0 0 auto; font-size: 15px; font-weight: 600;
        font-variant-numeric: tabular-nums; letter-spacing: -.01em;
      }
      .ofm-balance-row[data-current="true"] .ofm-balance-figure { color: var(--ofm-row-mark); }
      .ofm-balance-quiet {
        flex: 0 0 auto; font-size: 11px; opacity: .45;
        font-variant-numeric: tabular-nums;
      }

      /* Used up: a red wash, a red leading edge, and the tag standing where the
         figure would be. The name keeps normal contrast so it stays legible. */
      .ofm-balance-row[data-spent="true"] {
        background: rgba(217, 45, 51, .10);
        background: color-mix(in srgb, #D92D33 10%, transparent);
        box-shadow: inset 3px 0 0 0 #D92D33;
      }
      .ofm-balance-row[data-spent="true"]:hover {
        background: rgba(217, 45, 51, .16);
        background: color-mix(in srgb, #D92D33 16%, transparent);
      }
      .ofm-balance-spent-word { flex: 0 0 auto; font-size: 11px; font-weight: 700; opacity: .8; }

      .ofm-balance-emptywrap { padding: 14px 13px 16px; }
      .ofm-balance-emptyline { font-size: 11.5px; }
      .ofm-balance-emptyhint { margin-top: 4px; font-size: 10px; opacity: .5; line-height: 1.5; }

      .ofm-balance-foot { padding: 8px 13px 10px; font-size: 10px; opacity: .55; }

      /* ── hover card ────────────────────────────────────────────────────
         Never receives the pointer: pointer-events: none is what makes the
         flicker the usual hover-card suffers structurally impossible — the
         cursor cannot enter the card, so it cannot leave the row either. */
      .ofm-balance-card {
        position: absolute; left: 12px; right: 12px; z-index: 6;
        box-sizing: border-box;
        padding: 8px 10px 9px; border-radius: 9px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128, 132, 140, .34));
        background: var(--dsw-alias-bg-layer-1, Canvas);
        color: var(--dsw-alias-label-primary, CanvasText);
        box-shadow: 0 10px 22px -10px rgba(0, 0, 0, .32), 0 2px 5px rgba(0, 0, 0, .10);
        opacity: 0; visibility: hidden;
        transition: opacity .09s ease-out;
        pointer-events: none;
        text-align: left;
      }
      .ofm-balance-card[data-flip="false"] { top: calc(100% + 4px); }
      .ofm-balance-card[data-flip="true"] { bottom: calc(100% + 4px); }
      .ofm-balance-row:hover .ofm-balance-card,
      .ofm-balance-row:focus-within .ofm-balance-card,
      .ofm-balance-chipbox:hover .ofm-balance-card,
      .ofm-balance-chipbox:focus-within .ofm-balance-card {
        opacity: 1; visibility: visible;
      }
      .ofm-balance-card-head {
        display: flex; align-items: baseline; gap: 8px;
        padding-bottom: 5px; margin-bottom: 4px;
        border-bottom: 1px solid var(--ofm-hair, rgba(128, 132, 140, .18));
      }
      .ofm-balance-card-title {
        flex: 1 1 auto; min-width: 0; font-size: 11.5px; opacity: .85;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .ofm-balance-card-total {
        flex: 0 0 auto; font-size: 13px; font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .ofm-balance-card-sub { font-size: 10px; opacity: .45; font-weight: 400; }
      .ofm-balance-card-line {
        display: flex; align-items: baseline; gap: 8px;
        padding: 2px 0;
      }
      .ofm-balance-card-name {
        flex: 1 1 auto; min-width: 0; font-size: 10.5px; opacity: .7;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .ofm-balance-card-amount {
        flex: 0 0 auto; font-size: 11px;
        font-variant-numeric: tabular-nums;
      }
      .ofm-balance-card-amount[data-error="true"] { opacity: .55; font-size: 10px; }

      .ofm-balance-chipbox { position: relative; display: inline-flex; }
      .ofm-balance-chipbox .ofm-balance-card {
        left: 0; right: auto; width: 250px;
        bottom: calc(100% + 6px); top: auto;
      }

      /* Settings page. Same language as the popover: hairlines, no cards,
         sentence case, one accent, nothing shouting. */
      .ofm-balance-set { display: flex; flex-direction: column; gap: 20px; padding: 6px 0 14px; max-width: 560px; }
      .ofm-balance-set-group { display: flex; flex-direction: column; gap: 7px; }
      .ofm-balance-set-legend { font-size: 11px; opacity: .55; }
      .ofm-balance-set-row { display: flex; align-items: center; gap: 10px; min-height: 26px; }
      .ofm-balance-set-label { flex: 1 1 auto; font-size: 12px; }
      .ofm-balance-set-hint { flex: 1 1 auto; font-size: 10.5px; opacity: .5; line-height: 1.5; }
      .ofm-balance-set-control { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; }
      .ofm-balance-set select,
      .ofm-balance-set input[type="number"] {
        font: inherit; font-size: 12px; padding: 3px 6px; border-radius: 6px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128, 132, 140, .38));
        background: var(--dsw-alias-bg-layer-1, Canvas); color: inherit;
      }
      .ofm-balance-set input[type="number"] { width: 78px; }
      .ofm-balance-set input[type="checkbox"] { margin: 0; }
      .ofm-balance-set-button {
        font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 7px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128, 132, 140, .38));
        background: transparent; color: inherit; cursor: pointer;
      }
      .ofm-balance-set-button:hover { background: rgba(128, 132, 140, .12); }
      .ofm-balance-set-button:focus-visible { outline: 2px solid var(--ofm-focus, #4C7DFF); outline-offset: 1px; }
      .ofm-balance-set-error { font-size: 11px; color: #D92D33; }
      .ofm-balance-set-channels { display: flex; flex-direction: column; gap: 3px; }
    `;

    // Visible copy lives in dictionaries, not inline in the component.
    const NS = 'our-free-model-balance-zxp';

    // Every channel id the host knows, mirrored from `src/channels.js`.
    //
    // `toter` and `xlh` are gateways this install signed into itself, not rows
    // from the vendor pack, and they were added to the host table later — this
    // copy was never updated, so a 肖恩AI or 小力孩AI model resolved to no
    // channel and the chip simply disappeared. The two lists must stay the same
    // length; `CHANNEL_IDS` is only used for membership, but the panel renders
    // from the host table, so a missing id here reads as "this model has no
    // balance" rather than "I do not know this channel".
    /** 渠道 id → 用户看得懂的名字。和主机的 `src/channels.js` 一一对应。 */
    const CHANNEL_LABELS = Object.freeze({
      lobsterai: 'LobsterAI', qoder: 'Qoder', qodercn: 'Qoder 中国版',
      trae: 'TRAE', cline: 'Cline', loomy: 'Loomy', raccoon: 'Raccoon',
      minimax: 'MiniMax Code', zcode: 'ZCode', gemini: 'Gemini',
      toter: '肖恩AI', xlh: '小力孩AI',
    });

    const CHANNEL_IDS = new Set([
      'lobsterai', 'qoder', 'qodercn', 'trae', 'cline',
      'loomy', 'raccoon', 'minimax', 'zcode', 'gemini',
      'toter', 'xlh',
    ]);

    /**
     * Mirrors `DEFAULT_SETTINGS` in `src/settings.js`. Only used until the first
     * snapshot arrives, so the chip can paint something before the host answers;
     * the host remains the single source of truth for these values.
     */
    const DEFAULT_CLIENT_SETTINGS = Object.freeze({
      autoRefreshSec: 60,
      showTimestamp: true,
      showUnits: true,
      showSpine: true,
      showFooter: true,
      showSignedOut: false,
      redWhenSpent: true,
      chipStyle: 'number',
      hiddenChannels: [],
    });

    /**
     * The settings both surfaces share inside one page. The host owns the
     * values; this exists so a change made on the settings page is visible to
     * the chip immediately instead of on the next heartbeat.
     */
    const sharedSettings = { value: null, listeners: new Set() };

    function setSharedSettings(next) {
      sharedSettings.value = next;
      for (const listener of sharedSettings.listeners) listener();
    }

    function useSharedSettings() {
      const [value, setValue] = React.useState(sharedSettings.value);
      React.useEffect(() => {
        const listener = () => setValue(sharedSettings.value);
        sharedSettings.listeners.add(listener);
        listener();
        return () => { sharedSettings.listeners.delete(listener); };
      }, []);
      return value;
    }

    const DICT = {
      zh: {
        'panel.title': '渠道余额',
        'panel.refresh': '重新查询余额',
        'panel.stamp': '上次更新：{time}',
        'panel.loading': '查询中…',
        'panel.none': '暂无数据',
        'host.unreachable': '连不上插件宿主，可能正在重启。这里会自己恢复。',
        'state.spent': '用尽',
        'state.empty': '未登录',
        'state.unknown': '未返回',
        'state.failed': '查询失败',
        'row.ok': '{name} 剩余{unit} {amount}',
        'row.spent': '{name} 已用尽',
        'row.empty': '{name} 未登录',
        'row.failed': '{name} 查询失败：{reason}',
        'row.unknown': '{name} 未返回余额{reason}',
        'foot.funded': '{count} 个可用',
        'foot.spent': '{count} 个用尽',
        'foot.failed': '{count} 个未取到',
        'foot.join': '，',
        'empty.none': '没有已登录的渠道',
        'empty.hint': '登录 Our Free Model 的渠道后出现在这里',
        'empty.allHidden': '这些渠道都被你隐藏了',
        'empty.allHiddenHint': '在设置 → 渠道余额里取消隐藏',
        'note.stale': '下面的数字来自上一次成功查询，可能已经不准（{reason}）',
        'note.stalePlain': '下面的数字来自上一次成功查询，可能已经不准。',
        'note.error': '读不到 Our Free Model：{reason}。确认它已安装并启用。',
        'chip.noChannel': '当前模型不属于任何渠道',
        'settings.pageLabel': '渠道余额',
        'settings.loading': '读取设置…',
        'settings.refreshLegend': '刷新',
        'settings.autoRefresh': '自动刷新',
        'settings.off': '关闭（只在我点刷新时更新）',
        'settings.custom': '自定义',
        'settings.seconds': '秒',
        'settings.refreshNow': '立即刷新',
        'settings.updatedAt': '上次更新：{time}',
        'settings.never': '还没取到过数据',
        'settings.poller.idle': '正常',
        'settings.poller.polling': '查询中',
        'settings.poller.backoff': '失败，{delay} 秒后重试（{reason}）',
        'settings.poller.stopped': '已暂停：没有界面在显示',
        'settings.poller.off': '自动刷新已关闭',
        'settings.displayLegend': '显示项',
        'settings.showTimestamp': '面板头部的时间戳',
        'settings.showUnits': '数字后的单位',
        'settings.showSpine': '当前渠道的彩色脊线',
        'card.nowUsing': '正在使用',
        'card.provider': '提供商',
        'panel.modelOnly': '正在使用',
        'panel.noBalanceHint': '这个渠道没有余额可显示（用的是登录凭据）',
        'card.chain': '链路',
        'settings.showFooter': '面板底部的汇总',
        'settings.redWhenSpent': '用尽时标红',
        'settings.chipDot': '图标只显示一个小色点（低调）',
        'settings.channelsLegend': '渠道',
        'settings.showSignedOut': '也显示未登录的渠道',
        'settings.hiddenHint': '隐藏只影响面板列表；你正在用的渠道仍会显示在图标上。',
        'settings.noChannels': '还没有已登录的渠道',
        'settings.reset': '恢复默认',
        'settings.saveFailed': '保存失败，这次改动没有生效',
      },
      en: {
        'panel.title': 'Channel balances',
        'panel.refresh': 'Query balances again',
        'panel.stamp': 'Updated {time}',
        'panel.loading': 'Querying…',
        'panel.none': 'No data',
        'host.unreachable': 'Cannot reach the plugin host — it may be restarting. This recovers on its own.',
        'state.spent': 'Used up',
        'state.empty': 'Not signed in',
        'state.unknown': 'No reply',
        'state.failed': 'Query failed',
        'row.ok': '{name} has {amount} {unit} left',
        'row.spent': '{name} is used up',
        'row.empty': '{name} is not signed in',
        'row.failed': '{name}: query failed — {reason}',
        'row.unknown': '{name}: no balance returned{reason}',
        'foot.funded': '{count} available',
        'foot.spent': '{count} used up',
        'foot.failed': '{count} not read',
        'foot.join': ', ',
        'empty.none': 'No channel is signed in',
        'empty.hint': 'Sign in to a channel in Our Free Model and it appears here',
        'empty.allHidden': 'You have hidden every channel',
        'empty.allHiddenHint': 'Unhide them in Settings → Channel balances',
        'note.stale': 'These numbers come from the last successful query and may be out of date ({reason})',
        'note.stalePlain': 'These numbers come from the last successful query and may be out of date.',
        'note.error': 'Cannot reach Our Free Model: {reason}. Check that it is installed and enabled.',
        'chip.noChannel': 'This model belongs to no channel',
        'settings.pageLabel': 'Channel balances',
        'settings.loading': 'Reading settings…',
        'settings.refreshLegend': 'Refresh',
        'settings.autoRefresh': 'Refresh automatically',
        'settings.off': 'Off (only when I press refresh)',
        'settings.custom': 'Custom',
        'settings.seconds': 'sec',
        'settings.refreshNow': 'Refresh now',
        'settings.updatedAt': 'Updated {time}',
        'settings.never': 'Nothing read yet',
        'settings.poller.idle': 'Healthy',
        'settings.poller.polling': 'Reading',
        'settings.poller.backoff': 'Failed, retrying in {delay}s ({reason})',
        'settings.poller.stopped': 'Paused: nothing is showing it',
        'settings.poller.off': 'Automatic refresh is off',
        'settings.displayLegend': 'What to show',
        'settings.showTimestamp': 'Timestamp in the panel header',
        'settings.showUnits': 'Unit after each figure',
        'settings.showSpine': 'Colour bar on the current channel',
        'card.nowUsing': 'In use',
        'card.provider': 'Provider',
        'panel.modelOnly': 'In use',
        'panel.noBalanceHint': 'This channel reports no balance (it authenticates with a login)',
        'card.chain': 'Chain',
        'settings.showFooter': 'Summary line under the list',
        'settings.redWhenSpent': 'Mark used-up channels in red',
        'settings.chipDot': 'Chip shows only a small dot (quieter)',
        'settings.channelsLegend': 'Channels',
        'settings.showSignedOut': 'Also list channels with no account',
        'settings.hiddenHint': 'Hiding affects the panel list only; the channel you are using still shows on the chip.',
        'settings.noChannels': 'No channel is signed in yet',
        'settings.reset': 'Restore defaults',
        'settings.saveFailed': 'Save failed; that change did not take effect',
      },
    };

    /** Substitute {name} placeholders; the dictionaries are flat. */
    function makeTranslator(dict) {
      return (key, values) => {
        const template = dict[key] ?? key;
        if (values === undefined) return template;
        return template.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));
      };
    }

    function injectStyles() {
      if (typeof document === 'undefined') return () => {};
      const previous = document.querySelector(`style[data-ofm-balance]`);
      if (previous) previous.remove();
      const tag = document.createElement('style');
      tag.setAttribute('data-ofm-balance', STYLE_ID);
      tag.textContent = CSS;
      document.head.appendChild(tag);
      return () => tag.remove();
    }

    /** Used up is the one status allowed to shout. */
    function isSpent(row) {
      return row.state === 'ok' && row.value === 0;
    }

    /** Signed in and carrying fuel. */
    function hasFuel(row) {
      return row.state === 'ok' && row.value !== 0;
    }

    /** One sentence naming the row and what its number means; also the tooltip. */
    function rowSentence(row, t) {
      const base = { name: row.name, unit: row.unitShort, amount: row.amount };
      if (row.state === 'ok') return row.value === 0 ? t('row.spent', base) : t('row.ok', base);
      if (row.state === 'empty') return t('row.empty', base);
      if (row.state === 'unknown') {
        return t('row.unknown', { ...base, reason: row.reason ? `（${row.reason}）` : '' });
      }
      return t('row.failed', { ...base, reason: row.reason || t('state.failed') });
    }

    /** The one-line summary over the rows actually shown. */
    function summaryText(visible, t) {
      const funded = visible.filter(hasFuel).length;
      const spent = visible.filter(isSpent).length;
      const failed = visible.length - funded - spent;
      const parts = [];
      if (funded > 0) parts.push(t('foot.funded', { count: funded }));
      if (spent > 0) parts.push(t('foot.spent', { count: spent }));
      if (failed > 0) parts.push(t('foot.failed', { count: failed }));
      return parts.join(t('foot.join'));
    }

    /** The wall clock of the last successful poll. */
    function clockText(at) {
      if (typeof at !== 'number' || at <= 0) return '';
      const date = new Date(at);
      const pad = value => String(value).padStart(2, '0');
      return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    /** One request, one JSON answer; failures are reported as null, never thrown. */
    async function request(path, init) {
      try {
        const response = await fetch(`${ENDPOINT}${path}`, init);
        if (!response.ok) return null;
        return await response.json();
      } catch {
        return null;
      }
    }

    /**
     * Which channel is the session actually using, when it is using a chain.
     *
     * On its own, a chain id (`combo:deepseek-4-1-flash`) names no channel — the
     * provider behind it is the lane, not a vendor, so the chip finds no row and
     * disappears. But a chain always runs *through* one of its members, and each
     * member belongs to a channel. So the chain is what has to be resolved, not
     * the provider.
     *
     * Two sources, in this order:
     *  · the member that actually served the last turn (most truthful — a chain
     *    falls back, so the head is not necessarily what answered);
     *  · otherwise the chain's first member, which is what the next turn will
     *    try first.
     *
     * The answer is cached per chain id for a short while: this runs on every
     * render, and the composer re-renders on every keystroke.
     */
    const CHAIN_LOOKUP_TTL_MS = 30_000;
    const chainCache = new Map();

    async function resolveChainChannel(chainId, channelIds) {
      const cached = chainCache.get(chainId);
      if (cached !== undefined && Date.now() - cached.at < CHAIN_LOOKUP_TTL_MS) return cached.value;

      const answer = await requestOn('our-free-model', '/live');
      let value = null;
      if (answer !== null && answer !== undefined) {
        // `/live` already answers "the member that served the last turn", so
        // prefer it — and only fall back to the chain's head when it names a
        // different chain than the one selected.
        const liveChain = answer.chain?.id ?? '';
        if (liveChain === chainId || liveChain === '') {
          const upstream = String(answer.upstream ?? '');
          if (channelIds.has(upstream)) value = upstream;
          else if (channelIds.has(String(answer.channel ?? ''))) value = String(answer.channel);
        }
      }

      if (value === null) {
        const combos = await requestOn('our-free-model', '/combos');
        const chain = (combos?.combos ?? []).find(row => `combo:${String(row.name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}` === chainId);
        const models = new Map((combos?.models ?? []).map(row => [row.id, row]));
        for (const memberId of (chain?.models ?? [])) {
          const member = models.get(memberId);
          if (member === undefined) continue;
          // Aggregate members name their vendor in the first id segment
          // (`dsh-channels/trae/…`); lane members name it in `channel`.
          const upstream = member.channel === 'aggregate' ? String(member.modelId ?? '').split('/')[0] : String(member.channel ?? '');
          if (channelIds.has(upstream)) { value = upstream; break; }
        }
      }

      chainCache.set(chainId, { at: Date.now(), value });
      return value;
    }

    /** A request against another plugin's route root. */
    async function requestOn(root, path) {
      try {
        const response = await fetch(`/api/${root}${path}`);
        if (!response.ok) return null;
        return await response.json();
      } catch {
        return null;
      }
    }

    /** Our Free Model 的实时状态：哪条链、实际服务的是谁、还剩多少。 */
    const readLive = () => requestOn('our-free-model', '/live');

    const readSnapshot = signal => request('/snapshot', { signal });
    const watchNow = () => request('/watch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    /**
     * 手动刷新：先让 Our Free Model 重新读一次车道余额，再读本插件的快照。
     *
     * 只打自己那 `/refresh` 是不够的——它刷的是渠道包的数据，两条车道的余额
     * 由 OFM 那边读、再由它写成文件。不催 OFM 一次，用户点完刷新看到的还是
     * 上一次的数字，跟没点一样。
     */
    const refreshNow = async () => {
      // 顺序和「等」都要紧。
      //
      // 车道余额是 OFM 读了写成文件的：不先催它、不等它写完，本插件读到的
      // 还是上一次的文件——用户点了刷新、数字纹丝不动，就是这个。
      //
      // OFM 的 `/refresh` 内部是 `await refreshQuotaLanes()` 的，所以这个
      // `await` 返回时文件已经落盘；随后本插件 `/refresh` 读快照才能拿到新值。
      try {
        await fetch('/api/our-free-model/refresh', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        });
      } catch { /* OFM 不在或拒绝：下面仍然读一次本地快照 */ }
      return request('/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    };

    /**
     * Read the session's current model selection from the projection the
     * composer's own model seat reads.
     *
     * The selection is NOT `agent.options` (captured at agent creation) and not
     * `agentDefaultModel` (the default for new sessions). `selectModel` appends
     * a `model/selection` event, projected to the `modelSelection` key, whose
     * `next` awaits the next request and whose `lastUsed` is the previous one.
     */
    function readSelection(projection) {
      if (projection === undefined || projection === null) return null;
      const selection = projection.next ?? projection.lastUsed;
      if (selection === undefined || selection === null) return null;
      return typeof selection.provider === 'string' && selection.provider !== '' ? selection : null;
    }

    /**
     * The hover card: the exact total on top, then one line per account.
     *
     * It exists because the row shows a sum, and a sum hides the thing a
     * multi-account pool makes you want to know — which account holds what.
     * Marked `aria-hidden`: the row already carries the same information in its
     * `aria-label`, so assistive tech is not told it twice.
     */
    /**
     * 一个模型 id 属于哪个渠道，直接看 id 本身。
     *
     * 三种来源，都能从 id 认出来：
     *  · 车道模型 —— `xlh/…`、`toter/…`，首段就是渠道；
     *  · 聚合渠道 —— `dsh-channels/<upstream>/<model>`，中间那段是上游账号；
     *  · 其它 —— EAC（`opencode/…`）、免费模型（`xxx-free`）都不是渠道，
     *    返回 null，调用方据此不显示余额。
     *
     * 这条路比问 `/live` 可靠：`/live` 回答的是「上一轮谁服务了你」，
     * 换模型之后它还留着上一次的答案。
     */
    function channelOfModel(modelId, channelIds) {
      const id = String(modelId ?? '')
      if (id === '') return null
      const parts = id.split('/')
      // 聚合：dsh-channels/<upstream>/...
      if (parts.length >= 3 && parts[0] === 'dsh-channels') {
        return channelIds.has(parts[1]) ? parts[1] : null
      }
      // 车道：xlh/...  toter/...
      if (parts.length >= 2 && channelIds.has(parts[0])) return parts[0]
      return null
    }

    /** 模型名太长，芯片里只放前一小段；完整名字在 title 和悬浮卡片里。 */
    function shortModelName(name) {
      const text = String(name ?? '').trim()
      if (text === '') return '—'
      // 去掉渠道前缀「本机渠道 」这种，留下模型自己的名字。
      const trimmed = text.replace(/^(本机渠道|小力孩AI|肖恩AI|EAC)\s+/u, '')
      return trimmed.length <= 12 ? trimmed : `${trimmed.slice(0, 11)}…`
    }

    function accountCard(row, t, flip, currentLabel, channelLabel) {
      const lines = (row.accounts ?? []).map((account, index) => h('div', {
        key: `${row.id}-acct-${index}`,
        className: 'ofm-balance-card-line',
      },
      h('span', { className: 'ofm-balance-card-name' }, account.name),
      h('span', {
        className: 'ofm-balance-card-amount',
        'data-error': account.note === '' ? 'false' : 'true',
      }, account.note === '' ? `${account.exact} ${row.unitShort}` : account.note)))

      const total = row.state === 'ok'
        ? h('span', { className: 'ofm-balance-card-total' }, `${row.exact} ${row.unitShort}`)
        : h('span', { className: 'ofm-balance-card-total ofm-balance-card-sub' }, rowSentence(row, t))

      return h('div', {
        className: 'ofm-balance-card',
        'data-flip': flip ? 'true' : 'false',
        'aria-hidden': 'true',
      },
      h('div', { className: 'ofm-balance-card-head' },
        h('span', { className: 'ofm-balance-card-title' }, row.name),
        total),
      // 先讲清楚「现在用的是谁」——数字是哪个模型的余额，不说就只是一个
      // 孤零零的数。
      //
      // 来源是**当前选中的模型**，不是 `/live`。后者没有会话标识，换到新对话
      // 或该对话还没跑过一轮时，它给的是别的对话的旧答案——用户看到的
      // 「显示上一轮对话的、甚至不存在的模型」就是它。
      currentLabel === '' ? null : h('div', { className: 'ofm-balance-card-line' },
        h('span', { className: 'ofm-balance-card-name' }, t('card.nowUsing')),
        h('span', { className: 'ofm-balance-card-amount' }, currentLabel)),
      channelLabel === '' ? null : h('div', { className: 'ofm-balance-card-line' },
        h('span', { className: 'ofm-balance-card-name' }, t('card.provider')),
        h('span', { className: 'ofm-balance-card-amount' }, channelLabel)),
      lines.length === 0 ? null : lines)
    }

    function Chip(props) {
      const [open, setOpen] = React.useState(false);
      const [snapshot, setSnapshot] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      // Distinguishes "the host has not answered yet" from "the host is not
      // there". Without it an unreachable host reads as a query that never
      // finishes, which is the one thing a user cannot act on.
      const [hostDown, setHostDown] = React.useState(false);
      const t = props.t;
      const wrapRef = React.useRef(null);

      const useProjection = props.useProjection;
      const projection = typeof useProjection === 'function' ? useProjection('modelSelection') : undefined;
      const selection = readSelection(projection);
      const provider = selection === null ? null : selection.provider;
      const modelId = selection === null ? '' : String(selection.model ?? '');

      // 选中的是链路时，`provider` 是车道名，匹配不到任何渠道——这时要把链路
      // 展开成它实际走的那个成员。不做这一步，用链路的人永远看不到余额。
      const chainId = modelId.startsWith('combo:') ? modelId : '';
      // 任何来自 Our Free Model 的模型都值得问一次 `/live`：它会回答
      // 「这一轮实际是哪个成员答的、属于哪个上游」，比从 id 猜准。
      // EAC 的 id（`opencode/glm-...`）和聚合的 `dsh-channels/trae/...`
      // 都不是渠道名，靠拼字符串永远匹配不上。
      // 当前这个模型自己属于哪个渠道，直接从 id 判断。
      //
      // 不能拿 `/live` 的答案套上去：它说的是**上一轮实际服务的是谁**，
      // 用 EAC 模型时那个字段可能还留着前一次请求命中的 qodercn/trae，
      // 于是面板会列出跟此刻完全无关的渠道余额。
      const ownChannel = channelOfModel(modelId, props.channelIds);
      // 「正在使用什么」直接由**当前选中的模型**推出来，不依赖 `/live`。
      //
      // `/live` 回答的是「全局最近一轮谁服务了你」，它没有会话标识——换到新
      // 对话、或者对话里还没跑过一轮时，它给的是别的对话的旧答案。用户看到的
      // 「显示上一轮对话的、甚至不存在的模型」就是它。
      //
      // 选中的模型是确定的，链路的成员也查得到，这两个已经够回答「正在用谁」。
      // 成员表是异步来的，拿到之后必须让这里重算一次。没有这一步，
      // 链路面板会一直是空的——新窗口碰巧在数据到位后才渲染所以正常。
      const [namesTick, setNamesTick] = React.useState(0);
      React.useEffect(() => {
        const subscribe = typeof props.useNamesVersion === 'function' ? props.useNamesVersion : null;
        if (subscribe === null) return undefined;
        return subscribe(() => setNamesTick(value => value + 1));
      }, [props.useNamesVersion]);

      // 链路当前会用哪个成员：取链里**第一个属于已登录渠道的**，没有就取第一个。
      //
      // 不能靠 `/live` 回答这个：它记的是全局最近一轮，没有会话标识，换对话后
      // 给的是别的对话的答案——用户看到的「模型名变成链路名」「显示不存在的
      // 提供商」都是它。链路成员是确定数据，自己就能算。
      const chainMembers = React.useMemo(() => {
        if (chainId === '') return []
        const getter = typeof props.getChainMembers === 'function' ? props.getChainMembers : () => []
        return getter(chainId).map(id => {
          const nameOf = typeof props.getModelName === 'function' ? props.getModelName : () => ''
          return {
            id,
            name: nameOf(id) || id,
            channel: channelOfModel(id, props.channelIds),
          }
        })
      }, [chainId, props.getChainMembers, props.getModelName, props.channelIds, namesTick]);

      // 链路这一轮实际是谁答的，按对话问 OFM。
      //
      // 链路会降级：小力孩额度用完就把请求交给 Loomy。所以「链路第一个成员」
      // 回答不了「现在谁在答」——用户看到的「明明在用 Loomy，却显示小力孩」
      // 就是这个。
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : '';
      const [served, setServed] = React.useState(null);
      const [chainEpoch, setChainEpoch] = React.useState(0);
      // 单独的计时器推进「谁在答」的查询。
      //
      // 不能挂在心跳里：心跳的依赖含 `channelId`，而 `channelId` 依赖
      // `activeMember`，`activeMember` 又依赖这次查询的结果 —— 那样会形成
      // 「心跳 → 查 → 结果变 → channelId 变 → 心跳重开 → 立刻再查」的循环，
      // 页面会被打满请求。这里刻意不依赖任何会变的东西。
      React.useEffect(() => {
        if (chainId === '') return undefined;
        const timer = setInterval(() => {
          if (document.visibilityState === 'hidden') return;
          setChainEpoch(value => value + 1);
        }, 15_000);
        return () => clearInterval(timer);
      }, [chainId]);

      React.useEffect(() => {
        if (chainId === '') { setServed(null); return undefined; }
        let alive = true;
        void (async () => {
          try {
            const query = sessionId === '' ? '' : `?session=${encodeURIComponent(sessionId)}`;
            const response = await fetch(`/api/our-free-model/served${query}`);
            if (!response.ok) return;
            const data = await response.json();
            if (alive) setServed(data?.servedBy ? data : null);
          } catch { /* 拿不到就退回按成员顺序猜 */ }
        })();
        return () => { alive = false; };
        // `chainEpoch` 由心跳驱动：**每聊完一轮，实际命中的成员就可能变**
        // （降级、限流都会换人）。只依赖 chainId / sessionId 的话，那两个值
        // 聊一百轮都不变，effect 只跑一次——用户看到的「换到 Raccoon 了却还
        // 显示小力孩」就是这个。
        //
        // 依赖里不能放 `autoRefreshSec`：它在后面才声明，放进来会踩暂时性
        // 死区（`Cannot access before initialization`），整块被错误边界吃掉。
      }, [chainId, sessionId, chainEpoch]);

      // 当前生效的那个成员：**以实际命中的为准**，拿不到才按成员顺序猜。
      // 渠道要从**模型 id** 判断，不能用 `/served` 返回的 `channel` 字段。
      //
      // 那个字段是目录类型（`aggregate` / `sealed` / `combo`…），不是渠道名。
      // 直接拿来当渠道 id 的话，`channelId` 会变成 `'aggregate'`，在渠道表里
      // 查不到 → 余额显示 0，而「正在使用」也不会落到正确的成员上。
      const servedMember = served !== null && chainMembers.some(row => row.id === served.servedBy)
        ? {
          id: served.servedBy,
          name: served.servedName || served.servedBy,
          channel: channelOfModel(served.servedBy, props.channelIds),
        }
        : null;
      const activeMember = servedMember
        ?? (chainMembers.length === 0
          ? null
          : (chainMembers.find(row => row.channel !== null) ?? chainMembers[0]));

      const currentLabel = React.useMemo(() => {
        if (modelId === '') return ''
        if (chainId !== '') return activeMember === null ? (chainId) : activeMember.name
        const lookup = typeof props.getModelName === 'function' ? props.getModelName : () => ''
        return lookup(modelId) || modelId
      }, [modelId, chainId, activeMember]);

      // 只有一个渠道**真的有余额**时才在输入框旁边占位置。
      //
      // 用本机原有的 DeepSeek 时不该有这块：那里没有渠道可言，一个永远
      // 「未知」的徽标只会挤占输入框。用的是有账号的渠道（或一条走到该渠道
      // 的链路）时才出现——那是唯一有数字可看的时刻。
      // 优先级：模型自己的渠道 > 车道的 provider 名 > **仅链路**的解析结果。
      //
      // 最后一项只在选中的确实是链路时才用。它是 `/live` 的答案，而 `/live`
      // 讲的是「上一轮谁服务了你」——对非链路模型，那是个可能过期的旧值，
      // 拿它当渠道会让 EAC 模型也列出别的渠道余额。
      // 优先级：模型自己的渠道 > 车道的 provider 名 > 链路当前成员的渠道。
      //
      // 最后一项不再是 `/live` 的 `chainChannel`——那是跨对话的旧答案，正是
      // 「这条链里明明没有这个渠道的模型，却显示它的余额」的来源。链路成员
      // 是查得到的数据，直接看那个成员属于哪个渠道。
      const byProvider = provider !== null && props.channelIds.has(provider) ? provider : null;
      const channelId = ownChannel ?? byProvider ?? (activeMember === null ? null : activeMember.channel);

      const shared = useSharedSettings();
      const settings = shared ?? ((snapshot !== null && snapshot.settings !== undefined && snapshot.settings !== null)
        ? snapshot.settings
        : props.defaultSettings);
      const autoRefreshSec = typeof settings.autoRefreshSec === 'number' ? settings.autoRefreshSec : 60;

      // Report presence and take whatever the host already has. The heartbeat
      // exists for exactly one reason: the host stops polling when nobody is
      // watching. It never fetches balances itself.
      const beat = React.useCallback(async () => {
        // 每次心跳都让 Our Free Model 重新读一次车道余额。
        //
        // 那两个数字（肖恩AI / 小力孩AI）不是本插件读的：OFM 读了写成文件，
        // 本插件再读文件。不催它，文件就停在 OFM 上一次自己刷新的时刻——
        // 用户这边聊着额度在掉，徽标还显示满的。心跳周期就是用户设的刷新
        // 间隔，跟着它走正好。
        //
        // 不等它返回：这个是顺带的，读快照不该被它拖慢。
        void fetch('/api/our-free-model/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {});

        const next = await watchNow();
        if (next === null) { setHostDown(true); return; }
        setHostDown(false);
        setSnapshot(next);
        // The host echoes the saved settings; adopting them keeps this page in
        // step with a change made in another tab.
        if (next.settings !== undefined && next.settings !== null) setSharedSettings(next.settings);
      }, []);

      React.useEffect(() => {
        // 不在 null 时直接退出：`channelId` 依赖异步查询的结果，首次渲染多半
        // 还是 null，早退会让这个 effect 永远不启动（依赖数组里没有它，不会
        // 重跑）。改成每轮读 ref，null 时这一轮什么都不做，但不影响下一轮。
        let alive = true;
        let timer = null;
        const stop = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
        // Re-arming is unconditional: success, failure, and a hidden page all
        // leave exactly one timer waiting. A chain that only re-arms on the
        // happy path dies the first time the user switches tabs — the poller
        // then idles out and the chip freezes until a reload.
        const arm = () => {
          stop();
          if (!alive) return;
          // 听用户的：设置里写 15 秒就 15 秒。原来这里封了 60 秒上限
          // （`Math.min(60, …)`），于是用户把间隔调短也没用——心跳照样一分钟
          // 一次，额度掉了看不到。下限保住 5 秒，别让上游被打爆。
          const seconds = autoRefreshSec > 0 ? Math.max(5, autoRefreshSec) : 60;
          timer = setTimeout(() => {
            if (!alive) return;
            if (document.visibilityState === 'hidden') { arm(); return; }
            void beat().finally(() => { if (alive) arm(); });
          }, Math.max(5, seconds) * 1000);
        };
        const onVisible = () => {
          if (!alive || document.visibilityState !== 'visible') return;
          stop();
          void beat().finally(() => { if (alive) arm(); });
        };
        document.addEventListener('visibilitychange', onVisible);
        void beat().finally(() => { if (alive) arm(); });
        return () => {
          alive = false;
          stop();
          document.removeEventListener('visibilitychange', onVisible);
        };
        // 依赖里不放 `channelId`：它由「这次查询的结果」推出来，放进来会
        // 让心跳跟着结果重开，重开又立刻发一次请求——自我触发的循环。
        // 心跳该只由用户的刷新间隔决定。
      }, [autoRefreshSec, beat]);

      // While the host is mid-round, re-read the snapshot every two seconds.
      // These are local reads of a cache — they cost the upstream nothing.
      React.useEffect(() => {
        if (snapshot === null || snapshot.poller === undefined || snapshot.poller.state !== 'polling') return undefined;
        const controller = new AbortController();
        const timer = setTimeout(() => {
          void readSnapshot(controller.signal).then(next => { if (next !== null) setSnapshot(next); });
        }, 2000);
        return () => { controller.abort(); clearTimeout(timer); };
      }, [snapshot]);

      React.useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined;
        const onPointerDown = event => {
          const root = wrapRef.current;
          if (root !== null && root.contains && !root.contains(event.target)) setOpen(false);
        };
        const onKeyDown = event => { if (event.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('mousedown', onPointerDown);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open]);

      const unmatched = channelId === null;

      const rows = snapshot === null ? [] : (snapshot.channels ?? []);

      // 当前模型不属于任何渠道（用本机自己的模型时），或者那个渠道没登录 ——
      // 就没有余额可讲，整块不占位置。
      //
      // 这和「匹配不到就消失」不是一回事：那时是**只要有模型就渲染**，匹配
      // 失败还硬显示一个「未知」；现在反过来，只有真正有余额可看才出现。
      // 输入框旁边那一小块地方很贵，不该常驻一个空壳。
      // 这个渠道叫什么（给卡片上的「提供商」一行）。渠道表和链路的 upstream
      // 是两套名字，这里统一成用户看得懂的那个。
      const channelLabel = channelId === null ? ''
        : (CHANNEL_LABELS[channelId] ?? channelId);

      const currentRow = channelId === null ? undefined : rows.find(row => row.id === channelId);
      const hasBalanceToShow = currentRow !== undefined && currentRow.loggedIn === true;
      // 显示条件收紧到「这条渠道真的有余额」。
      //
      // 之前还允许「有模型名就显示」，结果用 EAC 模型时也会冒出来——
      // `liveInfo` 是 `/live` 的答案，它讲的是**上一轮实际服务的是谁**，
      // 换模型之后还留着上一次命中 qodercn/trae 的旧值，于是面板列出了
      // 跟此刻完全无关的渠道余额。用户要的是：EAC 和免费模型就**不显示**。
      if (!hasBalanceToShow && snapshot !== null) return null;
      const byId = unmatched ? undefined : rows.find(row => row.id === channelId);
      const spending = byId !== undefined && isSpent(byId);
      const errorNote = (snapshot !== null && snapshot.poller !== undefined && typeof snapshot.poller.error === 'string')
        ? snapshot.poller.error
        : '';

      // The panel is an inventory: a channel with no account is not part of it
      // unless the user asked to see those too. A channel that IS signed in but
      // unreadable still appears — hiding it would make it look vanished.
      const hidden = Array.isArray(settings.hiddenChannels) ? settings.hiddenChannels : [];
      const visible = rows.filter(row => !hidden.includes(row.id) && (row.loggedIn === true || settings.showSignedOut === true));

      const chipFigure = byId === undefined
        ? '—'
        : spending
          ? t('state.spent')
          : hasFuel(byId)
            ? `${byId.amount}${byId.partial ? '+?' : ''}`
            : (byId.state === 'empty' ? t('state.empty') : byId.state === 'unknown' ? t('state.unknown') : t('state.failed'));
      // Token 单位不显示：输入框旁边那一小块地方很窄，`10M Token` 比 `10M`
      // 宽出将近一半，而「多少 token」在用法上是自明的。「积分」「配额」这类
      // 仍然显示——那是不同量纲，不写就看不出区别。
      const chipUnit = (byId !== undefined && hasFuel(byId) && settings.showUnits !== false
        && byId.unit !== 'tokens') ? byId.unitShort : '';
      const chipMark = byId === undefined
        ? '#8A8F98'
        : (spending && settings.redWhenSpent !== false ? '#D92D33' : byId.accent);
      // `polledAt` is when the numbers were read; `at` is when this JSON was
      // built. Only the former is honest as "last updated".
      const stamp = snapshot === null ? '' : clockText(snapshot.polledAt ?? snapshot.at);

      let body;
      if (snapshot === null) {
        body = h('div', { className: 'ofm-balance-emptywrap' },
          h('div', { className: 'ofm-balance-emptyline' }, hostDown ? t('host.unreachable') : t('panel.loading')));
      } else if (visible.length === 0) {
        const signedInCount = rows.filter(row => row.loggedIn === true).length;
        const allHidden = signedInCount > 0;
        body = h('div', { className: 'ofm-balance-emptywrap' },
          h('div', { className: 'ofm-balance-emptyline' },
            allHidden ? t('empty.allHidden') : (rows.length === 0 ? t('panel.none') : t('empty.none'))),
          h('div', { className: 'ofm-balance-emptyhint' },
            allHidden ? t('empty.allHiddenHint') : t('empty.hint')));
      } else {
        body = h('div', { className: 'ofm-balance-list' }, visible.map((row, index) => {
          const spent = isSpent(row);
          const current = row.id === channelId && !spent;
          const showFigure = hasFuel(row);
          const word = row.state === 'unknown' ? t('state.unknown') : t('state.failed');
          const unit = (showFigure && settings.showUnits !== false)
            ? h('span', { className: 'ofm-balance-unit' }, row.unitShort)
            : null;
          let tail;
          if (spent) {
            tail = settings.redWhenSpent === false
              ? h('span', { className: 'ofm-balance-spent-word' }, t('state.spent'))
              : h('span', { className: 'ofm-balance-tag' }, t('state.spent'));
          } else if (showFigure) {
            tail = h('span', { className: 'ofm-balance-figure' }, `${row.amount}${row.partial ? '+?' : ''}`);
          } else {
            tail = h('span', { className: 'ofm-balance-quiet' }, word);
          }
          // Lower rows open the card upwards so it cannot fall off the panel's
          // bottom edge. Decided by index rather than by measuring the DOM, so
          // there is no layout read and no chance of it oscillating.
          const flip = index >= Math.ceil(visible.length * 0.6);
          return h('div', {
            key: row.id,
            className: 'ofm-balance-row',
            tabIndex: 0,
            'data-current': current ? 'true' : 'false',
            'data-spent': spent && settings.redWhenSpent !== false ? 'true' : 'false',
            style: { '--ofm-row-mark': row.accent },
            'aria-label': rowSentence(row, t),
          },
          h('span', {
            className: 'ofm-balance-spine',
            'data-on': current && settings.showSpine !== false ? 'true' : 'false',
          }),
          h('span', { className: 'ofm-balance-name' }, row.name),
          unit,
          tail,
          accountCard(row, t, flip, '', ''));
        }));
      }

      // The reason line appears whenever the host reported one — including when
      // there is nothing to list. Suppressing it in the empty case was exactly
      // backwards: that is the first run after OFM is missing or disabled.
      const note = errorNote !== ''
        ? h('div', { className: 'ofm-balance-note' }, t('note.error', { reason: errorNote }))
        : (snapshot !== null && snapshot.stale === true
          ? h('div', { className: 'ofm-balance-note' }, t('note.stalePlain'))
          : null);

      const panel = h('div', {
        className: 'ofm-balance-panel',
        role: 'dialog',
        'aria-label': t('panel.title'),
      },
      h('div', { className: 'ofm-balance-head' },
        h('span', { className: 'ofm-balance-title' }, t('panel.title')),
        (stamp === '' || settings.showTimestamp === false) ? null : h('span', {
          className: 'ofm-balance-stamp',
          'data-stale': snapshot !== null && snapshot.stale === true ? 'true' : 'false',
          title: t('panel.stamp', { time: stamp }),
        }, stamp),
        h('button', {
          type: 'button',
          className: 'ofm-balance-refresh',
          title: t('panel.refresh'),
          'aria-label': t('panel.refresh'),
          'data-busy': busy ? 'true' : 'false',
          onClick: async () => {
            if (busy) return;
            setBusy(true);
            try {
              const next = await refreshNow();
              if (next !== null) setSnapshot(next);
            } finally {
              setBusy(false);
            }
          },
        }, '↻')),
      note,
      body,
      (visible.length === 0 || settings.showFooter === false)
        ? null
        : h('div', { className: 'ofm-balance-foot' }, summaryText(visible, t)));

      return h('span', { className: 'ofm-balance-wrap', ref: wrapRef },
        h('span', { className: 'ofm-balance-chipbox' },
          h('button', {
            type: 'button',
            className: 'ofm-balance-chip',
            // `title` would pop the OS tooltip at the same moment as the card;
            // the card carries the detail, the label stays for assistive tech.
            'aria-label': byId === undefined ? t('chip.noChannel') : rowSentence(byId, t),
            // tooltip 也用当前选中的模型，不用 `/live`——后者跨对话会给出
            // 别的对话的旧答案，正是「显示不存在的模型」的来源。
            title: currentLabel === '' ? undefined : currentLabel,
            'data-channel': channelId,
            'data-spent': spending && settings.redWhenSpent !== false ? 'true' : 'false',
            'aria-expanded': open ? 'true' : 'false',
            style: { '--ofm-mark': chipMark },
            onClick: () => setOpen(previous => !previous),
          },
          h('span', { className: 'ofm-balance-mark' }),
          settings.chipStyle === 'dot' ? null : h('span', { className: 'ofm-balance-chip-figure' }, chipFigure),
          chipUnit === '' ? null : h('span', { className: 'ofm-balance-chip-unit' }, chipUnit)),
          byId === undefined ? null : accountCard(byId, t, false, currentLabel, channelLabel)),
        open ? panel : null);
    }

    /** Auto-refresh choices offered as a dropdown; anything else is "custom". */
    // 10 秒起步：额度是边聊边掉的，30 秒都可能看到过期的数字。
    // 0 表示不自动刷新（只靠手动）。
    const REFRESH_CHOICES = [0, 10, 15, 30, 60, 300];

    /**
     * The settings page.
     *
     * One page, one job: let the user decide how often the numbers refresh and
     * which parts of the readout they want. Every change saves immediately —
     * a settings page with a Save button invites the state where the user
     * changes something, navigates away, and cannot tell whether it took.
     */
    function SettingsPage(props) {
      const t = props.t;
      const [settings, setSettings] = React.useState(null);
      const [snapshot, setSnapshot] = React.useState(null);
      const [error, setError] = React.useState('');
      const [draftSeconds, setDraftSeconds] = React.useState('');
      const [busy, setBusy] = React.useState(false);

      React.useEffect(() => {
        let alive = true;
        void request('/settings').then(payload => {
          if (alive && payload !== null && payload.settings) {
            setSettings(payload.settings);
            setSharedSettings(payload.settings);
          }
        });
        void readSnapshot().then(next => { if (alive && next !== null) setSnapshot(next); });
        return () => { alive = false; };
      }, []);

      // Rapid toggles read the latest value through a ref, not through the
      // render's closure: two clicks in one frame would otherwise both start
      // from the same stale copy and the second would undo the first.
      const settingsRef = React.useRef(settings);
      React.useEffect(() => { settingsRef.current = settings; }, [settings]);

      const save = async patch => {
        const next = { ...settingsRef.current, ...patch };
        settingsRef.current = next;
        setSettings(next);
        const payload = await request('/settings', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(next),
        });
        if (payload === null || !payload.settings) {
          setError(t('settings.saveFailed'));
          return;
        }
        setError('');
        setSettings(payload.settings);
        // Tell the chip in this page right away; waiting for its next
        // heartbeat is up to a minute of the user wondering whether the
        // toggle did anything.
        setSharedSettings(payload.settings);
      };

      const refreshNow = async () => {
        if (busy) return;
        setBusy(true);
        try {
          const next = await request('/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
          if (next !== null) setSnapshot(next);
        } finally {
          setBusy(false);
        }
      };

      if (settings === null) {
        return h('div', { className: 'ofm-balance-set' },
          h('div', { className: 'ofm-balance-set-hint' }, t('settings.loading')));
      }

      const secs = typeof settings.autoRefreshSec === 'number' ? settings.autoRefreshSec : 60;
      const isCustom = !REFRESH_CHOICES.includes(secs);
      const rows = snapshot === null ? [] : (snapshot.channels ?? []);
      const signedIn = rows.filter(row => row.loggedIn === true);
      const hidden = Array.isArray(settings.hiddenChannels) ? settings.hiddenChannels : [];
      const poller = snapshot === null || snapshot.poller === undefined ? null : snapshot.poller;
      const stamp = snapshot === null ? '' : clockText(snapshot.at);

      let pollerText = t('settings.poller.idle');
      if (poller !== null) {
        if (poller.state === 'polling') pollerText = t('settings.poller.polling');
        // A paused poller because the user asked for no automatic refresh is a
        // setting, not a problem — "nothing is showing it" would be a lie.
        else if (poller.state === 'stopped') pollerText = secs === 0 ? t('settings.poller.off') : t('settings.poller.stopped');
        else if (poller.state === 'backoff') {
          pollerText = t('settings.poller.backoff', {
            delay: Math.max(1, Math.round((poller.delayMs ?? 0) / 1000)),
            reason: poller.error ?? '',
          });
        }
      }

      const toggle = (key, value) => { void save({ [key]: value }); };

      const applyCustom = () => {
        const parsed = Number.parseInt(draftSeconds, 10);
        if (!Number.isFinite(parsed)) return;
        void save({ autoRefreshSec: Math.min(3600, Math.max(15, parsed)) });
        setDraftSeconds('');
      };

      return h('div', { className: 'ofm-balance-set' },
        error === '' ? null : h('div', { className: 'ofm-balance-set-error' }, error),

        h('div', { className: 'ofm-balance-set-group' },
          h('div', { className: 'ofm-balance-set-legend' }, t('settings.refreshLegend')),
          h('div', { className: 'ofm-balance-set-row' },
            h('span', { className: 'ofm-balance-set-label' }, t('settings.autoRefresh')),
            h('span', { className: 'ofm-balance-set-control' },
              h('select', {
                value: isCustom ? 'custom' : String(secs),
                onChange: event => {
                  const picked = event.target.value;
                  if (picked === 'custom') { setDraftSeconds(String(Math.max(15, secs))); return; }
                  void save({ autoRefreshSec: Number.parseInt(picked, 10) });
                },
              },
              REFRESH_CHOICES.map(value => h('option', { key: value, value: String(value) },
                value === 0 ? t('settings.off') : `${value} ${t('settings.seconds')}`)),
              h('option', { value: 'custom' }, t('settings.custom'))),
              isCustom || draftSeconds !== ''
                ? h('span', { className: 'ofm-balance-set-control' },
                  h('input', {
                    type: 'number',
                    min: 15,
                    max: 3600,
                    value: draftSeconds === '' ? String(secs) : draftSeconds,
                    onChange: event => setDraftSeconds(event.target.value),
                    onBlur: applyCustom,
                    onKeyDown: event => { if (event.key === 'Enter') applyCustom(); },
                  }),
                  h('span', { className: 'ofm-balance-set-hint' }, t('settings.seconds')))
                : null)),
          h('div', { className: 'ofm-balance-set-row' },
            h('span', { className: 'ofm-balance-set-label' },
              stamp === '' ? t('settings.never') : t('settings.updatedAt', { time: stamp }),
              h('span', { className: 'ofm-balance-set-hint' }, ` · ${pollerText}`)),
            h('span', { className: 'ofm-balance-set-control' },
              h('button', {
                type: 'button',
                className: 'ofm-balance-set-button',
                onClick: refreshNow,
                disabled: busy,
              }, t('settings.refreshNow'))))),

        h('div', { className: 'ofm-balance-set-group' },
          h('div', { className: 'ofm-balance-set-legend' }, t('settings.displayLegend')),
          [
            ['showTimestamp', 'settings.showTimestamp'],
            ['showUnits', 'settings.showUnits'],
            ['showSpine', 'settings.showSpine'],
            ['showFooter', 'settings.showFooter'],
            ['redWhenSpent', 'settings.redWhenSpent'],
          ].map(([key, label]) => h('label', { key, className: 'ofm-balance-set-row' },
            h('span', { className: 'ofm-balance-set-label' }, t(label)),
            h('span', { className: 'ofm-balance-set-control' },
              h('input', {
                type: 'checkbox',
                checked: settings[key] !== false,
                onChange: event => toggle(key, event.target.checked),
              })))),
          h('label', { className: 'ofm-balance-set-row' },
            h('span', { className: 'ofm-balance-set-label' }, t('settings.chipDot')),
            h('span', { className: 'ofm-balance-set-control' },
              h('input', {
                type: 'checkbox',
                checked: settings.chipStyle === 'dot',
                onChange: event => toggle('chipStyle', event.target.checked ? 'dot' : 'number'),
              })))),

        h('div', { className: 'ofm-balance-set-group' },
          h('div', { className: 'ofm-balance-set-legend' }, t('settings.channelsLegend')),
          h('label', { className: 'ofm-balance-set-row' },
            h('span', { className: 'ofm-balance-set-label' }, t('settings.showSignedOut')),
            h('span', { className: 'ofm-balance-set-control' },
              h('input', {
                type: 'checkbox',
                checked: settings.showSignedOut === true,
                onChange: event => toggle('showSignedOut', event.target.checked),
              }))),
          h('div', { className: 'ofm-balance-set-hint' }, t('settings.hiddenHint')),
          signedIn.length === 0
            ? h('div', { className: 'ofm-balance-set-hint' }, t('settings.noChannels'))
            : h('div', { className: 'ofm-balance-set-channels' }, signedIn.map(row => h('label', {
              key: row.id,
              className: 'ofm-balance-set-row',
            },
            h('span', { className: 'ofm-balance-set-label' }, row.name),
            h('span', { className: 'ofm-balance-set-control' },
              h('input', {
                type: 'checkbox',
                checked: !hidden.includes(row.id),
                onChange: event => {
                  const next = event.target.checked
                    ? hidden.filter(id => id !== row.id)
                    : [...hidden, row.id];
                  void save({ hiddenChannels: next });
                },
              })))))),

        h('div', { className: 'ofm-balance-set-group' },
          h('div', { className: 'ofm-balance-set-row' },
            h('span', { className: 'ofm-balance-set-label' }),
            h('span', { className: 'ofm-balance-set-control' },
              h('button', {
                type: 'button',
                className: 'ofm-balance-set-button',
                onClick: () => { void save({ ...DEFAULT_CLIENT_SETTINGS }); },
              }, t('settings.reset'))))));
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const disposeStyles = ctx.effect(injectStyles, 'our-free-model-balance-zxp: styles');

        let t = makeTranslator(DICT.zh);
        const builtin = makeTranslator(DICT.zh);
        try {
          const viaGet = typeof ctx.get === 'function' ? ctx.get('locale') : undefined;
          const locale = (viaGet !== undefined && viaGet !== null) ? viaGet : ctx.locale;
          if (locale && typeof locale.bind === 'function' && typeof locale.register === 'function') {
            ctx.effect(() => {
              try {
                return locale.register(NS, { zh: DICT.zh, en: DICT.en });
              } catch {
                try { return locale.register(NS, 'zh', DICT.zh); } catch { return undefined; }
              }
            }, 'our-free-model-balance-zxp: dictionaries');
            const bound = locale.bind(NS);
            t = (key, values) => {
              const translated = bound(key, values);
              return translated === key ? builtin(key, values) : translated;
            };
          }
        } catch { /* keep the built-in dictionary */ }

        // 模型 id → 展示名。链路的成员是虚拟目录行，名字只有 OFM 知道；
        // 缓存一次够用，失败就退化成显示 id。
        let modelNames = {};
        // 链路 → 它的成员列表。链路本身没有渠道，也没有「模型名」——
        // 用户要看的是这条链**此刻在用哪个成员**，所以成员表必须拿下来。
        let chainMembers = {};
        // 拉取完成的版本号。`modelNames` / `chainMembers` 是普通变量，
        // 异步填好之后不会让组件重渲染——用这个数字告诉组件「数据变了，
        // 你重新算一遍」，否则链路成员永远是空的，面板什么都不显示。
        let namesVersion = 0;
        /** 数据更新后通知组件重算。组件卸载时要摘掉，避免泄漏。 */
        const nameWatchers = new Set();
        const loadNames = () => {
          void (async () => {
            try {
              const response = await fetch('/api/our-free-model/combos');
              if (!response.ok) return;
              const data = await response.json();
              const next = {};
              for (const row of (data?.models ?? [])) {
                if (typeof row?.id === 'string' && row.id !== '') {
                  next[row.id] = String(row.name ?? row.label ?? row.id);
                }
              }
              const members = {};
              const slugOf = name => String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
              for (const row of (data?.combos ?? [])) {
                // 链路 id 有**两种**可能，都要登记：
                //
                // 引擎给非 ASCII 名字（中文链路名）的 id 额外追加一段 sha256
                // （`combo:deepseek-4-1-flash-91d035f241b1b461`），而记账里存的
                // 却是短的那个（`combo:deepseek-4-1-flash`）。只登记一种的话，
                // 另一种查不到成员 → 链路面板什么都不显示。
                const short = `combo:${slugOf(row.name)}`;
                const list = Array.isArray(row.models) ? row.models.filter(x => typeof x === 'string') : [];
                if (row.id !== undefined && row.id !== '') {
                  members[String(row.id)] = list;
                  next[String(row.id)] = String(row.name ?? row.id);
                }
                members[short] = list;
                if (row.name !== undefined) next[short] = String(row.name);
              }
              modelNames = next;
              chainMembers = members;
              namesVersion += 1;
              for (const notify of nameWatchers) notify();
            } catch { /* 拿不到就显示 id */ }
          })();
        };
        loadNames();
        const refreshTimer = setInterval(loadNames, 5 * 60_000);
        ctx.effect(() => () => clearInterval(refreshTimer), 'our-free-model-balance-zxp: model names');

        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'our-free-model-balance-zxp',
          order: 40,
        }, props => h(Boundary, null, h(Chip, {
          ...props,
          t,
          channelIds: CHANNEL_IDS,
          // 传函数而不是值：`modelNames` 是模块级缓存，异步刷新之后组件不会
          // 自己重渲染，按值传的话会永远显示第一次拿到的名字。
          getModelName: id => modelNames[id]
            ?? modelNames[String(id).replace(/-[0-9a-f]{16}$/, '')]
            ?? '',
          // 查成员时容错：客户端拿到的 `chainId` 可能带 sha256 后缀
          // （`combo:x-91d035f241b1b461`），也可能不带。两种都试。
          // 订阅数据更新：拉取完成后回吐一个递增数字，逼组件重算成员表。
          // 不订阅的话，组件在数据到位之前渲染过一次，之后永远看到空成员表。
          useNamesVersion: onUpdate => {
            nameWatchers.add(onUpdate);
            return () => { nameWatchers.delete(onUpdate); };
          },
          getChainMembers: id => chainMembers[id]
            ?? chainMembers[String(id).replace(/-[0-9a-f]{16}$/, '')]
            ?? [],
          sessionId: props.sessionId,
          defaultSettings: DEFAULT_CLIENT_SETTINGS,
        }))));

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'our-free-model-balance',
          order: 36,
          label: () => t('settings.pageLabel'),
        }, props => h(Boundary, null, h(SettingsPage, { ...props, t }))));

        return disposeStyles;
      },
    };
  },
});
