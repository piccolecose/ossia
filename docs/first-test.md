# Your first test

This guide tests the wording of a headline, from copying the file to keeping the winner. [Set up ossia](getting-started.md) first.

Here is the component today. The question is whether a headline about the benefit gets more people to sign up.

```tsx
// src/components/Hero.tsx
import Link from 'next/link'

export function Hero() {
  return (
    <section>
      <h1>Invoicing software for small businesses</h1>
      <Link href="/signup">Get started</Link>
    </section>
  )
}
```

## 1. Copy the file

```sh
npx ossia split src/components/Hero.tsx --goal signup
```

You now have three files:

| File | What it is |
| --- | --- |
| `Hero_A.tsx` | Your original |
| `Hero_B.tsx` | A copy, for you to change |
| `Hero.tsx` | Generated. Shows each visitor A or B |

Pages that import `Hero` carry on working, so there is nothing else to update.

## 2. Change the copy

Edit `Hero_B.tsx`:

```diff
-      <h1>Invoicing software for small businesses</h1>
+      <h1>Get paid without chasing anyone</h1>
```

Change one idea at a time. If B also had a new button and a photo, you wouldn't know which of them made the difference.

Run `next dev` and look at both: `/?ossia=A` and `/?ossia=B`. Visits like these aren't counted. The same addresses work on your live site, so you can show them to colleagues.

## 3. Say when someone reaches the goal

The goal is `signup`, so record it where a signup succeeds:

```ts
// src/app/signup/actions.ts
'use server'
import { track } from '@/ossia.server'

export async function signUp(form: FormData) {
  await createUser(form)
  await track('signup')
}
```

`track` never throws, so it can't break a signup. You can also record [clicks, webhooks and more](goals.md). To test whether people leave straight away, use the built-in goal `engaged`, which needs no code.

Try it: open the page without `?ossia`, sign up, then look at `/ossia` on your development site. You should see one person and one signup.

## 4. Put it live

```sh
git add . && git commit -m "Test the hero headline"
```

Commit all three files and `ossia.json`, then deploy as usual. If this is your first deploy with ossia, [set up production](production.md) first.

Half of your visitors now see each headline. Someone who comes back sees the same one again.

## 5. Wait

The test takes on new people for 28 days, then gives the last of them 7 days to sign up. You can watch, but early numbers jump around, so don't act on them yet.

## 6. Read the results

Open `/ossia` on your site:

<img src="./images/dashboard.png" width="760" alt="The results page at /ossia. It shows 1,489 people saw A and 1,511 saw B, signup rates of 12.16% and 16.55%, and suggests B.">

Or ask for them from your computer:

```console
$ npx ossia report hero --url https://example.com
hero v1  finished 2026-12-18

  A   ━━━━━━━━━━━━━━━━━━──────   12.16%   181 of 1,489 people
  B   ━━━━━━━━━━━━━━━━━━━━━━━━   16.55%   250 of 1,511 people

  Goal               signup
  Difference         +4.39 points (95% interval +1.88 to +6.89)
  Odds B is better   over 99.9%
  Expected loss      under 0.01 points if you choose B
  Suggested          B

  Other goals        A        B   Odds B is better
  engaged       53.19%   56.98%                98%
```

The new headline took signups from about 12 in every 100 people to between 16 and 17. The odds that it's really better are over 99.9%, so ossia suggests B. [Reading results](results.md) explains each line, and what to do when there's no suggestion.

## 7. Keep the winner

```sh
npx ossia promote hero B
```

`Hero.tsx` is an ordinary component again, with B's headline. Both variants are gone, and your type checker has run. If it had failed, everything would have been put back. Commit and deploy.

If you test `Hero` again, it starts as version 2 with its own results.

## Without the command

You can make the variants by hand: rename `Hero.tsx` to `Hero_A.tsx`, and copy it to `Hero_B.tsx`. `next dev` notices the pair, writes `Hero.tsx` and adds the test to `ossia.json`, where you can set its [goal](configuration.md).
