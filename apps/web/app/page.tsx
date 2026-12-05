import Link from 'next/link';
import { DomainForm } from '../components/live-client.tsx';
import { Icon, Mark, Panel } from '../components/parts.tsx';
import { AppShell } from '../components/shell.tsx';
import { logoClient } from '../lib/domain.ts';
import { markOf } from '../lib/live-model.ts';
import { agentProblem, askAgent, buyingGroup, dayTime, displayName, hosted, HOSTED_NOTE, isActive, listLive, liveBase, plural, runState } from '../lib/live.ts';
import { sample } from '../lib/model.ts';

// Saved accounts and the agent's state are read on every visit.
export const dynamic = 'force-dynamic';
export const metadata = { title: { absolute: 'GTM research' }, description: 'Research an account from its domain.', robots: { index: false, follow: false } };

// Asks the agent which kind of research it will run and whether it is set up, without waiting long when it is down.
// The note is what the entry page says when research would not work as expected, or nothing when it would.
async function agentNote(): Promise<string | null> {
  const reply = await askAgent('/eve/v1/research', { timeoutMs: 2500 });
  if (!reply || reply.status !== 200 || !reply.body?.ok) return agentProblem(reply);
  if (reply.body.ready === false) return 'Research is not set up on this server yet. ' + (reply.body.problems ?? []).join(' ');
  if (reply.body.mode === 'scripted') return 'No model is configured. Research will run the scripted pass.';
  // Research runs, with some lookups skipped. The agent says which and why.
  return Array.isArray(reply.body.warnings) && typeof reply.body.warnings[0] === 'string' ? reply.body.warnings[0] : null;
}

// Where every account starts: a domain to research, the accounts already researched, and the sample account.
// It sits in the same frame as an account's pages.
export default async function Home() {
  // A hosted copy has no agent to ask. Its form opens saved research and says what it cannot do.
  const snapshot = hosted();
  const [accounts, note] = await Promise.all([listLive(), snapshot ? null : agentNote()]);
  return (
    <AppShell home>
      <main id="content" tabIndex={-1}>
        <div className="wrap body entry">
          <div className="entry-start" id="research">
            <h1>{snapshot ? 'Open an account' : 'Research an account'}</h1>
            <DomainForm autoFocus saved={snapshot} example={snapshot ? accounts[0]?.domain : undefined} logoClient={logoClient()} />
            {snapshot ? (
              <p className="entry-agent">
                <i className="dot hollow" />
                <span>{HOSTED_NOTE}</span>
              </p>
            ) : (
              note && (
                <p className="entry-agent">
                  <i className="dot amber" />
                  <span>{note}</span>
                </p>
              )
            )}
          </div>
          {accounts.length > 0 && (
            <Panel title="Accounts" kind="doc" n={accounts.length}>
              <div className="thead saved-head" aria-hidden="true">
                <span className="c-account">Account</span>
                <span className="c-count">People</span>
                <span className="c-count">Org chart</span>
                <span className="c-state">Research</span>
                <span className="c-time">Updated</span>
                <span className="c-chev" />
              </div>
              <ul className="rows">
                {accounts.map((account) => (
                  <li className="row rowlink saved-row" key={account.domain}>
                    <span className="c-account">
                      <Mark mark={markOf(account)} size={28} className="row-mark" />
                      <span className="c-name">
                        <Link className="stretch name" href={liveBase(account.domain)}>
                          {displayName(account)}
                        </Link>
                        <span className="sub">{account.domain}</span>
                      </span>
                    </span>
                    <span className="c-count">
                      <span className="cell-label">People</span>
                      {buyingGroup(account).length}
                    </span>
                    <span className="c-count">
                      <span className="cell-label">Org chart</span>
                      {account.orgChart.status === 'available' ? plural(account.orgChart.rows.length, 'row') : <span className="quiet">None</span>}
                    </span>
                    <span className="c-state status">
                      <i className={'dot' + (isActive(account) ? ' blue pulse' : account.run.status === 'completed' ? ' ok' : account.run.status === 'failed' ? ' amber' : ' hollow')} />
                      {account.bundled ? 'Saved snapshot' : runState(account)}
                    </span>
                    <span className="c-time">{dayTime(account.updatedAt)}</span>
                    <Icon name="right" size={14} className="chev" />
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Sample account" kind="summary" meta="Fictional data">
            <ul className="rows">
              <li className="row rowlink saved-row">
                <span className="c-account">
                  <span className="c-name">
                    <Link className="stretch name" href={sample.base}>
                      {sample.account.name}
                    </Link>
                    <span className="sub">{sample.account.domain}</span>
                  </span>
                </span>
                <span className="grow" />
                <Icon name="right" size={14} className="chev" />
              </li>
            </ul>
          </Panel>
        </div>
      </main>
    </AppShell>
  );
}
