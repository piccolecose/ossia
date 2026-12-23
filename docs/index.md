# ossia

ossia tests two versions of a React component in Next.js, and tells you which one did better.

## How it works

1. `ossia split Hero.tsx` renames your component to `Hero_A.tsx`, copies it to `Hero_B.tsx`, and generates a new `Hero.tsx` that picks one. Everything that imports `Hero` carries on working.
2. `proxy.ts` gives each visitor a random ID in a cookie. The ID decides the variant, so someone always sees the same one. It takes no database read, and nobody sees one variant change into the other.
3. When the component appears on screen, the browser reports it. When the person reaches your goal, you call `track`.
4. After a fixed time the test ends. ossia compares the two groups, keeps the totals, and deletes the individual rows.

## Guides

- [Getting started](getting-started.md)
- [Your first test](first-test.md)
- [Production](production.md)
- [Components you can test](components.md)
- [Goals](goals.md)
- [Reading results](results.md)
- [Privacy](privacy.md)
- [Databases](databases.md)
- [Fixing problems](troubleshooting.md)

## Reference

- [Commands](cli.md)
- [Configuration](configuration.md)
- [Server API](api.md)
- [Design notes](design.md)
