# Goals

A goal is something you want more people to do. Each test has one goal that decides the result. Reports show the others for context.

Choose the earliest goal the change could affect. More people reach it, so you get a clearer answer from the same traffic.

| Where people drop off | Goal to use |
| --- | --- |
| They leave the home page | `engaged`, which is built in |
| They don't sign up | `signup`, when the account is created |
| They sign up but don't get going | `project.created`, with `"unit": "account"` |

## `engaged`

The browser records this when someone goes from the page with the tested component to another page on your site. It is the default goal, and the opposite of a bounce.

## From the server

Declare the goal as `"server"` in `ossia.json`, then call `track` where it happens:

```ts
await track('signup')
```

Goal names are typed, so a misspelling is a type error.

## From a click

Declare the goal as `"browser"` in `ossia.json`, and add `<OssiaGoals />` to your root layout once. `split --goal` declares it for you if the component already has the `data-goal`.

```tsx
import { OssiaGoals } from '@piccolecose/ossia/goals'

<button data-goal="demo.opened">Watch the demo</button>
<OssiaGoals />
```

Anyone can fake a browser event, so use server goals for anything that matters. The browser can't record a server goal.

## From a webhook

A webhook has no visitor, so save a reference when you do:

```ts
// When creating the checkout
metadata: { ossia: await ossia.visitor() }

// In the webhook
await track('paid', { id: event.id, visitor: event.metadata.ossia })
```

Pass the event's own `id` so that a repeated delivery counts once.

## Testing accounts instead of visitors

For a signed-in product, give everyone in an account the same variant. Set `"unit": "account"` on the test, and tell the proxy who is signed in:

```ts
export default ossiaProxy(config, {
  account: (request) => readSession(request)?.accountId,
})
```

This runs on every request, so read it from the session and not from the database. In a background job, pass the account to `track`:

```ts
await track('project.created', { account: project.accountId })
```

## What counts

ossia only saves goals for people who are already in a test. A goal counts if it happens within the test's `window` of someone first seeing the component, which is 7 days by default. Doing it several times counts once.
