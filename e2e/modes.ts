import { join } from 'node:path'

/** Each way of running Next.js that ossia supports. */
export const modes = {
  turbopack: { port: 4101, base: '/' },
  webpack: { port: 4102, base: '/shop/' },
  cache: { port: 4103, base: '/' },
  dev: { port: 4104, base: '/' },
} as const

export type Mode = keyof typeof modes

export const appFolder = (mode: string) => join(import.meta.dirname, '.apps', mode)
