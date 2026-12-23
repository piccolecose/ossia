# Server API

`createOssia` returns everything below. `init` puts the call in `ossia.server.ts`.

```ts
export const ossia = createOssia({
  config,
  database: ownDatabase((url) => fromPg(postgres(url, { max: 3 }))),
  authorize: async () => (await getUser())?.role === 'admin',
  onError: (error) => logger.error(error),
})
```

`database` is [ossia's own connection](databases.md), or an adapter around yours. `authorize` decides who can see the dashboard and stop tests. Until you set it, they only work in development. `onError` receives anything that couldn't be recorded, and defaults to `console.error`.

| Method | Use it to |
| --- | --- |
| `track(goal, options?)` | Record a goal. Never throws |
| `visitor()` | Get a reference to the current visitor, for use in a webhook |
| `optOut()`, `optIn()` | Stop or resume measuring the current visitor, from a Server Action |
| `forget({ account })` | Delete everything held about an account |
| `reports({ id?, version? })` | Get results as data |
| `stop(id)` | Stop taking on new people |
| `prune()` | Finish tests that are over |
| `handler` | Export as `GET` and `POST` from the events route |
| `Provider` | Wrap Client Components that import a tested component |

`reports()` and `stop()` don't call `authorize`. If you put them in a route, check access there yourself.

## `track`

```ts
await track('signup')
await track('paid', { id: payment.id, visitor: reference })
await track('project.created', { account: accountId })
```

| Option | Meaning |
| --- | --- |
| `id` | Your own ID for the event, so that a retry counts once |
| `account` | The account it belongs to, when nobody is signed in to this request |
| `visitor` | A value you saved from `visitor()` |

It returns `{ ok: true }`, or `{ ok: false, reason }`. The reason is `"unknown goal"`, `"not measured"` (someone who is in no test, opted out or is a crawler, or there is no visitor or account to attach it to) or `"failed"`.
