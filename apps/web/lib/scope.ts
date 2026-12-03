// The account a request is about. Server only: pages, layouts and the components they render.
//
// Every page and layout names its account once, with `accountFor(params)`. That builds the account's model
// (the sample's, or a researched account's from its saved record) and keeps it for the rest of the request,
// so the components below read it with `model()` instead of having it handed down through every prop.
// React scopes `cache` to one request, so two requests never see each other's account.
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { fromLive } from './live-model.ts';
import { readLive } from './live.ts';
import { createModel, sample, type Model } from './model.ts';

const scope = cache((): { model: Model | null } => ({ model: null }));
// One read of the store per request, shared by the layout, the page and its metadata.
const liveModel = cache(async (domain: string) => {
  const account = await readLive(domain);
  return account ? createModel(fromLive(account)) : null;
});

// `account` is the sample's slug under /[account]. `domain` is a researched account under /accounts/[domain].
export type AccountParams = Promise<{ account?: string; domain?: string }>;
// The account a route is about, or the not-found page when there is none.
export async function accountFor(params: AccountParams): Promise<Model> {
  const { account, domain } = await params;
  const found = domain != null ? await liveModel(decodeURIComponent(domain)) : account === sample.account.slug ? sample : null;
  if (!found) notFound();
  scope().model = found;
  return found;
}
// The model of the account this request is about. A component that renders without one is a bug, and it
// fails here rather than falling back to another account's data.
export function model(): Model {
  const current = scope().model;
  if (!current) throw new Error('No account is loaded for this request. Call accountFor(params) in the page or layout first.');
  return current;
}
// For chrome that also renders where there is no account, such as a not-found page.
export const modelIfAny = (): Model | null => scope().model;
