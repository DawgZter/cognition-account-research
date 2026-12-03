import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { SearchBox } from '../../../../../components/client.tsx';
import { Dot, Icon, More, Panel } from '../../../../../components/parts.tsx';
import { NoTools, SourceSheet, ToolRow, ToolSheet, VendorRow, VendorSheet, WorkflowSheet } from '../../../../../components/records.tsx';
import { readSearch, type Search } from '../../../../../components/shell.tsx';
import { has } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
// The open record is one the account holds: a tool, a workflow, a vendor reference, or the vendor list itself.
const load = async (params: Props['params']) => {
  const m = await accountFor(params);
  const id = (await params).id;
  if (id && (id.length > 1 || !m.hasRecord('tools', id[0]))) notFound();
  return { m, id: id?.[0] };
};
export async function generateMetadata({ params }: Props) {
  const { m, id } = await load(params);
  return { title: id ? m.nameFor('tools', id) : 'Agentic tools' };
}

export default async function Tools({ params, searchParams }: Props) {
  const { m, id } = await load(params);
  const { account, categories, coveredCategories, nameFor, to, toolResults, unsupported, vendors, workflows } = m;
  // Nothing is collected here for this account, so the tab says that instead of listing empty categories.
  if (unsupported('tools'))
    return (
      <Panel title="Agentic tools" kind="tools">
        <NoTools />
      </Panel>
    );
  const { q, keep, source } = await readSearch(searchParams);
  // Vendor comparisons are product knowledge, kept apart from what was observed at the account.
  if (id === 'comparisons' || has(vendors, id)) {
    const open = id === 'comparisons' ? undefined : id;
    return (
      <>
        <Link className="back" href={to('tools')}>
          <Icon name="left" size={14} />
          Agentic tools
        </Link>
        <Panel title="Vendor comparisons" n={Object.keys(vendors).length} meta={'No confirmed use at ' + account.short}>
          <ul className="rows">
            {Object.keys(vendors).map((k) => (
              <VendorRow k={k} selected={open} swap={Boolean(open)} key={k} />
            ))}
          </ul>
        </Panel>
        {source ? (
          <SourceSheet k={source} closeHref={to('tools', 'comparisons')} back={open ? { href: to('tools', open), label: vendors[open].name } : undefined} />
        ) : open ? (
          <VendorSheet k={open} />
        ) : null}
      </>
    );
  }
  const { cards, loose, vendorMatches } = toolResults(q);
  // The order tools appear in on the page, so the inspector can step to its neighbours.
  const keys = [...cards.flatMap((card) => card.findings), ...loose].map(([k]) => k);
  return (
    <>
      <div className="toolbar">
        <p className="toolbar-note">
          Evidence in {coveredCategories()} of {categories.length} categories
        </p>
        <div className="toolbar-end">
          {Object.keys(vendors).length > 0 && <More href={to('tools', 'comparisons')}>Vendor comparisons</More>}
          <Suspense>
            <SearchBox label="Search tools" />
          </Suspense>
        </div>
      </div>
      <div id="tool-results" className="stack">
        {cards.length > 0 && (
          <div className="category-grid">
            {cards.map((card) => (
              <Panel
                title={card.name}
                n={card.findings.length || undefined}
                meta={
                  <span className="category-signals">
                    {card.labels.map((label: string) => (
                      <span key={label}>
                        <Dot signal={label} />
                        {label}
                      </span>
                    ))}
                  </span>
                }
                key={card.name}
              >
                {card.findings.length > 0 && (
                  <ul className="rows">
                    {card.findings.map(([k]) => (
                      <ToolRow k={k} selected={id} keep={keep} key={k} />
                    ))}
                  </ul>
                )}
                {!card.findings.length && !card.checkedVendors.length && <p className="blank">No confirmed tool</p>}
                {card.checkedVendors.map((k: string) => (
                  <p className="category-note" key={k}>
                    <Link className="link" href={to('tools', k)}>
                      {vendors[k].name}
                    </Link>
                    No confirmed use
                  </p>
                ))}
              </Panel>
            ))}
          </div>
        )}
        {loose.length > 0 && (
          <Panel title="Unverified" n={loose.length}>
            <ul className="rows">
              {loose.map(([k]) => (
                <ToolRow k={k} selected={id} keep={keep} key={k} />
              ))}
            </ul>
          </Panel>
        )}
        {vendorMatches.length > 0 && (
          <Panel title="Vendor comparisons" n={vendorMatches.length}>
            <ul className="rows">
              {vendorMatches.map(([k]) => (
                <VendorRow k={k} note={'No confirmed use at ' + account.short} key={k} />
              ))}
            </ul>
          </Panel>
        )}
        {!cards.length && !loose.length && !vendorMatches.length && <p className="empty">No matching tools.</p>}
      </div>
      {source ? (
        <SourceSheet k={source} closeHref={to('tools', null, keep)} back={id ? { href: to('tools', id, keep), label: nameFor('tools', id) } : undefined} />
      ) : id ? (
        has(workflows, id) ? (
          <WorkflowSheet k={id} keep={keep} />
        ) : (
          <ToolSheet k={id} keep={keep} keys={keys} />
        )
      ) : null}
    </>
  );
}
