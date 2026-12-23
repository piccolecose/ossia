'use client'

import { type ComponentType, useContext } from 'react'
import type { Split } from '../component.ts'
import { ChoicesContext } from './context.tsx'
import { Enrol } from './enrol.tsx'

/** Render the variant this person was given. Used when a client component imports the test. */
export const split: Split = (test, a, b) => {
  type Props = Parameters<ReturnType<typeof split>>[0] & object
  const variants = { A: a, B: b } as Record<'A' | 'B', ComponentType<Props>>

  return function Chosen(props) {
    const choices = useContext(ChoicesContext)
    if (!choices && process.env.NODE_ENV !== 'production') {
      console.warn(
        `[ossia] "${test.id}" always shows variant A here, because a client component imports it. ` +
          'Wrap the page in <ossia.Provider>.',
      )
    }
    const choice = choices?.tests[test.id]
    const Variant = variants[choice?.variant ?? 'A']
    return (
      <>
        {choices && choice?.enrol && <Enrol id={test.id} version={test.version} at={choices.at} />}
        <Variant {...(props as Props)} />
      </>
    )
  }
}
