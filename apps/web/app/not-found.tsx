import { AppShell, Missing } from '../components/shell.tsx';

// An address that names no account. It has no account's frame to borrow, so it leads back to the accounts.
export const metadata = { title: 'Record not found' };
export default function NotFound() {
  return (
    <AppShell>
      <Missing />
    </AppShell>
  );
}
