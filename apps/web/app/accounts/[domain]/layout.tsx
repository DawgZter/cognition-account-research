// Accounts researched from a domain. Every route under here re-exports the sample account's route file in
// app/[account], so one implementation draws both and the two cannot drift apart. What differs is the data:
// lib/scope.ts loads the saved record for the domain, and lib/live-model.ts puts it into the shape the pages draw.
//
// The store changes while research runs, so these pages are rendered on every request.
export const dynamic = 'force-dynamic';
export { default, generateMetadata } from '../../[account]/layout.tsx';
