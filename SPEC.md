# SplitKit \| Product and engineering specification

**Draft 0\.1 · 22 December 2026 · Proposed open\-source TypeScript library**

SplitKit is a working name\. Package names, imports, routes and commands below define the intended interface\. No package availability is assumed\.

## 1\. The promise

Rename a component, duplicate it and ship both versions through the normal pull request process\. The application keeps its existing imports\. A developer can see which version a visitor received, connect it to a business outcome and remove the experiment without leaving conditional logic behind\.

**One line per business outcome, zero edits at component call sites\.** One\-time setup connects the host application’s identity, consent, storage and admin permissions\. A team that already records `signup.completed` should be able to reuse it across experiments without adding tracking calls\.

The primary user is a small product team running Next\.js with its own database\. All runtime code, assets, data and reports stay in the application’s infrastructure\. No account, external scripts, telemetry, mandatory worker, hosted control plane or licence check\. The application must keep serving pages when analytics is unavailable\.

### Release boundaries

|Milestone                |What a developer can do                                                                                         |Exit gate                                                                                                       |
|-------------------------|----------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------|
|M0 · Prove the convention|Split a component in a fixture app, force A or B, restore one file                                              |Clean checkout passes type checking, development reload and production builds under both supported Next bundlers|
|M1 · Private beta        |Run a 50/50 component test on a dynamic Next route with local SQLite, verified goals and an authenticated report|Complete the worked example end to end, including duplicate delivery and database failure                       |
|M2 · 1.0                 |Use Prisma, Drizzle or direct PostgreSQL, test page bodies, review credible results, export and promote         |All release tests in §10 pass, including database parity and two-replica deployment                             |
|M3 · Extensions          |Add React/Vite, static delivery, multi-arm tests, richer diagnostics and team workflows                         |Each extension ships behind its own documented compatibility and measurement tests                              |

Requirements below target 1\.0 unless marked otherwise\. Start with Next\.js App Router, React, TypeScript, Node runtime and one app per configuration\. Native mobile, visual page editing, session replay and general\-purpose product analytics are out of scope\.

## 2\. First run and daily workflow

### Install once

```sh
npm install splitkit
npx splitkit init
```

The CLI detects the package manager, app root, source directory, TypeScript configuration, existing proxy, ORM and database dialect\. Present a file diff and commands before applying anything\. Support non\-interactive options, monorepo `--cwd`, dry run and idempotent reruns\. If both ORMs exist, require an explicit choice\. Never create a competing database client silently\.

The installer wires a generator before dev, build and type checking, a development watcher, a same\-origin collection route and a server\-only integration file\. Compose with existing scripts and proxy logic\. If safe composition is ambiguous, print the exact patch required\. Offer a dashboard route that denies access until wired to host authorisation\. No production database access during installation or build\.

### Run a test

|Before                          |While running                                                        |After promoting B             |
|--------------------------------|---------------------------------------------------------------------|------------------------------|
|`src/components/PricingCard.tsx`|`PricingCard_A.tsx`, `PricingCard_B.tsx`, generated `PricingCard.tsx`|`PricingCard.tsx` containing B|

```tsx
import PricingCard from '@/components/PricingCard'

<PricingCard plan={plan} />
```

The developer may rename and copy files manually or run `npx splitkit split src/components/PricingCard.tsx --goal signup.completed`\. The latter also creates a sidecar\. Without a goal, start in descriptive mode and show exposures\. Never infer that a click means a successful signup\. Offer a project\-wide default goal for teams with one primary outcome\.

### Connect a goal once

```ts
// Server action, after the account transaction commits
await track('signup.completed', { eventId: signupEventId })
```

The request\-bound helper resolves the current participant and consent\. The event ID is a stable opaque ID for that business operation, reused on retries\. Allow an ID\-free shorthand for one\-off binary goals where repeat delivery cannot change the converted\-user count\. Require IDs for money and event counts\. Never roll back signup on analytics failure\.

```tsx
<button data-ab-goal="trial.clicked">Start trial</button>
```

The browser collector accepts only explicitly public goals\. The server alone can record verified goals such as `signup.completed` and `order.paid`\. Expose distinct client and server imports\. Generate a typed goal union from the project’s registry\.

### Optional experiment contract

```ts
// PricingCard.ab.ts
import { defineExperiment } from 'splitkit'

export default defineExperiment({
  id: 'pricing-card',
  version: 1,
  hypothesis: 'Showing the annual saving increases completed signups.',
  owner: 'growth',
  goal: 'signup.completed',
  windowDays: 7,
  unit: 'visitor',
  allocation: { A: 50, B: 50 },
  plan: { participants: 20000, minDays: 14, maxDays: 42 }
})
```

Use a typed, serialisable configuration\. Validate against the goal registry and discovered files at build time\. Defaults are an app\-relative path ID, version 1, visitor unit, seven days, equal allocation and descriptive reporting\. The sample plan above illustrates syntax\. The planner must calculate a suitable target for the team’s actual baseline and minimum worthwhile effect\.

## 3\. File discovery and build contract

1. Scan configured source roots for sibling `<Name>_A.tsx` and `<Name>_B.tsx` pairs\. Include `page_A.tsx` and `page_B.tsx` under App Router\. Ignore dependencies, output directories, tests, stories and generated files\. Support explicit opt\-outs\. Unrelated single suffixed files generate no experiments\. A missing arm of a registered experiment fails CI with repair instructions\.
2. Emit a real sibling `<Name>.tsx` with static imports, a generated ownership header and a checksum\. Emit a deterministic manifest with stable ID, version, paths, variants, goal, render mode and hashes\. Use normal module resolution\. Avoid a dependency on bundler internals\.
3. **Commit generated wrappers and the manifest in 1\.0\.** This keeps fresh clones, IDEs, Docker and CI consistent\. Never blanket\-ignore unsuffixed source files\. A clean checkout must work before the watcher starts\. Regeneration produces no timestamps or machine\-specific paths\. CI runs `splitkit check` to detect stale output\.
4. Write atomically\. Refuse collisions, symlink escapes, duplicate IDs, case\-only conflicts and edits to generated contents\. Debounce temporary missing files during renames\. Never delete an orphan automatically\. Print the file, reason and safe recovery command\.
5. Require compatible default React component exports and equivalent public prop types\. Check both directions with TypeScript and preserve the original calling convention\. Reject unsupported generics, refs, mixed client/server pairs and named exports with actionable errors\. Allow an explicit hand\-written wrapper as an escape hatch\.
6. Generate a server selector for Server Components and a synchronous client wrapper reading a server\-seeded provider for client pairs\. No server imports or database configuration in client bundles\. Load only the chosen client chunk where practical and measure actual bundle output\. Splitting component code does not make it secret\.
7. For App Router pages, keep the canonical `page.tsx` as the route entry\. Split the default page body only\. Preserve shared metadata, static params and route configuration in that entry through a CLI\-assisted extraction\. Reject conflicting variant exports\. Leave layouts, handlers and special files alone\. [Next\.js project structure](https://nextjs.org/docs/app/getting-started/project-structure)

**Version discipline\.** Pin a logical ID before moving files\. Changing unit, primary goal, attribution window, eligibility or allocation requires a new version\. Surface direct variant edits in CI and require an explicit decision to retain a version for a cosmetic fix\. Record commit and manifest hash\. Shared dependency changes cannot always be detected\. Store immutable historical definitions on first registration and reject conflicting deployments for the same version\.

## 4\. Runtime and rendering

|Component        |Responsibility                                                                 |
|-----------------|-------------------------------------------------------------------------------|
|Core             |Pure validation, bucketing, attribution rules and statistical functions        |
|Generator and CLI|Discovery, typed wrappers, manifest, migrations, diagnostics and promotion     |
|Next integration |Request identity, server selection, client seed, route handlers and admin pages|
|Browser collector|Activation, visible impressions, allowed goals, batching and preview indicator |
|Storage adapters |Idempotent writes, reports, retention and schema checks                        |
|Dashboard        |Host-authenticated React views using the same reporting API as CLI and exports |

### Request path

1. Resolve environment, exclusions and the host’s consent decision before creating analytics identifiers\. If tracking is unavailable, serve A without collection by default\. Allow a host\-defined eligible signed\-in population\. Apply the same rule to both arms\.
2. Use a random first\-party visitor ID or an opaque host\-provided account ID\. For visitor tests keep the original visitor unit after login\. Account tests enrol only authenticated users\. Do not mix units in the same version\. The host can issue an opaque attribution reference at checkout for asynchronous payment callbacks\.
3. On the first eligible request, the Next proxy sets the response cookie and forwards the same identity upstream for that render\. Replace any incoming internal identity header\. Keep the cookie HttpOnly, SameSite=Lax, Secure in production and scoped to the host\. Pass only needed decisions or opaque tokens to the browser\. [Next\.js proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)
4. Hash a length\-delimited tuple of project, environment, experiment ID, version and unit ID using a pinned portable implementation\. Map its unsigned first 32 bits to `[0,1)` by dividing by 2³²\. Select A below 0\.5 and B otherwise\. Publish cross\-runtime fixtures\. No database lookup, random choice on rerender or per\-experiment cookie\.
5. Render one variant\. Hydrate from that same decision\. Never share personalised HTML or React Server Component payloads between visitors via a shared cache\. Use request\-scoped memoisation\. An expired or missing identity must not produce a mid\-hydration flip\.
6. Keep static routes static by default\. Require explicit opt\-in to dynamic rendering\. Where Cache Components are enabled, isolate runtime reads behind Suspense and test the fallback\. Report incompatible static exports in `doctor`\. [Next\.js cookies and caching](https://nextjs.org/docs/app/api-reference/functions/cookies)

A global environment switch forces A and suppresses new collection\. A versioned config switch can freeze a specific winner\. For storage failures keep the deterministic selection, bound collection time and expose dropped\-event diagnostics\. A broken variant is an application error\. Use host error boundaries and a kill switch, and flag affected runs\.

## 5\. Measurement and attribution

**Separate assignment, enrolment and visibility\.** Choosing B during prefetch generates no analytics\. Enrol a participant once when the shared experiment boundary commits on an active page\. Mount the marker independently of variant content, including when a variant returns null\. This is the primary denominator\. Display a separate visible\-impression metric for an explicit common DOM anchor observed at least 50% in view for 1,000 continuous milliseconds while the document is visible\. Reset the timer on exit\. Never insert an extra layout element into an arbitrary component\. Without a usable anchor show “Unavailable”\.

This design compares the same entry condition across both arms\. Filtering to people who saw a larger button or scrolled further can bias results\. For an experiment below the fold, allow a shared upstream eligibility marker chosen before assignment\. Browser\-disabled visits and failed hydration can still be missed\. Report the limitation and compare available delivery diagnostics by arm\.

|Signal            |Producer                                   |Counting rule                                                              |
|------------------|-------------------------------------------|---------------------------------------------------------------------------|
|Enrolment         |Common boundary                            |First activation per experiment version and unit                           |
|Visible impression|Optional shared anchor                     |First qualifying impression per enrolled unit                              |
|Click             |Opt-in delegated listener or data attribute|Unique enrolled clickers, with raw counts secondary                        |
|Verified goal     |Server action, route or trusted job        |First qualifying completion per unit for conversion rate                   |
|Payment or refund |Server only                                |Distinct operation IDs, signed integer minor units, separate ISO currencies|

### Collection protocol

- `POST /api/splitkit/events` accepts a schema\-versioned batch of up to 20 events and 32 KiB\. Each contains an event ID, event kind, server\-issued experiment context or request reference, timestamp and allowlisted goal where applicable\. The server verifies context, consent, environment and event permissions\. Ignore claimed browser identity, prices and arbitrary variant labels\.
- Flush enrolment promptly, batch secondary events and use a small keepalive request or beacon when the page becomes hidden\. Retry transient errors with the same IDs and bounded backoff\. No persistent browser queue by default\. Deduplicate in storage even across tabs, retries and repeated React effects\. [React Strict Mode](https://react.dev/reference/react/StrictMode)
- Return 202 after durable acceptance, including duplicates\. Reject malformed, disallowed, oversized and throttled requests with 400, 403, 413 and 429 respectively\. Return 503 on store failure\. Expose a typed result for server calls\. An optional host outbox can provide reliable payment delivery without a mandatory queue\.
- Use UTC and server timestamps for verified outcomes\. Validate activation times against the server\-issued context and bound tolerated clock skew\. Keep occurrence and receipt times separately\. Retain unmatched outcomes for late enrolment delivery\. Recompute during a documented 24\-hour lateness allowance and flag later corrections\.

### Attribution examples

Join on project, environment and participant within each version\. Count a matching outcome if `enrolled_at <= occurred_at < enrolled_at + window`\. Never extend the window on refresh\. The same signup may inform two concurrent tests\. Never add their attributed revenue together as company revenue\.

|Example with a seven-day window                                                           |Expected result              |
|------------------------------------------------------------------------------------------|-----------------------------|
|Signup before first enrolment                                                             |Excluded                     |
|Signup 30 seconds later, enrolment batch arrives last                                     |Included after reconciliation|
|Two signups by one visitor                                                                |One converted participant    |
|Payment retried with same operation ID                                                    |One payment                  |
|Signup exactly seven days after enrolment                                                 |Excluded                     |
|Visitor logs in on another device without an attribution reference                        |Unattributed in visitor mode |
|Experiment stops enrolling on Wednesday, existing participant buys on Friday within window|Included                     |

## 6\. Storage and first\-class ORM support

**Reuse the application’s connection pool, schema conventions and migration pipeline\.** Each adapter is an optional import\. Installing Drizzle support must not pull Prisma into the project or vice versa\. A raw SQL implementation and shared contract tests define parity\.

|Adapter     |1.0 target                                               |Setup                                                                     |
|------------|---------------------------------------------------------|--------------------------------------------------------------------------|
|Local SQLite|Development and persistent single-instance Node hosts    |Explicit writable path, versioned SQL migrations, lock timeout and backups|
|PostgreSQL  |Multi-instance and serverless apps with a compatible pool|Host-provided pool, parameterised SQL, versioned migrations               |
|Prisma      |PostgreSQL and SQLite                                    |Generated models with mapped table names, existing Prisma Client          |
|Drizzle     |PostgreSQL and SQLite                                    |Dialect-specific schema exports, existing typed Drizzle instance          |
|Memory      |Tests and demos                                          |Resettable fixture store, production startup refused                      |
|Custom      |Host-managed infrastructure                              |Public adapter contract and conformance suite                             |

### Prisma path

```ts
// splitkit.server.ts
import 'server-only'
import { defineServer } from 'splitkit/next/server'
import { prismaAdapter } from 'splitkit/prisma'
import { prisma } from '@/lib/prisma'
import { canManageExperiments, getConsent } from '@/lib/access'

export const { track, collect, report } = defineServer({
  storage: prismaAdapter(prisma),
  consent: getConsent,
  authorize: canManageExperiments
})
```

1. Run `npx splitkit init --adapter prisma`\. Inspect the configured schema location and datasource\. Emit a dedicated model file for a configured multi\-file schema or a reviewable patch for a single schema\. Detect collisions with model names and mapped tables\. Preserve generator, client output and datasource\.
2. Run `npx prisma migrate dev --name add_splitkit` against development, review the SQL, then explicitly run `npx prisma generate`\. Commit the schema and migration\. Use the host’s normal build step to generate its client\.
3. Apply reviewed production migrations with `npx prisma migrate deploy` in the release pipeline\. Never run development migrations from a request, dev watcher or package installation\. Support existing custom client import paths and transaction\-scoped writes\.

[Prisma schema location](https://www.prisma.io/docs/orm/prisma-schema/overview/location) · [Prisma migration workflows](https://www.prisma.io/docs/orm/prisma-migrate/workflows/development-and-production)

### Drizzle path

```ts
// Alternative storage configuration in splitkit.server.ts
import { drizzleAdapter } from 'splitkit/drizzle/postgres'
import { db } from '@/db'
import * as tables from '@/db/schema/splitkit'

const storage = drizzleAdapter(db, { tables })
```

1. Run `npx splitkit init --adapter drizzle --dialect postgres`\. Emit a typed schema using the selected dialect, including keys and indexes\. For SQLite use `--dialect sqlite` and `splitkit/drizzle/sqlite`\. Keep the schema file free of runtime database imports\.
2. Ensure the host’s Drizzle Kit schema entry or glob includes the generated tables\. Offer a diff for any required re\-export\. Detect duplicate definitions\. Respect the project’s config path and migration directory\.
3. Run `npx drizzle-kit generate`, inspect SQL and commit the migration and snapshots\. Apply using `npx drizzle-kit migrate` or the host’s existing runner\. Never require production schema push\. [Drizzle Kit generation and migration](https://orm.drizzle.team/docs/drizzle-kit-generate)

### Logical data model

All records are scoped to project and environment\. Use UTC instants, platform\-safe 64\-bit money handling and opaque participant keys\. Use the same logical constraints in each dialect\.

|Table        |Required fields beyond scope                                                                         |Constraints and access patterns                                                |
|-------------|-----------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------|
|sk_runs      |run_id, experiment_id, version, definition, manifest_hash, commit, status, started_at, closed_at     |Unique experiment ID and version within scope. Immutable analysis definition   |
|sk_enrolments|run_id, unit_key, variant, enrolled_at, visible_at                                                   |Unique run and unit. Index run, variant, enrolment time and reverse unit lookup|
|sk_events    |event_id, unit_key, kind, goal, occurred_at, received_at, amount_minor, currency, optional source_run|Unique source and event ID within scope. Index unit, goal, occurrence time     |
|sk_audit     |action_id, run_id, actor_key, action, occurred_at, detail                                            |Append-only lifecycle changes. Index run and time                              |

The participant key includes identity namespace\. Use transaction\-safe insert\-on\-conflict semantics\. Keep the first assignment and flag conflicting arms\. Never increment a counter on every retry\. Deduplicate enrolments before joining to events, aggregate binary outcomes per participant and aggregate payments separately to avoid join multiplication\.

The storage contract exposes `registerRun`, `enrolOnce`, `recordBatch`, `getReport`, `listRuns`, `transitionRun`, `eraseParticipant`, `prune` and `health`\. Require pagination, bounded date ranges, parameterised queries and a schema version check\. Document tested driver versions per dialect\. Never fall back silently to memory on missing tables\. Provide a dry\-run migration diff for each upgrade, including table\-prefix overrides\.

## 7\. The embedded dashboard

Mount at a host\-selected path such as `/admin/experiments`\. Reuse the host’s layout and authentication\. Also expose headless report functions, typed JSON and a CLI report for developers who do not want a UI\.

**Overview\.** Search by name, owner or Git commit\. Show status, age, primary goal, enrolled participants, mature participants, observed difference, allocation health and earliest valid readout\. Put instrumentation failures above performance rankings\.

**Detail\.** Show the hypothesis and a side\-by\-side preview link, the primary outcome, daily enrolment and conversion trends, confidence interval, sample progress, cohort maturity, goal source, exclusions, deployment history and export\. Display raw counts beside rates\. Use keyboard\-accessible controls, text status labels and tabular alternatives to charts\. Keep filtering exploratory and preserve the original primary analysis\.

### Worked report · PricingCard v1

Illustrative closed cohort using the earlier example\. Assume all windows have matured\. These numbers demonstrate reporting independently of the sample plan in §2\.

|Signup outcome       |A · control|B · challenger|
|---------------------|----------:|-------------:|
|Enrolled participants|4,218      |4,194         |
|Verified signups     |178        |210           |
|Conversion rate      |4.22%      |5.01%         |

**B gained 0\.79 percentage points, or 18\.7% relative\.** The approximate 95% Newcombe interval for B minus A is **−0\.11 to \+1\.69 percentage points**\. The data are compatible with a small loss as well as a useful improvement\. Display **Inconclusive**\. Never colour B as a winner solely because its point estimate is higher\.

### Decision rules

- Primary metric in 1\.0 is a binary conversion rate\. Divide distinct converted units by enrolled units in the same cohort\. Show relative lift as `(B − A) / A` and suppress it when A is zero\. Show no estimate for an empty arm\. Report revenue per enrolled unit and clicks descriptively\.
- Before a confirmatory run, lock one goal, unit, window, minimum worthwhile effect, sample target and timing\. Offer a two\-proportion power calculator using baseline, absolute effect, two\-sided 5% significance and 80% default power\. Show estimated duration from eligible traffic plus follow\-up\. Warn when the test is unlikely to finish\.
- Close enrolment at the first UTC daily cut meeting minimum days and total target, or the maximum duration\. Include the whole cut\. Wait for all windows and the lateness allowance\. Until then show progress and clearly label observed effects provisional\. If the target was missed, mark underpowered\. Unplanned tests remain descriptive\.
- At the planned readout compute a two\-sided 95% Newcombe interval for the difference using independent Wilson intervals without continuity correction\. Validate against an independent implementation\. If the interval overlaps zero, report inconclusive\. Otherwise show direction and whether the interval clears the practical threshold\. Never auto\-deploy\.
- Flag an unexpected allocation split using a two\-sided exact binomial diagnostic at the planned analysis with a proposed threshold of 0\.001\. Block recommendations on unresolved imbalance, conflicting assignments, known collection outages or incompatible versions\. Treat ongoing checks as diagnostics\. Secondary goals, segments and repeated looks carry no winner badge\.
- CSV and JSON exports include version, cohort dates, goal, units, window, counts, method and warnings\. Default to aggregates\. Keep exports consistent with the dashboard and neutralise spreadsheet formulas in text fields\.

## 8\. Operate, debug and remove

|Command                                          |Contract                                                                                                 |
|-------------------------------------------------|---------------------------------------------------------------------------------------------------------|
|`splitkit doctor`                                |Check setup, route conflicts, adapter readiness, cache mode, permissions and schema drift. Redact secrets|
|`splitkit generate --watch`                      |Maintain wrappers and manifest during edits without restart loops                                        |
|`splitkit check`                                 |Fail CI on stale wrappers, invalid types, changed definitions and unsafe collisions                      |
|`splitkit list`                                  |List IDs, paths, variants, owners, goals and versions without a database                                 |
|`splitkit report pricing-card --version 1 --json`|Return the same scoped analysis as the dashboard                                                         |
|`splitkit promote pricing-card B --dry-run`      |Print proposed edits, history impact, references and validation steps                                    |
|`splitkit promote pricing-card B`                |Apply reviewed changes locally on a clean working tree. Never push, merge or deploy                      |
|`splitkit prune --dry-run`                       |Estimate retention deletes and warn about incomplete cohorts                                             |

**Preview\.** A development toolbar switches variants, shows assignment reason and lists locally observed events\. A production preview requires host authorisation and an expiring override\. A public query string alone cannot force a variant\. Preview traffic is excluded from all measurement\. Expose a Playwright helper to exercise each arm and a test\-only identity provider\.

**Lifecycle\.** Draft → running → follow\-up → complete → archived\. An emergency stop records a reason and suppresses recommendations if it truncates the plan\. A release hook reconciles deployed manifests, leaving historical reports readable and continuing to accept eligible delayed outcomes\. Never archive on a local checkout, branch preview or transient missing file\. During rolling releases isolate incompatible versions and avoid enrolling the same unit into overlapping replacement runs\.

**Promotion\.** Verify checksums and a clean Git state\. Refuse external imports of variant files until repaired\. Replace the wrapper with the selected source, preserve shared page exports, remove only owned experiment files and update the manifest\. Run type checks and configured tests\. Restore the original files on failure\. A subsequent deployment closes enrolment\. Manual promotion follows the same validation\. Git revert restores source without erasing history\.

## 9\. Privacy, reliability and performance

- Require host\-supplied consent and role checks\. Default to no collection on unknown consent\. On withdrawal stop collection, clear the local identifier and pending queue, and expose an erasure hook\. Support retention by environment, with a proposed 90\-day raw\-data default\. Refuse a retention setting too short for the analysis plan\. Preserve permitted aggregate snapshots with deletion and expiry notes\.
- Never store raw email, form values, DOM text, IP addresses, full URLs, access tokens or payment details\. Avoid cross\-site identifiers and fingerprinting\. Allowlist coarse dimensions\. Treat participant keys as pseudonymous\. Document data flows and leave jurisdiction\-specific consent decisions to the host\.
- Enforce read, export and manage permissions server\-side on every route, including direct API calls\. Verify origins, constrain payloads, rate\-limit ingestion and protect state\-changing admin actions\. Treat browser events as untrusted\. Keep development, CI, preview, staging and production separate\.
- Log aggregate counters for accepted, dropped, duplicate, delayed, rejected and unmatched events\. Expose health checks without participant data\. Alert through optional host callbacks\. Do not send diagnostics off\-site by default\.
- Proposed performance budgets for the reference app are ≤5 KiB gzip added browser runtime for basic collection, zero analytics database reads in the render path and ≤5 ms p95 added warm server selection time\. Keep dashboard code off public routes\. Publish fixture, hardware, sample size and measured results before claiming budgets\.
- Benchmark reports on 100,000 enrolments and one million events\. Target p95 under two seconds on a documented PostgreSQL fixture\. Inspect query plans\. Add daily summaries only after measuring\. Never sum daily unique counts as lifetime unique participants\.

## 10\. Release acceptance tests

|ID  |Scenario                                                                          |Pass condition                                                                                         |
|----|----------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------|
|DX01|Split and promote an existing typed component                                     |Original imports compile, props remain checked, B becomes an ordinary component and the report survives|
|DX02|Handwritten target exists, wrapper was edited or a variant is missing             |No source loss. CI points to the exact conflict and repair                                             |
|DX03|Clean checkout, dev rename, Windows paths, monorepo and production build          |Deterministic output under supported Webpack and Turbopack configurations                              |
|DX04|Page with metadata and client component nested under a server page                |Shared exports preserved, no hydration warnings, no server secrets in client output                    |
|RT01|First request, refresh, navigation, second replica and forced preview             |Sticky normal assignment, preview excluded, no cross-user cached response                              |
|RT02|Prefetch, abandoned navigation, Strict Mode, multiple tabs and remounts           |Zero prefetch enrolments, one enrolment per activated participant and version                          |
|RT03|B renders nothing, anchor is hidden or visitor scrolls rapidly                    |Enrolment retained, visible impression absent, no layout change                                        |
|DB01|Same seeded dataset through direct SQL, Prisma and Drizzle on both target dialects|Identical counts, monetary totals, bounds and UTC window behaviour                                     |
|DB02|Simultaneous retries, out-of-order signup, refund and duplicate operation         |One enrolment and one monetary operation per ID. Late join correct                                     |
|DB03|Fresh install, previous release upgrade, missing migration and database outage    |No unrelated schema edits, explicit diagnostics, app and signup still work                             |
|ST01|Worked report, empty arm, zero baseline and severely imbalanced fixture           |Reproduce §7 to displayed precision, handle undefined values, block invalid recommendations            |
|ST02|Early positive result, missed sample target and immature cohort                   |No premature winner. Final report waits for the full window                                            |
|PR01|Unknown consent, withdrawal, unauthorised export and forged browser purchase      |No prohibited collection, access or verified conversion                                                |
|OP01|Promotion test fails or older deploy serves traffic during rollout                |Source restored on failure. Historical versions remain distinct                                        |
|OP02|Network egress disabled except host database                                      |Installation from cached dependencies, experiment, dashboard, export and removal all work              |

### First engineering slice

Build a fixture with one pricing card and a fake signup action\. Generate the wrapper, select deterministically, enrol through the browser, record one verified goal in SQLite and render two counts\. Run the fixture with a fresh browser, a returning browser and a deliberately failed database\. Then implement the shared adapter suite before adding either ORM\. This validates the most consequential assumptions before investing in dashboard polish\.

## 11\. Extensions worth building

|Priority|Feature                                                                               |Guardrail or design requirement                                                                     |
|--------|--------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------|
|First   |IDE action to split, preview and promote a component                                  |Reuse the CLI implementation and its source checks                                                  |
|First   |Pull request summary with screenshots, prop changes, sample estimate and preview links|Capture both arms locally in Playwright. Exclude synthetic visits                                   |
|First   |A/A calibration mode and event inspector                                              |Show missing events, assignment imbalance and duplicate causes before launching a real test         |
|First   |Runtime pause, resume and emergency rollback                                          |Host-owned settings with bounded cache staleness and an audit log. No remote dependency             |
|First   |Traffic ramp and holdouts                                                             |Separate stable eligibility bucket from arm assignment. Existing participants never switch arms     |
|Next    |React/Vite plugin, SPA provider and static Next mode                                  |Document first-paint trade-offs. Provide an SSR seed where available                                |
|Next    |Automatic clicks, time visible, scroll depth, form submit and destination patterns    |Opt in per metric. Capture semantic labels only. Separate behavioural signals from business outcomes|
|Next    |A/B/C, weighted allocations and audience rules                                        |Version changes, pre-treatment targeting, multiplicity correction and adequate per-arm sample sizes |
|Next    |Mutually exclusive experiment groups and account randomisation                        |Prevent overlapping treatments and analyse at the randomisation unit                                |
|Next    |Funnels, guardrail metrics, device breakdown and revenue distributions                |Mark exploratory results. Account for repeat buyers and refunds                                     |
|Next    |MySQL, remote SQLite-compatible drivers and analytics warehouse export                |Ship only after dialect-specific concurrency and migration tests                                    |
|Later   |Sequential monitoring and automatic sample-size planning from historical traffic      |Use a validated sequential method before enabling early stopping                                    |
|Later   |Optional Git provider integration to open a winner PR                                 |Explicit authorised action, reviewable diff, no automatic merge                                     |
|Later   |Host webhooks, local scheduled summaries and stale-experiment reminders               |Opt-in destinations, aggregate payloads and idempotent delivery                                     |

**Release principle\.** A team should be able to delete SplitKit after promoting its last experiment and keep ordinary React components, readable data and a functioning application\. Provide an uninstall dry run that identifies remaining experiments, removes only owned integration code and leaves database deletion to a separate, explicit host migration\.
