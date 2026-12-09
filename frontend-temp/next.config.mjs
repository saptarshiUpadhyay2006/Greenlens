/** @type {import('next').NextConfig} */

// Safe-by-default response headers for every page.
// A Content-Security-Policy is deliberately not set here: Clerk loads scripts and frames from its own
// domains and Next injects inline bootstrap scripts, so a CSP needs nonces and testing against a live
// Clerk instance before it can be enforced without breaking sign-in.
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' }, // keeps Clerk's OAuth popups working
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
];

const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // `next dev` otherwise re-creates an AGENTS.md in this folder on every run.
  agentRules: false,
  experimental: { agentUpgrade: false, agentFeedback: false },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
