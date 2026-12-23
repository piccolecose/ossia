# Getting started

You need Next.js 16 with the App Router (and `proxy.ts`, not the older `middleware.ts`), Node.js 22.13 or later, and a PostgreSQL, MySQL or SQLite database.

## 1. Set up

```sh
npm install ossia
npx ossia init
```

`init` lists its changes and asks before making them:

| File | Purpose |
| --- | --- |
| `ossia.json` | Your goals and tests |
| `src/ossia.server.ts` | Connects ossia to your database |
| `src/proxy.ts` | Gives each visitor an ID |
| `src/app/api/ossia/route.ts` | Receives events from the browser |
| `next.config.ts` | Keeps generated files up to date |
| Your database schema | Three tables |

It won't rewrite an existing `proxy.ts`. It prints the code to add instead.

Run the migration that `init` prints, then check everything:

```sh
npx ossia doctor
```

## 2. Start a test

```sh
npx ossia split src/components/Hero.tsx --goal signup
```

Edit `Hero_B.tsx`. To see it during development, add `?variant=B` to any address. Choosing a variant this way records nothing. Other visits during development are recorded in your development database, unless you set `OSSIA_OFF=1`.

You can also make `Hero_A.tsx` and `Hero_B.tsx` by hand. While `next dev` is running, ossia notices the pair and generates `Hero.tsx`.

## 3. Record the goal

Call `track` on the server, after the thing has really happened:

```ts
'use server'
import { track } from '@/ossia.server'

export async function signUp(form: FormData) {
  await createUser(form)
  await track('signup')
}
```

`track` never throws. [Other ways to record goals](goals.md) include clicks and webhooks.

## 4. Deploy

Commit everything, including the generated `Hero.tsx`. Run the migration in production before you deploy the code.

## 5. Read the results

```sh
DATABASE_URL=postgres://… npx ossia report
```

Or add a page to your app:

```tsx
// src/app/admin/tests/page.tsx
import { Dashboard } from 'ossia/dashboard'
import { ossia } from '@/ossia.server'

export default function Page() {
  return <Dashboard ossia={ossia} />
}
```

Nobody can see results until you say who may, in `ossia.server.ts`:

```ts
export const ossia = createOssia({
  config,
  database: fromDrizzle(db),
  authorize: async () => (await getUser())?.role === 'admin',
})
```

## 6. Keep the winner

```sh
npx ossia promote hero B
```

This puts B's code in `Hero.tsx`, deletes both variants, and runs your type checker. If that fails, it puts everything back. Add `--dry-run` to look first.

If you test the same component again, it starts as version 2 with its own results.
