import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { SearchBox } from '../../../../../components/client.tsx';
import { Icon, More, Panel } from '../../../../../components/parts.tsx';
import { NoTools, SourceSheet, ToolSheet, ToolTile, ToolTiles, VendorSheet, VendorTile, WorkflowSheet } from '../../../../../components/records.tsx';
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
  const { account, nameFor, to, toolResults, unsupported, vendors, workflows } = m;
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
        {/* The heading says once that none of these is in use here, so each tile is a logo and a name. */}
        <Panel title="Vendor comparisons" n={Object.keys(vendors).length} meta={'No confirmed use at ' + account.short}>
          <ToolTiles>
            {Object.keys(vendors).map((k) => (
              <VendorTile k={k} selected={open} swap={Boolean(open)} bare key={k} />
            ))}
          </ToolTiles>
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
  const keys = [...cards.flatMap((card) => card.findings), ...loose].map((tool) => tool.key);
  // The tab is the tools themselves: each category a titled card of tiles, a tile a logo, a name and how
  // firmly the tool is known. A tool is one tile on the whole page, however many teams and people it was
  // seen at, and the count beside a category is the tools in it. What was seen at each team, the sources
  // and the open questions are one click in, in the tool's record.
  return (
    <>
      <div className="toolbar">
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
              <Panel title={card.name} n={card.findings.length || undefined} key={card.name}>
                {card.findings.length + card.checkedVendors.length > 0 ? (
                  <ToolTiles>
                    {card.findings.map((tool) => (
                      <ToolTile tool={tool} selected={id} keep={keep} key={tool.key} />
                    ))}
                    {/* A product looked for in this category and not found in use sits with it, marked as that. */}
                    {card.checkedVendors.map((k: string) => (
                      <VendorTile k={k} key={k} />
                    ))}
                  </ToolTiles>
                ) : (
                  <p className="blank">No confirmed tool</p>
                )}
              </Panel>
            ))}
          </div>
        )}
        {loose.length > 0 && (
          <Panel title="Unverified" n={loose.length}>
            <ToolTiles>
              {loose.map((tool) => (
                <ToolTile tool={tool} selected={id} keep={keep} key={tool.key} />
              ))}
            </ToolTiles>
          </Panel>
        )}
        {vendorMatches.length > 0 && (
          <Panel title="Vendor comparisons" n={vendorMatches.length}>
            <ToolTiles>
              {vendorMatches.map(([k]) => (
                <VendorTile k={k} key={k} />
              ))}
            </ToolTiles>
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
