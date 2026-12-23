'use client'

import { useEffect } from 'react'
import { send } from './send.ts'

/** Already reported since the page loaded. The server ignores repeats after that. */
const sent = new Set<string>()

export interface EnrolProps {
  id: string
  version: number
  at: number
}

/** Count someone once the tested component is on screen in a live page. Prefetched pages never get here. */
export function Enrol({ id, version, at }: EnrolProps) {
  useEffect(() => {
    const key = `${id}@${version}`
    if (!sent.has(key)) {
      sent.add(key)
      send({ id, version, at })
    }
    return onLeave(() => {
      if (sent.has('engaged')) return
      sent.add('engaged')
      send({ goal: 'engaged' })
    })
  }, [id, version, at])
  return null
}

interface NavigateEvent extends Event {
  navigationType: 'push' | 'replace' | 'reload' | 'traverse'
  destination: { url: string }
}

/** Call back when the visitor goes on to another page of this site. */
function onLeave(callback: () => void): (() => void) | undefined {
  const { navigation } = window as { navigation?: EventTarget }
  const listener = (event: Event) => {
    const { navigationType, destination } = event as NavigateEvent
    const { origin, pathname } = new URL(destination.url)
    const forward = navigationType === 'push' || navigationType === 'replace'
    if (forward && origin === location.origin && pathname !== location.pathname) callback()
  }
  navigation?.addEventListener('navigate', listener)
  return () => navigation?.removeEventListener('navigate', listener)
}
