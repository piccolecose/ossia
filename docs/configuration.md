# Configuration

Everything is in `ossia.json`. Commands edit it, and so can you.

```json
{
  "$schema": "./node_modules/ossia/schema.json",
  "goals": {
    "signup": "server",
    "demo.opened": "browser"
  },
  "tests": {
    "hero": { "file": "src/components/Hero.tsx", "goal": "signup" }
  }
}
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `goals` | `{}` | Each goal, and whether the `"server"` or `"browser"` records it |
| `goal` | `"engaged"` | Goal for tests that don't name one |
| `confidence` | `0.95` | Odds needed before a finished test suggests a variant |
| `suffixes` | `["_A", "_B"]` | File endings for the two variants |

For each test:

| Setting | Default | Meaning |
| --- | --- | --- |
| `file` | | The original component |
| `goal` | The default goal | What decides the result |
| `unit` | `"visitor"` | Who is given a variant: `"visitor"` or `"account"` |
| `days` | `28` | Days the test takes on new people |
| `window` | `7` | Days each person has to reach the goal |
| `version` | `1` | Raise it to start again |

`ossia promote` also adds each completed test to `finished`, so that the next test of that component starts a new version. Leave it in place.

A test's settings are fixed once its first visitor arrives. To change them, raise `version`.

## Proxy

```ts
import { ossiaProxy } from 'ossia/proxy'

export default ossiaProxy(config, {
  proxy: yourExistingProxy,
  account: (request) => …,
  consent: (request) => …,
})
```

All three are optional. [`account`](goals.md#testing-accounts-instead-of-visitors) and [`consent`](privacy.md#do-i-need-a-consent-banner) have their own guides. The matcher must cover your pages and `/api/ossia`.

## Environment variables

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Used by commands, not by your app |
| `OSSIA_OFF` | Set to `1` to show everyone A and record nothing, for example in browser tests |
| `OSSIA_DEBUG` | Set to `1` to see the full error when a command fails |
