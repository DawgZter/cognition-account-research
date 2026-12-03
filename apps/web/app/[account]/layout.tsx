import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { account } from '../../lib/model.ts';

// One fictional account for now. Any other slug is an unknown record.
export default async function AccountLayout({ children, params }: { children: ReactNode; params: Promise<{ account: string }> }) {
  if ((await params).account !== account.slug) notFound();
  return children;
}
