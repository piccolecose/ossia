'use client'

import { createContext, type ReactNode } from 'react'
import type { Variant } from '../core/config.ts'

/** What to show for each test, and when it was decided. A null time means "do not record this". */
export type Choices = Promise<Record<string, { variant: Variant; at: number | null }>>

export const ChoicesContext = createContext<Choices | null>(null)

export function ChoicesProvider({ value, children }: { value: Choices; children: ReactNode }) {
  return <ChoicesContext value={value}>{children}</ChoicesContext>
}
