import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: process.env.MODE === 'cache',
  basePath: process.env.MODE === 'webpack' ? '/shop' : undefined,
}

export default nextConfig
