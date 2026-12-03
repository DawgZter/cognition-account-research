import type { ReactNode } from 'react';
import { AppShell } from '../../components/shell.tsx';
import { accountFor, type AccountParams } from '../../lib/scope.ts';

// One layout for every account: the sample at /halden-freight, and an account researched from a domain at
// /accounts/<domain>, whose route files re-export this one. An address that names no account is not found.
export async function generateMetadata({ params }: { params: AccountParams }) {
  const { account } = await accountFor(params);
  return { title: { default: account.name, template: '%s · ' + account.name }, description: account.about };
}

export default async function AccountLayout({ children, params }: { children: ReactNode; params: AccountParams }) {
  const m = await accountFor(params);
  return <AppShell m={m}>{children}</AppShell>;
}
