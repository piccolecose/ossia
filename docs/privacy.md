# Privacy

This page describes what ossia does. It isn't legal advice.

## What is stored

| Where | What | For how long |
| --- | --- | --- |
| Cookie `ossia` | A random ID | 90 days, not extended by later visits |
| Your database | A hash of that ID, the variant, and the goals reached with their times | Until every test running at the time has finished |
| Your database | Daily totals for each variant | Until you delete them |

ossia doesn't store IP addresses, browser details, page addresses, names or email addresses. If you test by account, it stores a hash of the account ID. Nothing leaves your servers.

The cookie is only set while you have a visitor test. ossia ignores crawlers.

When a test finishes, ossia saves the totals and deletes the individual rows. This happens while your site has traffic. On a quiet site, run `npx ossia prune` on a schedule.

## Letting people opt out

```tsx
import { ossia } from '@/ossia.server'

async function optOut() {
  'use server'
  await ossia.optOut()
}

<form action={optOut}>
  <button>Leave me out of tests</button>
</form>
```

This deletes the person's rows, and shows them variant A from then on. The cookie then holds only the word `off`, and lasts a year. When someone closes their account, call `ossia.forget({ account })`.

## Do I need a consent banner?

It depends on where your visitors are.

- **UK:** the ICO describes an exception for cookies used only for statistics about how a service is used, in order to improve it. It expects results to be aggregated, individual records not to be kept, and people to be told and given a simple way to object. ossia is designed to fit that. You need to add the notice and the opt-out.
- **EU:** rules differ by country, and some regulators exempt limited audience measurement. Check the ones that apply to you.
- **California:** the law centres on telling people what you collect, and on opting out of its sale or sharing. ossia does neither.

Using the results for anything else, such as advertising or decisions about individuals, would probably rule out an exception.

If you ask for consent, pass the answer to the proxy. People who haven't agreed see A and get no cookie:

```ts
export default ossiaProxy(config, {
  consent: (request) => request.cookies.get('consent')?.value === 'yes',
})
```

## Wording for your privacy page

> We sometimes show two versions of a page to find out which works better. To do this, we set a cookie called `ossia` that holds a random ID for up to 90 days. We use it only to count how many people found each version useful. We delete individual records when the test ends, and never share them. You can opt out at any time.
