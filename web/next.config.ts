import type { NextConfig } from "next";

/**
 * The API is proxied under /api rather than called directly.
 *
 * Not a workaround: in development both origins are localhost, which is one
 * site as far as cookies are concerned, so the SameSite=Lax session cookie
 * crosses the port boundary fine. This exists for what comes after — once the
 * API lives on its own hostname, a direct call is genuinely cross-site and the
 * cookie stops being sent. Proxying keeps every request same-origin, so that
 * move needs no change here and no weakening to SameSite=None. It also keeps
 * CORS out of the browser's path and matches the eventual deployment, where
 * app and API sit behind one hostname.
 */
const API_ORIGIN = process.env.API_ORIGIN ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  // The only images are logos, which are embedded. Turning the optimizer off
  // removes a public endpoint that nothing here uses.
  images: { unoptimized: true },
  poweredByHeader: false,
  experimental: {
    // The API gives the AI two minutes to read a document; the proxy's own
    // limit is 30 seconds.
    proxyTimeout: 150_000,
    // By default the proxy cuts a body off at 10 MB, which breaks an upload
    // that is just under the API's 10 MB file limit. Above it, so that the API
    // is the one to refuse a large file, with a message that says why.
    proxyClientMaxBodySize: "25mb",
  },

  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/:path*` }];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Stops another site framing this one and tricking clicks out of
          // someone who is signed in.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
