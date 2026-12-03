import type { NextConfig } from 'next';

// The repository also holds the Slack agent with its own lockfile, so pin the root to this app.
const config: NextConfig = {
  reactStrictMode: true,
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  // Browsers ask for /favicon.ico on their own. Serve the corporate mark before the account route can 404 it.
  rewrites: async () => [{ source: '/favicon.ico', destination: '/cognition.svg' }],
};

export default config;
