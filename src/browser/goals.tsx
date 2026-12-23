'use client'

import { useEffect } from 'react'
import { send } from './send.ts'

/** Record clicks on anything with a `data-goal` attribute. Put it once in your root layout. */
export function OssiaGoals() {
  useEffect(() => {
    const listener = (event: MouseEvent) => {
      const element = event.target instanceof Element && event.target.closest('[data-goal]')
      const goal = element ? element.getAttribute('data-goal') : null
      if (goal) void send({ goal })
    }
    document.addEventListener('click', listener, { capture: true })
    return () => document.removeEventListener('click', listener, { capture: true })
  }, [])
  return null
}
