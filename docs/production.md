# Production

## Before the first deploy

1. Create ossia's user in your production database. Either run the command against it:

   ```sh
   DATABASE_URL=postgres://admin:…@db.example.com/app npx ossia database --apply
   ```

   Or run `npx ossia database`, and give the SQL to whoever looks after the database.

2. Make up a token for reading results: `openssl rand -hex 32`.

3. Set both where your app runs, as secrets:

   | Variable | Value |
   | --- | --- |
   | `OSSIA_DATABASE_URL` | The address from step 1 |
   | `OSSIA_TOKEN` | The token from step 2 |

Neither is needed during `next build`. ossia creates its tables when the first person sees a test. Later tests need no database changes.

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

The token can only read totals. It can't stop a test or see individual people.

### From the database

If you can reach it, `npx ossia report --database <address>` reads it directly.

## Staging and previews

Give each environment its own user, so that their results don't mix. PostgreSQL shares users between the databases on a server, so choose another name: `npx ossia database --name ossia_staging`.

To show everyone A and record nothing, set `OSSIA_OFF=1`.
