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
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/:path*` }];
  },
};

export default nextConfig;
