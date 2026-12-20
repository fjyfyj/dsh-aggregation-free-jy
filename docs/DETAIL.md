# 🐳 JY First! · The Big Fish's Canteen

**Credits from 31 providers, every day, funnelled into one pool to feed a very hungry big fish.**

> Student. No computer, just a phone — and the whole plugin was built on that phone with **DSH Go**.
> Wanted to run DeepSeek, didn't want to burn money — then found out these providers hand out
> credits every single day. One month, 979 rounds of conversation, 6032M tokens later, here it is.
> The fish eats well now. Cost: zero.

---

## In one line

Other plugins help you **call** models. This one helps you **stack up the food**.

- Sign in daily and credits from 31 providers flow into the pool automatically;
- Routing chains wire several providers of the same model into one entry — a rate limit, an error, an empty balance just hands off to the next one, **silently**;
- Credits are visible and auditable in the UI — **use the expiring ones first, and eat the ones that reset today** so nothing is wasted.

---

## What it does

### 🏊 Account pools · one account is never enough

Attach multiple accounts per provider. Scheduling is automatic: **free models first,
soonest-to-expire first**. Credentials refresh silently in the background; temporary
failures self-heal via soft degradation, and only a permanent ban lands on the blocklist.

Each account gets its own 20-second time-to-first-token budget — a stuck account only
swaps itself out, never dragging the whole chain down.

### 🔀 Routing chains · if one dies, the next takes over

String any number of providers into a chain; it shows up as a single entry in the model picker.

- **Same model, many providers** — one outage and the next one takes over;
- **Mixed providers, mixed models** — squeeze every last credit out;
- Order is manually adjustable; policies: credits-first / strict order / random / expiring-first;
- Per-step maxTokens, reasoning effort, and prompt prefix;
- Queue wait defaults to **20 s** — no frames are emitted while waiting, so a slow queue immediately falls through to the next candidate instead of leaving you staring at "thinking…".

### 🎁 Auto check-in · it claims on schedule, and gives you a receipt

Claim everything manually with one tap, or let auto check-in handle it — **can be toggled on/off, schedule is yours**.
Every claim is recorded (which account, how many credits, when). The ledger and the overview read
from the same source, so you never see "overview says 100K, details add up to 80K".

Don't want to wait? Claim manually anytime — takes a second.

### 🔌 LAN token hub

`http://127.0.0.1:8326` is up the moment you install. Other apps on the phone, computers
and tablets on your LAN, any OpenAI-compatible agent — all can plug in and call your whole provider pool.

**One phone, an AI server for the whole household.**

| Endpoint | Purpose |
|---|---|
| `POST /v1/chat/completions` | Standard chat, streaming SSE |
| `POST /v1/responses` | OpenAI Responses format |
| `GET /v1/models` | Live model list |
| `GET /health` | Health check |

LAN access is toggleable; each device holds its own key, and `/dsh/*` panel endpoints require an `X-Device-Key` header.

### 📊 Usage ledger · every credit accounted for

Which provider served each request, which account, how many tokens, how many credits — all on a timeline.
Overview and details share one source, so the numbers verify each other.

### 💊 The capsule next to the input box

A small capsule sits next to the input box showing the current provider's credits:

- **Tap**: open the panel — pool-wide readings, per-account balances, one-tap claim, auto check-in toggle;
- **Long-press**: cycle font sizes (7 / 8 / 9 / 10 / 11) if it's too wide;
- On a routing chain it shows "aggregate · pending", then fills in the real provider and credits after the first message.

Capsule pushing your input box to the next line? Long-press for a smaller size, or adjust panel size in settings.

### 🔛 Toggle providers and models individually

Turn off providers you don't want, and individual models too — they vanish from routing candidates.
Accounts and config are kept; re-enable anytime.

### 📦 Moving phones? Export your credentials

Account credentials can be exported as a package with optional password encryption; import on the new phone and everything comes back at once.

---

## Install

```bash
dsh plugin --profile web add https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/latest/download/dsh-aggregation-free-jy-2.5.15.tgz
```

Or simply hand the repo address to DSH:

```
github:fjyfyj/dsh-aggregation-free-jy#v2.5.15
```

**Fully restart DSH afterwards** (not a page refresh) for the backend changes to take effect.

> ⚠️ The panel has no native UI yet — open the **web view** to reach the full management interface.
> The capsule next to the input box is native and works regardless.

---

## Getting started

1. **Sizes** — three layers: capsule size (the pill by the input box), panel size (what opens on tap),
   and web-view padding (top 86 / bottom 0 by default, clearing the two native buttons at the top);
2. **Sign in** — add accounts per provider (OAuth / API key / username+password depending on the vendor);
3. **Claim** — one-tap "claim all", or enable auto check-in;
4. **Build a chain** — Chains page → New, wire several providers of the same model together once and forget it;
5. **Pick a model** — select the chain or a single model in the model picker and start chatting;
6. **Watch the capsule** — balances at a glance, tap for details;
7. **Check the ledger** — see which provider served each call and what it cost.

---

## Where data lives

Credentials are stored in `$DSH_HOME/.credentials.yaml`.
Account pools, credits, ledger, and settings live in `$DSH_HOME/dsh-aggregation-free-jy/`.

**Nothing is stored inside the plugin directory** — upgrades and version changes
never touch your data. Set `DSH_AGGREGATION_FREE_JY_STATE_DIR` to override the
data root.

---

## Supported providers (31)

CodeArts (Huawei Cloud), B Domestic, B International, LobsterAI (NetEase Youdao),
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

---

## 🙏 Credits

- **dsh-providers-hub** — the original base this plugin started from
- **dsh-our-free-model** — the pioneer of free-model aggregation
- **dsh-xdpool** — architectural reference for multi-account pooling
- **DSH Go** — none of this would exist without it: built on it, and it's where the plugin runs

---

## 💬 Community

Questions, ideas, want to compare notes? Join the QQ group:

> **Group: 1141084341**

---

## ⭐ A star, if it helped

If this plugin is useful to you, a Star on the repo means a lot to me 🐟

---

## 📄 License

**MIT** (see [LICENSE](https://github.com/fjyfyj/dsh-aggregation-free-jy/blob/main/LICENSE)).

---

## ⚠️ Usage notice

This project is for **learning and research** purposes only. All provider accounts must be
registered by you, under each provider's own terms of service. The plugin does not bypass
any human verification, does not fake validation results, and does not register accounts on
your behalf. Any risk arising from its use is yours to bear; if a provider explicitly
prohibits this kind of automation, stop using that provider.

---

## 🔗 Repository

**https://github.com/fjyfyj/dsh-aggregation-free-jy**
