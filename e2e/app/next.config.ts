import type { NextConfig } from 'next'

// What create-next-app sets up today.
const defaults = process.env.MODE === 'cache' || process.env.MODE === 'dev'

const nextConfig: NextConfig = {
  cacheComponents: defaults,
  partialPrefetching: defaults,
  basePath: process.env.MODE === 'webpack' ? '/shop' : undefined,
}

export default nextConfig
