/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // The legal pages live on the public website (rollerkluster.com), which TikTok
  // and Meta review. Old links here (and the Instagram data-deletion callback,
  // which adds ?deletion=<code>) keep working; the query string is forwarded.
  async redirects() {
    return [
      { source: '/privacy', destination: 'https://rollerkluster.com/privacy', permanent: false },
      { source: '/terms', destination: 'https://rollerkluster.com/terms', permanent: false },
    ]
  },
}

export default nextConfig
