import { headers } from 'next/headers'
import { type ComponentType, Suspense } from 'react'
import { Enrol } from '../browser/enrol.tsx'
import type { Split } from '../component.ts'
import { choose, decode, HEADER } from './identity.ts'

/** Render the variant this person was given. Used in Server Components. */
export const split: Split = (test, a, b) => {
  type Props = Parameters<ReturnType<typeof split>>[0] & object
  const variants = { A: a, B: b } as Record<'A' | 'B', ComponentType<Props>>

  async function Chosen(props: Props) {
    const { variant, enrol } = choose(test, decode((await headers()).get(HEADER)))
    const Variant = variants[variant]
    return (
      <>
        {enrol && <Enrol id={test.id} version={test.version} at={Date.now()} />}
        <Variant {...props} />
      </>
    )
  }

  // Cache Components will not build a page that reads the request outside Suspense.
  return process.env.OSSIA_SUSPENSE
    ? (props) => (
        <Suspense>
          <Chosen {...(props as Props)} />
        </Suspense>
      )
    : (props) => <Chosen {...(props as Props)} />
}
