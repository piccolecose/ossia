# Build plan

What to build is in [SPEC.md](./SPEC.md). This file covers order, ownership and the rules that keep the code small.

## Order

| Phase | Work | Done when |
|---|---|---|
| 0 · Base | Package, CI, lint, licence (MIT), Next fixture app, shared types | CI is green on an empty package and enforces every rule below |
| 1 · Slice | Split one component, assign, enrol, record a goal, report from the CLI, promote. PostgreSQL through Drizzle | F1 for a default export, F4, R1, R2 and P1 pass in a real browser |
| 2 · Contracts | Freeze the database interface, report format and manifest. Write the adapter test suite against PostgreSQL | The suite passes and fails correctly when the adapter is deliberately broken |
| 3 · Parallel | The packages below | Each passes its own gate |
| 4 · Real app | Install in a production Next app on Kubernetes, starting with an A/A test | An A/A test runs cleanly, then one real test completes |
| 5 · Release | Docs, budgets measured, privacy wording reviewed, deletion pass | All tests in §10 pass |

Phases 0 to 2 are done by one lead, in sequence. They hold the decisions everything else depends on, so splitting them up would produce competing designs.

## Phase 3 packages

| Package | Folder | Gate |
|---|---|---|
| MySQL and SQLite | `src/db` | D1, D2 |
| Prisma, plain drivers, Drizzle on MySQL and SQLite | `src/adapters` | D1 |
| Generator edge cases | `src/generate` | F1, F2, F3 |
| `init`, `doctor`, `uninstall` | `src/cli` | Snapshot runs on six sample projects |
| Dashboard | `src/dashboard` | Matches CLI output, keyboard and screen reader checks |

MySQL and SQLite land before the adapters that use them. The rest can run at the same time.

## Delegation

- Delegate only work with a failing test suite to satisfy. If the gate cannot be written, the design is not ready.
- One agent, one folder, one branch, one small pull request.
- A brief contains the goal, the folder, the contracts it may import, the gate, and what not to touch.
- Agents do not change shared types or add dependencies. They stop and ask.
- The lead reads every diff and rejects working code that is larger than it needs to be.

## Code rules, enforced in CI

- `dependencies` is empty. Development tools may be bundled where needed.
- Strict TypeScript, no `any`, no unused exports or files.
- `core` imports nothing from Next, React, Node or a database.
- The public API is a checked-in snapshot, so every change to it is visible in review.
- The browser bundle has a size limit.

## Code rules, enforced in review

- Plain functions over classes. No abstraction until there are two real uses.
- Comments explain why, never what.
- Tests describe behaviour a user would notice. No tests of mocks.
- Each phase ends by deleting whatever turned out to be unnecessary.

## Layout

```text
src/
  core/        assignment, statistics, types
  generate/    discovery, wrappers, manifest
  next/        proxy, select, provider, handler
  browser/     enrolment and public goals
  db/          SQL for each dialect
  adapters/    drizzle, prisma, pg, mysql, sqlite
  cli/
  dashboard/
fixtures/next-app/
```

## Open

- Privacy position for EU countries other than France, and for California.
- Final name. `tossup` is rejected and stays only as a placeholder until one is chosen.
