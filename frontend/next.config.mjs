import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/**
 * Development-only pages are named page.dev.js (src/app/dev/): only `next dev` knows that
 * extension, so a production build leaves them out entirely (not just a 404 at run time).
 */
export const DEV_ONLY_EXTENSION = 'dev.js';

/** @type {(phase: string) => import('next').NextConfig} */
export default function nextConfig(phase) {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    pageExtensions: dev ? [DEV_ONLY_EXTENSION, 'js', 'jsx'] : ['js', 'jsx'],
    // A second build folder (e.g. NEXT_DIST_DIR=.next-prod) lets a production build run next to `next dev`.
    distDir: process.env.NEXT_DIST_DIR || '.next',
    // The main page.js uses imperative DOM manipulation (prototype pattern).
    // Disable React strict mode so effects don't run twice in development.
    reactStrictMode: false,
    // No "X-Powered-By: Next.js" header.
    poweredByHeader: false,
    // Hide the floating Next.js "N" dev-indicator badge on the UI.
    devIndicators: false,
    // The app is often opened at 127.0.0.1 instead of localhost; without this
    // Next.js blocks its own dev assets (HMR, fonts) as cross-origin.
    allowedDevOrigins: ['127.0.0.1'],
    // Don't let `next dev` add upgrade instructions for AI tools to AGENTS.md.
    experimental: { agentUpgrade: false },
    // The service worker is fetched fresh every time, so a new one is picked up at once.
    async headers() {
      return [{
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      }];
    },
    // The dashboard's Child screen replaced the old /child page. Other query
    // values are kept, so /child?add=1 still opens the add-child form.
    async redirects() {
      return [{ source: '/child', destination: '/?screen=child', permanent: false }];
    },
  };
}
