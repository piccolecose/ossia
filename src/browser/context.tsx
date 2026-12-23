'use client'

import { createContext, type ReactNode } from 'react'
import type { Variant } from '../core/config.ts'

export interface Choices {
  at: number
  tests: Record<string, { variant: Variant; enrol: boolean }>
}

export const ChoicesContext = createContext<Choices | null>(null)

export function ChoicesProvider({ value, children }: { value: Choices; children: ReactNode }) {
  return <ChoicesContext value={value}>{children}</ChoicesContext>
}
