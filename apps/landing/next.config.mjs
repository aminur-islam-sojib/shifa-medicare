/** @type {import('next').NextConfig} */
const apiBase = (process.env.API_SERVER_URL || "http://127.0.0.1:4000").replace(
  /\/+$/,
  "",
);

const nextConfig = {
  transpilePackages: ["@shifa/ui"],
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      { source: "/api/health", destination: `${apiBase}/api/health` },
      { source: "/api/blogs/:path*", destination: `${apiBase}/api/blogs/:path*` },
      { source: "/api/doctors/:path*", destination: `${apiBase}/api/doctors/:path*` },
      { source: "/api/contact", destination: `${apiBase}/api/contact` },
      { source: "/api/hospitals/:path*", destination: `${apiBase}/api/hospitals/:path*` },
      { source: "/api/geocode/:path*", destination: `${apiBase}/api/geocode/:path*` },
    ];
  },
};

export default nextConfig;
