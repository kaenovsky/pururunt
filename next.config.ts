/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Poster uploads go through a server action (default limit is 1 MB).
    serverActions: { bodySizeLimit: '4mb' },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
        pathname: '/t/p/**',
      },

      {
        protocol: 'https',
        hostname: 'www.cinecosmos.uba.ar',
      },

      {
        protocol: 'https',
        hostname: '**.mjt.lu',
      },

      {
        protocol: 'http',
        hostname: '*.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
      },
    ],
  },
};

export default nextConfig;