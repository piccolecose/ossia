import { headers } from 'next/headers'
import { type ComponentType, Suspense } from 'react'
import { Enrol } from '../browser/enrol.tsx'
import type { Split } from '../component.ts'
import { choose, decode, HEADER } from './identity.ts'

const warned = new Set<string>()

function warnOnce(id: string) {
  if (process.env.NODE_ENV === 'production' || warned.has(id)) return
  warned.add(id)
  console.warn(`[ossia] proxy.ts did not run, so "${id}" shows variant A. Try \`npx ossia doctor\`.`)
}

/** Render the variant this person was given. Used in Server Components. */
export const split: Split = (test, a, b) => {
  type Props = Parameters<ReturnType<typeof split>>[0] & object
  const variants = { A: a, B: b } as Record<'A' | 'B', ComponentType<Props>>

  async function Chosen(props: Props) {
    const identity = decode((await headers()).get(HEADER))
    if (!identity) warnOnce(test.id)
    const { variant, at } = choose(test, identity)
    const Variant = variants[variant]
    return (
      <>
        {at && <Enrol id={test.id} version={test.version} at={at} />}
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
