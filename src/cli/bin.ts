import { enableCompileCache } from 'node:module'

// Reusing compiled code between runs saves about a quarter of the start-up time.
enableCompileCache()
await import('./main.ts')
