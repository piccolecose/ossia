'use client'

import { type ComponentType, Suspense, use, useContext } from 'react'
import type { Split } from '../component.ts'
import { type Choices, ChoicesContext } from './context.tsx'
import { Enrol } from './enrol.tsx'

/** Render the variant this person was given. Used when a client component imports the test. */
export const split: Split = (test, a, b) => {
  type Props = Parameters<ReturnType<typeof split>>[0] & object
  const variants = { A: a, B: b } as Record<'A' | 'B', ComponentType<Props>>

  function Chosen({ choices, props }: { choices: Choices; props: Props }) {
    const { variant, enrol } = use(choices)[test.id] ?? { variant: 'A', enrol: false }
    const Variant = variants[variant]
    return (
      <>
        {enrol && <Enrol id={test.id} version={test.version} />}
        <Variant {...props} />
      </>
    )
  }

  return function Tested(props) {
    const choices = useContext(ChoicesContext)
    if (!choices) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `[ossia] "${test.id}" always shows variant A here, because a client component imports it. ` +
            'Wrap the page in <ossia.Provider>.',
        )
      }
      return <variants.A {...(props as Props)} />
    }
    const chosen = <Chosen choices={choices} props={props as Props} />
    return process.env.OSSIA_SUSPENSE ? <Suspense>{chosen}</Suspense> : chosen
  }
}
