# JY First! · Aggregation hub

**31 AI coding providers. One plugin to rule them all.**

Too many accounts to track? Forgot to claim today's credits? Tired of switching
client configs every time you change providers?
JY First! handles all of that, leaving you with one clean chat interface.

---

## What it does

### 🏊 Multi-account pools · Silent credential refresh

Attach multiple accounts to a single provider. The scheduler picks automatically:
**free models first, then paid ones sorted by expiry** — soonest-to-expire goes first.
Credentials are refreshed silently in the background before they expire.

Each account has its own 20-second first-token budget. If one account stalls, only
that account is rotated — the entire chain keeps running. Transient failures
soft-degrade and self-heal; permanent bans are the only thing that gets blacklisted.

### 🔀 Aggregation chains · Automatic failover

Wire any combination of providers into an **"Aggregate (cross-provider · order adjustable)"**
chain, exposed as a single entry in the model picker.

- One provider fails → next one takes over, transparently;
- Step order is manually adjustable;
- Each step can override maxTokens, thinking intensity, and system-prompt prefix;
- Queue-wait timeout is configurable, defaulting to **20 seconds** — a queued provider emits
  no frames at all, so waiting longer than that means staring at "thinking" with no signal;
  the chain moves on to the next candidate instead.

### 🎁 Credits & check-ins · Every claim is logged

One-tap claim or scheduled auto check-in — but never silent: you get a receipt.
Every claim is recorded (which account, how many credits, when).
The ledger and the summary come from the same source, so the numbers always match.

### 🔌 Local OpenAI-compatible gateway

`http://127.0.0.1:8326` — starts automatically, works with any OpenAI-format client:

| Endpoint | Description |
|---|---|
| `POST /v1/chat/completions` | Standard Chat Completions with streaming SSE |
| `POST /v1/responses` | OpenAI Responses format |
| `GET /v1/models` | Live model list |
| `GET /health` | Health check |

LAN access is toggleable. Multiple devices each hold an independent device key;
`/dsh/*` panel endpoints require an `X-Device-Key` header.

### 📊 Usage ledger · Call timeline

Every request is logged: which provider, which account, how many tokens, how many
credits. The summary and detail rows come from the same store — the numbers
cross-check cleanly.

### 💊 Composer capsule · Balance at a glance

A small capsule sits beside the input field showing the current provider's balance:

- **Tap**: open the full panel — pool balances, per-account quotas, one-tap claim,
  auto check-in toggle, rotation settings;
- **Long-press**: cycle through font sizes (7 / 8 / 9 / 10 / 11, default is the
  smallest, size 7 — no more pushing the input field off-screen);
- When the aggregate route is selected, the capsule shows "Aggregate · pending"
  until the first message goes out, then switches to the real provider and balance.

---

## Install

```bash
dsh plugin --profile web add https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/latest/download/dsh-aggregation-free-jy-2.5.15.tgz
```

A **full restart of DSH** is required after installation — refreshing the page is
not enough for backend changes to take effect.

---

## Getting started

1. **Sign in**: open the plugin panel and sign in to each provider (OAuth, API key,
   or account/password depending on the provider);
2. **Pick a model**: select "Aggregate (cross-provider · order adjustable)" in the
   model picker to use the aggregation chain;
3. **Check balances**: the capsule beside the input field shows live credits; tap it
   for a full breakdown;
4. **Claim credits**: use "Claim all" in the panel, or enable auto check-in to let
   the plugin claim on schedule;
5. **Review usage**: the usage ledger shows every call with provider, account,
   token count, and credit spend.

---

## Where data lives

Credentials are stored in `$DSH_HOME/.credentials.yaml`.
Account pools, credits, ledger, and settings live in `$DSH_HOME/dsh-aggregation-free-jy/`.

**Nothing is stored inside the plugin directory** — upgrades and version changes
never touch your data. Set `DSH_AGGREGATION_FREE_JY_STATE_DIR` to override the
data root.

---

## Supported providers (31)

CodeArts (Huawei Cloud), CodeBuddy (Tencent), WorkBuddy, LobsterAI (NetEase Youdao),
Qoder / Qoder China, TRAE (ByteDance), Cline, Loomy (iFlytek), Raccoon (SenseTime),
MiniMax Code China / International, ZCode (Zhipu), OpenCode, Gemini Code Assist,
OfficeAce (Huawei ModelArts), Accio (Alibaba), AStudio (iFlytek),
AutoClaw Zhipu / International, ModelScope, Qiniu Cloud, Codely (Unity),
MonkeyCode / International, Baizhi Cloud, Tencent Marvis,
Magicrew / International, XiaoLiHai AI, XiaoEnAI.

Full table with provider IDs and login methods: [GitHub README](https://github.com/fjyfyj/dsh-aggregation-free-jy).

---

## Known limitations

- **TRAE error 4011** is a random upstream transient rejection — it recovers in
  4–8 seconds. The plugin now retries on the same account up to 3 times
  (1.5 s / 3 s / 4.5 s) before rotating, and the cooldown is 10 s instead of 60 s.
  One upstream hiccup no longer means a full minute of failures.
- **Raccoon check-in** currently requires a CAPTCHA; the plugin prompts you to
  complete it rather than faking it.
- Provider APIs can change without notice; a provider going silent usually means
  an upstream change, not a plugin bug.
