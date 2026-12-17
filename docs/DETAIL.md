# JY First! · Aggregation hub

Bring the accounts, credits, check-ins, and usage of 31 AI coding providers into one
place, with a local OpenAI-compatible gateway. One plugin for all of them.

## What it does

- **Multi-account pools**: several accounts per provider, with silent credential refresh.
- **Aggregation chains**: string together models from different providers; when one
  fails the next takes over. Order is "free first, then expiring soonest", never by
  cross-provider multiplier.
- **Credits and check-ins**: one-tap claim and scheduled auto check-in that reports
  back instead of failing silently.
- **Local gateway**: `http://127.0.0.1:8326`, serving `/v1/chat/completions`,
  `/v1/responses`, `/v1/models`, and `/health`.
- **Usage ledger**: token usage, credit ledger, call history — summary and detail
  come from the same source.
- **Composer capsule**: shows the current provider's balance; tap to cycle its size
  (font 9 / 10 / 11 px), long-press to open the full pool panel.

## Install

```bash
dsh plugin --profile web add https://github.com/fjyfyj/dsh-aggregation-free-jy/releases/latest/download/dsh-aggregation-free-jy-2.5.9.tgz
```

A full restart of DSH is required for backend changes to take effect.

## Notes

- Sign in to each provider from the plugin panel; the method varies (OAuth, API key,
  or account password).
- The "aggregate" entry in the model picker is the chain entry point.
- A wide capsule pushes the composer onto the next line — tap it to change the font
  step, or adjust the panel size in plugin settings.
- State lives in `$DSH_HOME/dsh-aggregation-free-jy/`; override with
  `DSH_AGGREGATION_FREE_JY_STATE_DIR`.

## More

Full documentation, provider list, and known limits: <https://github.com/fjyfyj/dsh-aggregation-free-jy>
