import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Suspense, type ReactNode } from 'react';
import { ChromeSync, NavTracker, Notice } from '../components/client.tsx';
import { sheetWidthScript } from '../lib/sheet.ts';
import { AppShell } from '../components/shell.tsx';
import { account } from '../lib/model.ts';
import './globals.css';
import './desktop.css';
import './detail.css';

// Self-hosted Latin subsets. Licences sit beside the files in app/fonts.
const inter = localFont({ src: './fonts/inter-latin-wght.woff2', weight: '100 900', variable: '--font-inter', display: 'swap' });
const geist = localFont({ src: './fonts/geist-latin-wght.woff2', weight: '100 900', variable: '--font-geist', display: 'swap' });
const plex = localFont({ src: './fonts/ibm-plex-mono-latin-400.woff2', weight: '400', variable: '--font-plex', display: 'swap' });

export const metadata: Metadata = {
  title: { default: account.name, template: '%s · ' + account.name },
  description: 'Account research for ' + account.name + '. Fictional fixture data.',
  icons: { icon: '/cognition.svg' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script below may set a style on <html> before React hydrates it.
    <html lang="en" className={`${inter.variable} ${geist.variable} ${plex.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: sheetWidthScript }} />
        <a className="skip" href="#content">
          Skip to research
        </a>
        <AppShell>{children}</AppShell>
        <Notice />
        <ChromeSync />
        <Suspense>
          <NavTracker />
        </Suspense>
      </body>
    </html>
  );
}
