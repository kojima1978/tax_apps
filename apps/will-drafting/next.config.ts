import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  basePath: '/will-drafting',
  trailingSlash: true,
  serverExternalPackages: ['better-sqlite3'],
  experimental: {
    agentUpgrade: 'security',
  },
}

export default nextConfig
