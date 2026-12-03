import type { NextConfig } from 'next';

// The repository also holds the Slack agent with its own lockfile, so pin the root to this app.
const config: NextConfig = {
  reactStrictMode: true,
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  // A hosted copy reads saved accounts and their portraits from hosted-accounts at request time. Nothing
  // imports those files, so they are named here to be packaged with every server route. They are never
  // placed in public/ or in a client bundle: a page or the photo route has to read them.
  outputFileTracingIncludes: { '/*': ['./hosted-accounts/**/*'] },
  // Browsers ask for /favicon.ico on their own. Serve the corporate mark before the account route can 404 it.
  rewrites: async () => [{ source: '/favicon.ico', destination: '/cognition.svg' }],
};

export default config;
