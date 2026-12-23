# Privacy

This page describes what ossia does. It isn't legal advice.

## What is stored

| Where | What | For how long |
| --- | --- | --- |
| Cookie `ossia` | A random ID | 90 days, not extended by later visits |
| Your database | A hash of that ID, the variant, and the goals reached with their times | Until every test running at the time has finished |
| Your database | Daily totals for each variant | Until you delete them |

ossia doesn't store IP addresses, browser details, page addresses, names or email addresses. If you test by account, it stores a hash of the account ID. Someone with your database could work out which account that is by hashing your account IDs. Nothing leaves your servers.

The cookie is only set while you have a visitor test. ossia ignores crawlers.

When a test finishes, ossia saves the totals and deletes the individual rows. This happens while your site has traffic. On a quiet site, run `npx ossia prune` on a schedule.

## What other people can see

- **Visitors** get their variant and the names of your tests. For Client Components, the browser may download both variants. Don't put a secret in a test's name.
- **Results** are closed in production until you set `authorize` or `OSSIA_TOKEN`. Both only show totals. In `next dev`, the results page is open.
- **Logs** get errors. ossia keeps database addresses, passwords and tokens out of its own messages, but passes on what your database driver says.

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

**In the UK, France and California: not for ossia**, if you use it as described here. Other cookies on your site may still need one. This is where that comes from:

| Place | Grounds | Status |
| --- | --- | --- |
| UK | The [statistical purposes exception](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-the-exceptions/), in paragraph 5 of Schedule A1 to PECR. The ICO lists A/B testing as likely to meet it | No consent |
| France | The CNIL's [audience measurement exemption](https://www.cnil.fr/en/sheet-ndeg16-use-analytics-your-websites-and-applications), which names A/B testing | No consent |
| California | The CCPA is about telling people, and letting them opt out of the sale or sharing of their data. ossia does neither | No consent |
| Rest of the EU | [Article 5(3) of the ePrivacy Directive](https://eur-lex.europa.eu/eli/dir/2002/58/oj), as each country applies it. An exemption for all of the EU has been proposed, but isn't law | Check each country, or ask for consent |

The exceptions come with conditions. ossia takes care of some of them:

| Condition | Who meets it |
| --- | --- |
| Used only for statistics about your own site | ossia, as long as you don't use its data for anything else |
| Results are totals that identify nobody | ossia |
| Individual records are deleted once they're counted | ossia |
| Not shared, or combined with other data | ossia. Nothing leaves your servers |
| A cookie that expires | ossia. 90 days, and France allows 13 months |
| People are told | **You.** [Wording for your privacy page](#wording-for-your-privacy-page) |
| People can say no, easily and for free | **You.** [Add the opt-out button](#letting-people-opt-out) |

The exceptions stop applying if you use the data for advertising, or to make decisions about particular people.

Until a test ends, the individual rows may count as personal data, even though the IDs are hashed. Under the UK and EU GDPR you need a lawful basis for that, which for this kind of use is usually legitimate interests. If you test by account, or save `visitor()` with an order, people are easier to identify, so take more care.

This is our reading in December 2026, not legal advice. Ask a lawyer if you're unsure.

### If you do ask for consent

Pass the answer to the proxy. People who haven't agreed see A and get no cookie:

```ts
export default ossiaProxy(config, {
  consent: (request) => request.cookies.get('consent')?.value === 'yes',
})
```

## Wording for your privacy page

> We sometimes show two versions of a page to find out which works better. To do this, we set a cookie called `ossia` that holds a random ID for up to 90 days. We use it only to count how many people found each version useful. We delete individual records when the test ends, and never share them. You can opt out at any time.
