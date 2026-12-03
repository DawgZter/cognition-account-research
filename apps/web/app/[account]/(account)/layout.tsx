import type { ReactNode } from 'react';
import { Body } from '../../../components/client.tsx';
import { AccountHeader, AccountTabs, Foot, TopBar } from '../../../components/shell.tsx';
import { accountFor, type AccountParams } from '../../../lib/scope.ts';

// The header and tab bar persist across the account's sections. Only the section below them changes.
export default async function TabsLayout({ children, params }: { children: ReactNode; params: AccountParams }) {
  const { base } = await accountFor(params);
  return (
    <>
      <TopBar />
      <AccountHeader />
      <AccountTabs />
      <main id="content" tabIndex={-1}>
        <Body home={base}>{children}</Body>
      </main>
      <Foot />
    </>
  );
}
