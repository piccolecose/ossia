# Fixing problems

Start with `npx ossia doctor`. It checks each part of the setup.

## Everyone sees A

- You're looking at a crawler or an automated browser. ossia ignores these.
- You opted out earlier. Delete the `ossia` cookie.
- A Client Component imports the tested one. Add [`<ossia.Provider>`](components.md#client-components).
- `proxy.ts` doesn't run for this page. Check its `matcher`, and that your own function isn't exported. Next.js runs an exported function called `proxy` instead of the default export.

## `proxy.ts did not run for /api/ossia`

The `matcher` leaves out API routes. This one covers pages and API routes, but not static files:

```ts
export const config = { matcher: ['/', '/((?!_next/|.*\\..*).*)'] }
```

## The report is empty

- You're reading your development database. For your live site, use [`--url` or the results page](production.md#reading-the-results).
- The migration hasn't run on this database.
- ossia has its own user, but `OSSIA_DATABASE_URL` isn't set where the app runs. The server log says so.
- Nobody has seen the component since you deployed. Visits with `?ossia=B` don't count.

## `report --url` doesn't accept the token

- `OSSIA_TOKEN` differs between your computer and the server, or the app hasn't restarted since you set it.
- The address is wrong. Include a `basePath` if you have one: `--url https://example.com/shop`.

## A goal stays at zero

- `track` runs outside a request, such as in a webhook or a job. Pass [`visitor` or `account`](goals.md#from-a-webhook).
- The test uses `"unit": "account"`, but nothing says who is signed in. Set [`account`](goals.md#testing-accounts-instead-of-visitors) in `proxy.ts`.
- The goal comes from a click, but `ossia.json` declares it as `"server"`. Change it to `"browser"`.
- The goal happens before the person sees the component. Only later ones count.

## The original file has a merge conflict

Someone changed `Hero.tsx` on another branch while you were testing it. Copy their change into both variants, then run `npx ossia generate --force`.

## The build says a file is out of date

Run `npx ossia generate` and commit the result.

## Jest says `Cannot use import statement outside a module`

ossia is published as ES modules only, and Jest runs CommonJS unless told otherwise. Let it transform ossia. With pnpm, the package sits deeper in `node_modules`, so allow both paths:

```js
transformIgnorePatterns: ['node_modules/(?!(?:\\.pnpm/[^/]+/node_modules/)?ossia/)']
```

`next/jest` replaces this setting with its own, so set it on the config that `createJestConfig` returns. Vitest needs nothing.

## Removing ossia

1. Promote a variant of each test: `npx ossia list`, then `npx ossia promote <test> A`.
2. Delete `ossia.json`, `ossia.server.ts`, `app/api/ossia` and `app/ossia`.
3. Remove any `track`, `<ossia.Provider>` and `<OssiaGoals />`. Your type checker will find them.
4. Take `ossiaProxy` out of `proxy.ts`, and `withOssia` out of `next.config.ts`.
5. Take the ossia tables out of your Drizzle or Prisma schema and create a migration, or drop them yourself. If ossia has its own user, drop that and its schema.
6. Uninstall the package.
