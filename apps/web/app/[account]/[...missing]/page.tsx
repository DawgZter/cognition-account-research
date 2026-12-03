import { notFound } from 'next/navigation';
import { accountFor, type AccountParams } from '../../../lib/scope.ts';

// An address under an account that no section answers, such as /halden-freight/nope. Without this route
// nothing matches, and the reader gets the app-wide not-found page with no way back into the account.
// Here the account is loaded first, so its own not-found page answers, inside its frame and leading back
// to its overview. An address under no account at all still ends at the app-wide page.
export const metadata = { title: 'Record not found' };
export default async function UnknownSection({ params }: { params: AccountParams }) {
  await accountFor(params);
  notFound();
}
