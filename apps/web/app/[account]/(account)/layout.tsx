import type { ReactNode } from 'react';
import { Body } from '../../../components/client.tsx';
import { AccountHeader, AccountTabs, Foot, TopBar } from '../../../components/shell.tsx';

// The header and tab bar persist across the account's sections. Only the section below them changes.
export default function TabsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <TopBar />
      <AccountHeader />
      <AccountTabs />
      <main id="content" tabIndex={-1}>
        <Body>{children}</Body>
      </main>
      <Foot />
    </>
  );
}
