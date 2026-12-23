# Components you can test

You can test Server Components, Client Components and whole pages (`page.tsx`), with default or named exports. File names don't matter: `hero-section.tsx` becomes `hero-section_A.tsx`.

Variant B must export the same names as A and accept the same props. Your type checker reports it if not.

## Client Components

If a Server Component imports the tested component, there is nothing extra to do. If a Client Component imports it, wrap your layout in a provider:

```tsx
import { ossia } from '@/ossia.server'

<ossia.Provider>{children}</ossia.Provider>
```

Without the provider, everyone sees A. `ossia split` names the Client Components that import the file, and ossia warns you again during development.

## Pages

`metadata`, `generateMetadata` and settings such as `maxDuration` come from A, so title and description are the same in both variants. If you promote B, the page takes B's.

## Things to know

- **Pages with a test are rendered on request**, because ossia reads the request to choose a variant. That includes pages with `revalidate` or `generateStaticParams`, which stop being built ahead of time. A test on something many pages share, such as a footer or a sign-up panel, does this to all of them, so check `next build` before and after. With `<ossia.Provider>` in the root layout, it means every page, so put it around the smallest part that needs it.
- **With Cache Components, only the tested component waits.** The rest of the page is still prerendered, and the variant arrives just after it. To stop content below from moving, give the component's container a minimum height.
- **A tested component can't go inside `'use cache'` or on a `force-static` page.** That output is shared, so it can't differ between visitors.
- **Variants aren't secret.** For Client Components, the browser may download both.
- **Other exports come from A.** If a component's file also exports a context or a helper that holds state, move it to a separate file, so that both variants share it.
- **Generic components lose their type parameter.** Give the component a fixed type while you test it.
- **Test one thing in one place.** Two tests on the same page work, but each variant of one is shown with both variants of the other.

## Changing a variant during a test

Small fixes are fine. After a real change, raise `version` in `ossia.json`. That starts again with new results and reshuffles who sees what. Earlier results stay available with `ossia report hero --version 1`.
