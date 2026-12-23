'use client'

import { useEffect } from 'react'
import { type BrowserEvent, send } from './send.ts'

/** Already reported since the page loaded. The server ignores repeats after that. */
const sent = new Set<string>()

function sendOnce(key: string, event: BrowserEvent) {
  if (sent.has(key)) return
  sent.add(key)
  void send(event)
}

/** Count someone once the tested component is on screen in a live page. Prefetched pages never get here. */
export function Enrol({ id, version }: { id: string; version: number }) {
  useEffect(() => {
    sendOnce(`${id}@${version}`, { id, version })
    return onLeave(() => sendOnce(`${id}@${version} engaged`, { goal: 'engaged', id }))
  }, [id, version])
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
