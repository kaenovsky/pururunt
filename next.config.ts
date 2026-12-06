/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Poster uploads go through a server action (default limit is 1 MB).
    serverActions: { bodySizeLimit: '4mb' },
  },
  // No `images.remotePatterns`: next/image isn't used (posters are plain <img>), and
  // wildcard hosts like *.googleusercontent.com let anyone use /_next/image as a
  // free image proxy on our quota. Add exact hosts here if next/image comes back.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Nobody embeds foquito; this keeps the admin from being framed (clickjacking).
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
