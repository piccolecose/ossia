# Production

## Before the first deploy

1. Run the migration on your production database, as you would for any other. If ossia has [its own user](databases.md#extra-security-a-user-for-ossia), create that instead, and set `OSSIA_DATABASE_URL` where your app runs:

   ```sh
   DATABASE_URL=postgres://admin:…@db.example.com/app npx ossia database --apply
   ```

2. Make a token for reading results with `openssl rand -hex 32`, and set it as `OSSIA_TOKEN` where your app runs. Keep it secret.

Neither variable is needed during `next build`. Later tests need no database changes.

## Checking a variant on the live site

Add `?ossia=B` to any address: `https://example.com/?ossia=B`. It works in every environment, for anyone with the link, and records nothing. It lasts for that one page.

This gives nothing away, because half of your visitors see each variant anyway. If a variant has to stay secret until launch, don't deploy it yet.

## Behind a CDN

A CDN such as Cloudflare can cache a page that Next.js builds ahead of time. Testing part of that page ends that, because each visitor may get a different variant. `ossia split` lists the pages it affects.

The proxy matters too. It gives new visitors a cookie, and marks those responses `private, no-store` so that no two people share an ID. If you rely on the CDN's copy of a page, leave that page out of the `matcher` in `proxy.ts`:

```ts
export const config = { matcher: ['/signup', '/pricing', '/api/:path*'] }
```

## Reading the results

You don't need access to the production database. There are three ways to read them.

### On a page

`init` added one at `/ossia`. Nobody can see results there in production until you say who may, in `ossia.server.ts`:

```ts
export const ossia = createOssia({
  // …
  authorize: async () => (await getUser())?.role === 'admin',
})
```

Move or restyle the page as you like. It only needs `<Dashboard ossia={ossia} />`.

### From your computer

Put the same `OSSIA_TOKEN` in `.env.local`, then:

```sh
npx ossia report --url https://example.com
```

This suits apps with no admin login, and coding agents. Add `--json` for data. Without the command:

```sh
curl -H "Authorization: Bearer $OSSIA_TOKEN" https://example.com/api/ossia
```

The token can only read totals. It can't stop a test or see individual people. It's only sent over HTTPS.

### From the database

If you can reach it, `npx ossia report --database <address>` reads it directly.

## Staging and previews

Results go to whichever database the environment uses. To record nothing, set `OSSIA_OFF=1`. Everyone then sees A, and `?ossia=B` still works.

PostgreSQL shares users between the databases on a server. If staging and production are on the same one, give ossia's staging user another name: `npx ossia database --name ossia_staging`.

## Leaving out your own team

ossia can't tell who works for you, but your app may be able to. For example, if staff have a cookie:

```ts
export default ossiaProxy(config, {
  consent: (request) => !request.cookies.has('staff'),
})
```

They see A and aren't counted. Do this rather than skipping `track` for them. Otherwise they still count as people who saw the test and didn't reach the goal.
