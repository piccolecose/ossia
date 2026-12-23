# tossup: specification

Draft 0.2 · 23 December 2026 · `tossup` is a placeholder and will be renamed

`tossup` runs A/B tests on React components from inside your own Next.js app. Copy a component, change the copy, ship both, see which did better, keep one.

How and in what order it gets built is in [PLAN.md](./PLAN.md).

## 1. Promises

1. **No edits where a component is used.** Imports and JSX stay as they are. The one exception is in §4 (`'use cache'`).
2. **Your infrastructure only.** No account, hosted service, external script or telemetry.
3. **Zero runtime dependencies.** CI fails if `dependencies` is not empty. Next, React and database drivers are peers you already have.
4. **No consent prompt where the law allows it.** See §6 for where that is known to apply.
5. **Data first.** Reports show the numbers and the odds. A suggestion appears only when the evidence clears a stated bar.
6. **Easy to leave.** After the last test you have ordinary components and nothing to unpick.

**Supported in 1.0:** Next.js 16 App Router on the Node runtime, React 19, Node 22 or later, TypeScript 5.9 and 7, Turbopack and webpack, PostgreSQL, MySQL and SQLite.

**Out of scope:** visual editors, session replay, general analytics, native mobile, more than two versions per test, audience targeting, a runtime kill switch.

## 2. Using it

```sh
npx tossup init
npx tossup split src/components/PricingCard.tsx --goal signup.completed
```

| Before | While running | After `tossup promote pricing-card B` |
|---|---|---|
| `PricingCard.tsx` | `PricingCard_A.tsx`, `PricingCard_B.tsx`, generated `PricingCard.tsx` | `PricingCard.tsx` containing B |

Renaming and copying the files by hand works too. The watcher generates the wrapper.

Record a goal on the server, once, wherever it happens:

```ts
await track('signup.completed')
await track('order.paid', { id: order.id })
```

Pass `id` when the same event could be retried and you care about counts. Tracking never throws into the caller and never rolls back their work.

Browser goals need no JavaScript from you:

```tsx
<button data-goal="trial.clicked">Start trial</button>
```

Goals are declared in config as `server` or `public`. The browser can only record public ones.

### Stages of a journey

| Stage | Unit | Typical goal |
|---|---|---|
| Landing page bounce | Visitor | `engaged` (built in) |
| Signup | Visitor | `signup.completed` |
| Activation, upgrade | Account | `project.created`, `order.paid` |

`engaged` means the visitor followed a same-origin link from the tested page or triggered a public goal. It needs no page-view tracking.

Each test has one primary goal. Other goals recorded for the same people are listed underneath without a suggestion.

### Optional settings file

```ts
// PricingCard.test-config.ts
import { defineTest } from 'tossup'

export default defineTest({
  id: 'pricing-card',
  version: 1,
  goal: 'signup.completed',
  unit: 'visitor',
  windowDays: 7,
  minDays: 14,
  maxDays: 42,
})
```

Without it: ID from the file path, version 1, visitor unit, seven-day window, 14 to 42 days, and the project's default goal. The suffix of this file and of the variants is configurable.

## 3. Files and generation

- Find sibling `<name>_A.tsx` and `<name>_B.tsx` in the configured source folders. PascalCase and kebab-case both work. The suffix pattern is configurable.
- Generate `<name>.tsx` with a header and checksum. Commit it, along with a deterministic manifest. A clean checkout builds without running the watcher.
- **Default and named exports both work.** Every exported component is split. Types and other exports are re-exported from A so existing imports keep compiling.
- B must accept every prop that A accepts. This is checked by running the project's own `tsc` over generated assertions, because TypeScript 7 no longer exposes the older compiler API.
- **Pages:** `page.tsx` stays yours and keeps metadata and route settings. It re-exports its default from a generated `page_split.tsx`, which chooses between `page_A.tsx` and `page_B.tsx`.
- Never overwrite hand-written files, follow symlinks out of the project, or delete orphans. Say what is wrong and give the command that fixes it.
- `tossup check` fails CI on stale wrappers, a missing variant, mismatched props, or changed settings without a new version.

**Known cost.** If a teammate edits `PricingCard.tsx` on another branch while you split it, Git reports a conflict in the generated wrapper and neither variant receives their change. `check` recognises this case and explains how to apply the edit to both files.

## 4. Choosing and rendering

One wrapper serves server and client components:

```tsx
import { split } from 'tossup/select'
import * as A from './PricingCard_A'
import * as B from './PricingCard_B'

export const PricingCard = split('pricing-card', A.PricingCard, B.PricingCard)
```

`tossup/select` resolves through the `react-server` export condition. In the server graph it reads the request. In the client graph it reads a provider seeded by the server.

- **Assignment** is a hash of project, environment, test ID, version and unit ID. No database read, no per-test cookie. The first 32 bits below half give A, otherwise B. Published fixtures pin the result.
- **Visitor ID** is a random value in one first-party cookie: HttpOnly, SameSite=Lax, Secure in production, host only, 90 days and not extended on later visits. `proxy.ts` sets it and passes it to the first render.
- **Account ID** comes from the host app and is hashed before storage. Account tests set no cookie.
- **Provider placement** is per tested route. Placing it in the root layout makes every route dynamic.
- **Cache Components:** the wrapper includes its own Suspense boundary. A split component under a `'use cache'` parent cannot work, and `check` reports it.
- **Bundle:** a client pair imported by a server component sends both variants to the browser. Server component pairs send neither. Documentation must say that B is not secret.
- **Static routes** become dynamic when they contain a test. Choosing a variant is isolated in one module so that `proxy.ts` can later route to prerendered variants without changing wrappers.
- **Off switch:** `TOSSUP_OFF=1` serves A and records nothing. Stopping a test means deploying. Visitors continue to be split until a variant is promoted, even after measurement ends.
- **Seeing both versions:** in development, adding `?variant=B` to a URL forces that variant and records nothing. `proxy.ts` reads it and ignores it in production.
- **Rolling deploys:** old and new pods may disagree briefly. Enrolments carry the test version so results are never mixed.
- Crawlers that identify themselves get A and are not recorded.

## 5. Measurement

1. The server renders a variant and issues a signed token holding test, version, variant and render time.
2. When the component mounts on an active page, the browser posts the token to `/api/tossup`. That enrols the unit. Prefetches do not enrol.
3. Enrolment time is the server render time, so a quick conversion is never lost to a slow page.
4. A goal counts if it falls inside `[enrolled, enrolled + window)`. A unit converts at most once per test.

**Lost enrolments.** If B is slow or crashes, its visitors may never enrol and B looks better than it is. Each process counts renders per variant and flushes totals to the database. The report compares renders with enrolments and warns when the variants differ.

**Late arrivals.** A goal with no matching enrolment is held for 24 hours, then deleted.

**Endpoint.** Up to 20 events and 32 KiB per request. Verify the origin and token. Return 202, 400, 403, 413 or 503. Rate limiting belongs to the host's ingress, since pods share no memory.

**Failure.** If the database is down, pages render with the same assignment, `track` returns a failed result, and a counter records the loss.

## 6. Privacy

**Default: a first-party cookie, no prompt, notice and opt-out required.**

| Place | Position | Confidence |
|---|---|---|
| UK | The ICO's statistical purposes exception covers A/B testing used only to improve your service, if results are aggregated and individual rows are not kept afterwards | Based on ICO guidance text |
| France | The CNIL describes a similar exemption covering A/B tests | Search extracts only |
| Rest of the EU | Not assumed. Use the `consent` hook | Needs checking |
| California | Law centres on notice and on opting out of sale or sharing. Nothing here is sold or shared | Needs checking |

This is a design position, not legal advice. Have it reviewed before public claims are made.

What the exception requires, and how it is enforced:

- **Improvement only.** No advertising use, profiling or audience targeting.
- **Aggregate, then delete.** When a test's final result is computed, its totals are saved and its individual rows are deleted. `tossup prune` does this from a scheduled job. `doctor` and the dashboard warn when it is overdue.
- **Tell people.** `init` prints suggested privacy notice text.
- **Easy opt-out.** `optOut()` deletes the visitor's rows and cookie, then stores only the fact that they opted out. Opted-out visitors get A.
- **Nothing sensitive stored.** No IP addresses, user agents, emails, full URLs or form values.
- UK GDPR still applies to individual rows while they exist.

`consent` accepts a function returning true or false for a request, so a host can ask in some countries and not others. False means A, no cookie and no data.

## 7. Storage

One SQL implementation per dialect. Adapters only execute it and are not separate implementations.

```ts
interface Database {
  dialect: 'postgres' | 'mysql' | 'sqlite'
  execute(sql: string, params: unknown[]): Promise<Row[]>
}
```

| Import | Works with |
|---|---|
| `tossup/drizzle` | An existing Drizzle instance, any of the three dialects |
| `tossup/prisma` | An existing Prisma Client, any of the three dialects |
| `tossup/pg`, `tossup/mysql` | An existing pool or connection |
| `tossup/sqlite` | Node's built-in SQLite. Development and single-instance hosting only |

```ts
// tossup.server.ts
import 'server-only'
import { createTossup } from 'tossup/server'
import { drizzleAdapter } from 'tossup/drizzle'
import { db } from '@/db'
import { isAdmin } from '@/lib/auth'

export const { track, optOut, handler, report } = createTossup({
  database: drizzleAdapter(db),
  authorize: isAdmin,
})
```

`init` adds tables through the project's own migration tool: a Drizzle schema file, Prisma models, or plain SQL. It never runs a production migration.

| Table | Holds | Lifetime |
|---|---|---|
| `tossup_tests` | Test, version, settings, start, end and reason | Permanent |
| `tossup_enrolments` | Test, unit, variant, time, conflict flag | Deleted at final result |
| `tossup_events` | Event ID, visitor and account keys, goal, time | Deleted at final result |
| `tossup_counters` | Renders, accepted, dropped, rejected per day | Permanent |
| `tossup_results` | Final totals per variant and goal | Permanent |

Events carry both keys because a signed-in visitor can be in a visitor test and an account test at once. An event needed by several tests is kept until the last one finishes.

## 8. Results

Every report shows, for each variant and goal: people, conversions, rate, difference with a 95% Newcombe interval, the odds that B is better, and the expected loss from choosing the leader if it is actually worse.

```text
pricing-card v1 · signup.completed · finished

                 A        B
People         4,218    4,194
Signups          178      210
Rate           4.22%    5.01%

Difference     +0.79 points (95% interval −0.11 to +1.69)
Odds B is better     96%
Suggested: B
```

- A test finishes after `minDays` in whole weeks, once its target number of people is met or `maxDays` passes, and all windows have closed.
- **A suggestion appears only on a finished test with odds of at least 95%.** It is one plain line, configurable, with no colour or badge. Otherwise the line is absent and the numbers stand alone.
- The same field is in `--json` as `suggestion: "A" | "B" | null`, with `odds` always present.
- No suggestion if the A/B split is implausible (exact binomial, 0.001), renders and enrolments disagree between variants, or units were seen in both.
- Before finishing, the report says "still running" and how many days remain.
- `init` and `split` estimate what the test can detect from the baseline and traffic given. If that is poor, they name a goal earlier in the journey that would answer sooner.

What the 95% bar does, simulated with 3,000 people in total:

| Baseline rate | B truly 20% better: B suggested | No real difference: B suggested |
|---|---:|---:|
| 5% | 33% | 5% |
| 20% | 84% | 5% |
| 50% | Almost always | 5% |

The dashboard mounts on a route the host chooses, behind the host's own `authorize`. It shows a list, a detail page with a daily chart and a table, and a "Stop measuring" action. The CLI, dashboard and JSON use the same function.

## 9. Commands

| Command | Does |
|---|---|
| `init` | Detect the setup, show a diff, apply it. `--yes`, `--dry-run`, `--cwd` |
| `split <file>` | Create both variants and the wrapper |
| `generate --watch` | Keep wrappers current |
| `check` | CI validation |
| `list` | Tests in the code, without a database |
| `report [id]` | Results |
| `promote <id> <A\|B>` | Restore one ordinary file on a clean working tree. Undo itself if type checks fail |
| `prune` | Save finished results and delete individual rows |
| `doctor` | Diagnose setup, schema, caching and overdue deletion |
| `uninstall` | Remove integration code. Lists tables but never drops them |

Every command supports `--json`, runs without prompts when given `--yes`, uses meaningful exit codes, and pairs each error with the command or edit that fixes it.

For coding agents, ship `llms.txt`, a short `AGENTS.md` section that `init` offers to add, and a README whose first screen is a complete working setup.

## 10. Release tests

| ID | Scenario | Passes when |
|---|---|---|
| F1 | Split and promote default, named, kebab-case and page files | Original imports compile throughout and only one ordinary file remains |
| F2 | Edited wrapper, missing variant, hand-written target | No source is lost and the message gives the fix |
| F3 | Clean checkout, monorepo, Windows paths, both bundlers | Output is byte-identical and builds |
| F4 | `?variant=B` in development and in production | Forces B and records nothing in development, has no effect in production |
| R1 | First visit, refresh, navigation, second pod | Same variant, no hydration warning, no shared cached response |
| R2 | Prefetch, Strict Mode, two tabs, remount | One enrolment, none from prefetch |
| R3 | Cache Components on, `'use cache'` parent | First builds, second is reported by `check` |
| D1 | One dataset through every adapter and dialect | Identical results |
| D2 | Retries, goal before enrolment arrives, concurrent writes | One conversion |
| D3 | Database down | Pages and signup work, loss is counted |
| P1 | Opt-out, `consent` false, forged browser goal | No cookie or rows where prohibited, no server goal recorded |
| P2 | Test finishes and `prune` runs | Result unchanged, individual rows gone |
| S1 | Worked example, empty variant, zero baseline, skewed split | Matches §8, handles undefined values, withholds the suggestion |
| S2 | Early strong result | No suggestion before the test finishes |
| X1 | Network blocked except the database | Everything works |

**Budgets, to be measured before being claimed:** 5 KiB gzip in the browser, 5 ms p95 to choose a variant, reports under two seconds on 100,000 enrolments.

## 11. Later

Static prerendered variants, Vite and other React frameworks, more than two versions, traffic ramps, revenue reporting, sequential testing, runtime kill switch.
