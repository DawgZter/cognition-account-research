import { AppShell, Missing } from '../../components/shell.tsx';

// A domain with no saved research. It has no account's frame to show, so it leads to the entry page.
export const metadata = { title: 'Account not researched' };
export default function NotFound() {
  return (
    <AppShell>
      <Missing title="This account has not been researched" back={{ href: '/', label: 'Research an account' }} />
    </AppShell>
  );
}
