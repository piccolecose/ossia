# Fixing problems

Start with `npx ossia doctor`. It checks each part of the setup.

## Everyone sees A

- You're looking at a crawler or an automated browser. ossia ignores these.
- You opted out earlier. Delete the `ossia` cookie.
- A Client Component imports the tested one. Add [`<ossia.Provider>`](components.md#client-components).
- `proxy.ts` doesn't run for this page. Check its `matcher`.

## `proxy.ts did not run for /api/ossia`

The `matcher` leaves out API routes. This one covers pages and API routes, but not static files:

```ts
export const config = { matcher: ['/', '/((?!_next/|.*\\..*).*)'] }
```

## The report is empty

- The migration hasn't run on this database.
- `DATABASE_URL` points somewhere else.
- Nobody has seen the component since you deployed. Visits with `?variant=B` don't count.

## A goal stays at zero

- `track` runs outside a request, such as in a webhook or a job. Pass [`visitor` or `account`](goals.md#from-a-webhook).
- The test uses `"unit": "account"`, but nothing says who is signed in. Set [`account`](goals.md#testing-accounts-instead-of-visitors) in `proxy.ts`.
- The goal happens before the person sees the component. Only later ones count.

## The original file has a merge conflict

Someone changed `Hero.tsx` on another branch while you were testing it. Copy their change into both variants, then run `npx ossia generate --force`.

## The build says a file is out of date

Run `npx ossia generate` and commit the result.

## Removing ossia

1. Promote a variant of each test: `npx ossia list`, then `npx ossia promote <test> A`.
2. Delete `ossia.json`, `ossia.server.ts`, `app/api/ossia` and any `track` calls.
3. Take `ossiaProxy` out of `proxy.ts`, and `withOssia` out of `next.config.ts`.
4. Drop the three `ossia_` tables and uninstall the package.
