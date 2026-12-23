import { headers } from 'next/headers'
import { type ComponentType, Suspense } from 'react'
import { Enrol } from '../browser/enrol.tsx'
import type { Split } from '../component.ts'
import { choose, decode, HEADER } from './identity.ts'

const warned = new Set<string>()

function warnOnce(id: string) {
  if (warned.has(id)) return
  warned.add(id)
  console.warn(
    `[ossia] "${id}" shows everyone variant A on a page where proxy.ts did not run, or that is built ahead of time.`,
  )
}

/** Render the variant this person was given. Used in Server Components. */
export const split: Split = (test, a, b) => {
  type Props = Parameters<ReturnType<typeof split>>[0] & object
  const variants = { A: a, B: b } as Record<'A' | 'B', ComponentType<Props>>

  async function Chosen(props: Props) {
    const identity = decode((await headers()).get(HEADER))
    if (!identity) warnOnce(test.id)
    const { variant, enrol } = choose(test, identity)
    const Variant = variants[variant]
    return (
      <>
        {enrol && <Enrol id={test.id} version={test.version} />}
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
