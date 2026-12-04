# Cognition account research agent
Working notes from the December 7 design conversation

## The experience Karim described

A rep gives the Slack agent one company name or domain. For a name, the agent does enough discovery to present likely matches and usually asks for confirmation. For a supplied domain it checks the website and resolves the company identity. Once the account is confirmed, the research job starts. A targeted independent subsidiary gets its own research. Parent-company context can be shown without researching the parent.

Once identity is confirmed, the rep can open the permanent, Cognition-branded account page immediately. The page fills in as evidence arrives. Post the first useful, verified finding in Slack as soon as it is available, even if ownership is still being researched. Update that same message as the agent learns more and keep the permanent page link in it. Contact details fill in on the account page without individual Slack updates. The wording and layout of the summary remain open for experiments.

The page exposes successive levels of detail for each item. A person appears as soon as the agent establishes their identity and relevance. Their role, connection to the project, and supported reporting relationships can appear as those become known. The agent automatically looks up work email and phone for relevant people in the hierarchy, including decision makers. Each field appears when its own lookup resolves. Contact lookup for one person can run while the agent discovers another person or investigates engineering work. A pending or unsuccessful lookup leaves the person and their research visible. For companies, relevant engineering work, posts, repositories and sources can likewise appear as they are discovered.

Each Slack thread retains its account context. Other threads on the same account reuse the same page. On return, the agent reads the existing research, verifies it, and refreshes the page. Attributed factual corrections are shared. Individual writing preferences stay with the rep. A weekly refresh of Cognition positioning, product changes, and customer examples is under consideration.

An ordinary research request covers the full research job. Outreach starts when the rep asks for it. The agent should then be able to draft email and LinkedIn messages using the current research, and use feedback on those messages. A rep who explicitly requests the full outreach workflow should be able to start with just a company. Actual delivery permissions remain open.

## The account in Slack

What is built of the experience above, in `apps/agent` (`agent/channels/slack.ts` and `lib/slack-*.ts`).

A rep mentions the app with one company domain. The app posts one card in the thread under that message, and the thread is that account's from then on. For a domain nobody has researched the card offers to research it. For a saved account it shows what the record holds to act on. Research on the card, or Refresh on a saved account, is the confirmation. The card is then rewritten in place as the record fills, and it links to the account page at `/accounts/<domain>` from the moment a record exists.

The card is slim. It has a header with the company's name, the strongest finding with one link to its source, the one person to start with and what to raise with them, and the buttons: Open account, and Refresh once the run has closed. While a run is open a progress block lists the run's parts, and the first finding appears as soon as it is saved, before a contact is recorded. Until the record names someone, one line of the buying group stands where the contact will be. There are no grey lines of metadata: the company's facts, the rest of the buying group, the other findings, the tools, the counts and the run's times stay on the account page.

| Rule | How it is held |
| --- | --- |
| Slack starts the run the page starts | Both call `startResearch` (`lib/research-start.ts`): the same readiness check, daily limit and admission under the account's lock, and the same request. Slack hands the request to the research channel, which sends it to the account's own session address under the run's id. A refresh from the page afterwards continues that session. |
| One card, one message | A thread's record (`slack-threads/<channel>-<thread>` beside the accounts) holds the card's message. A message Slack delivers twice, a second mention and two mentions at once post one card. Every later state is an update to that message. |
| The card is the record, and only what a rep acts on | `lib/slack-report.ts` draws it from the saved account and nothing else, in the record's own words: one finding, one contact, and the way to the page. A part the record does not hold is left out. A run that failed, was stopped or found nothing says so in the body. Contact details are never drawn. There is no sample content: a domain with no record shows that it has none, and the agent has no tool that returns a sample. |
| Following costs nothing and starts nothing | A durable follower (`lib/slack-follow.ts`) reads the record every few seconds and updates the message only when what it would show has changed. It asks no provider and never touches the run. It ends when the run has closed, when a newer follower holds the card, when the card is gone, or after an hour. |
| A failed update is tried again | A rate limit or a dropped connection is one failed look, and the next look sends the card. The review workspace accepts the progress block (checked on 9 December 2026). A workspace that refuses it gets the card with progress as text, which stays that way for the thread. |
| A run that stops reporting is not shown as at work | A run still marked open that has saved nothing for twenty minutes is read as the account page reads it: the card says research stopped responding and offers the button again. By then a new request replaces the run (`startResearch` waits fifteen minutes), and the silent run is closed as failed in the history. |
| Slack ships with the release | The Slack route is part of the production deployment that serves the pages and the research route, and the [Slack ingress](../apps/slack-ingress/README.md#the-target-is-production) forwards to the production domain. A run at work stays in the deployment that started it. The next run starts in a session of the new release, from Slack as from the page. |
| A thread question is answered from the record | A later message in the thread goes to the account agent with the account named. It reads the record with `review_account` and can draft through `outreach`, and the drafts are its reply in the thread: nothing is sent to anyone outside it. It starts no research: that is the card's button. |
| A message needs no mention | The app hears what people write without tagging it, in the channel and in any thread (`lib/slack-ambient.ts`). Each such message reaches the agent as a quiet turn, and the agent decides who it is for before it does anything. Clearly for the agent: it answers in the account's thread, and for a clear request naming a company's domain it posts that account's card under the message, as a mention would. Talk between people, and anything unclear, ends with `no_reply` and leaves nothing in the thread. A message that mentions a colleague or a group, and anything an app wrote, gets no turn at all, and a message that mentions the app is answered once. The card still only offers research: the rep's click starts it. |
| A quick search fills what the record lacks | For a thread question the record cannot answer, the agent may search the web through AI Gateway, asking for Parallel's fast `turbo` mode with each call. Its answer says which part is the saved record and which is a search, with the address of each page. A search saves nothing. Research searches as before, and publishes only what it has read. |

Naming the account and confirming it run no model, so the card appears at once and a server with no model can still research from Slack. A question in a thread needs a model.

Not built yet: resolving a company name to a domain with a confirmation, Slack updates when contact fields resolve (by design they stay on the page), draft and feedback controls on the card, and showing what changed on a return visit.

## Logos, profile photos and sources

The account header uses Context.dev Logo Link with the confirmed account domain. The image URL is `https://logos.context.dev/?publicClientId={publicClientId}&domain={domain}&type=icon&theme=light`. Logo Link supplies a monogram when it has no logo. [Logo Link](https://docs.context.dev/brand/logo-link)

People rows, org-chart nodes and person details reuse the photo for the matched person. The planned Deepline person-enrichment Play looks up the confirmed LinkedIn URL with Crustdata Person Enrich and reads `basic_profile.profile_picture_permalink` when present. The person appears immediately with initials until a photo is available. Photo, email and phone resolve independently. [Crustdata Person Enrich](https://docs.crustdata.com/person-docs/enrichment/reference)

For X posts, display the actual author's handle and X avatar. A matched Crustdata profile can supply `social_handles.twitter_identifier.slug`, as a candidate only: it is not the person's handle until a public page confirms it (see “Whose an X handle is” below). Use X user lookup with `user.fields=profile_image_url` for the account and avatar. Use xAI X Search to discover relevant posts, retaining the author and original post link. An unresolved handle or missing photo leaves the fallback visible. [X user lookup](https://docs.x.com/x-api/users/lookup/integrate) · [xAI X Search](https://docs.x.ai/developers/tools/x-search)

Keep source links and dates with the relevant intent signal or post. Omit the standalone Sources panel and navigation tab. These provider calls describe the intended integration. The Paper examples use fictional identities and sample portraits.

## Reporting lines

Reporting lines come from The Org and from nowhere else. When the agent asks for the tree in a research run or a refresh (the `read_reporting_tree` tool, or the scripted pass, which lists it as a step), the server asks The Org once for the account's domain (`GET https://api.theorg.com/v1.2/companies/org-chart?domain={domain}&section=orgChart`, with the server's `THE_ORG_API_KEY` in the `X-Api-Key` header) and saves what comes back as the account's `orgTree`: each position, the manager id The Org gave it, the request it came from and when it was read. A run in which nobody asks keeps the tree the account had, or none. The tree is drawn on the overview and on the Org chart tab as an expandable chart, above the roster of people the account already holds.

The tree adds nobody to the account and moves nobody. A position on it cannot be published into the buying group. A position is joined to a person or roster row already on the account only when the whole name matches and exactly one position, at most one person and at most one row carry that name. Anyone The Org names differently, or does not name, stays where they were and is listed as having no reporting line stated. A manager is never read from a tier, a title, the order of a list or anything a model writes.

A slow or failing answer is retried within the read. A refusal, a missing chart or a server with no key is recorded as the lookup's result on Activity. A refresh that cannot read the tree keeps the one already saved, with the date it was read. An account saved before the tree existed gets one when a refresh asks for it.

To add a tree to one saved account without a research run, use `npm run org-tree` in `apps/agent`. With `--from` it takes the tree from a saved response of the request above and calls no provider. It changes the account's tree and nothing else, never creates an account, and writes only with `--write`.

```zsh
npm run org-tree -- tldraw.com --from /path/to/saved-response.json
npm run org-tree -- tldraw.com --from /path/to/saved-response.json --write
```

The command writes to whichever account store its environment selects, as the apps do: the local files by default, or the hosted store when it is run with `ACCOUNT_STORE=blob` and that store's `BLOB_READ_WRITE_TOKEN`.

## Enrichment is asked for, never launched

Every enrichment step in a run is one the agent called a tool for. Nothing is looked up because a turn ended, because an outcome was recorded, or as a side effect of another lookup. The account agent and the buying-group specialist have the same four tools, and the scripted pass runs the same operations as a fixed play with each step written out.

| Step | Tool | What it does | What holds its spend |
| --- | --- | --- | --- |
| Contact cards | `enrich_buying_group`, and `enrich_contact` for one person | Work email, phone and portrait for published people. The caller names the fields. The group play works three people at a time, the ones named in `priority` first, and hands back how the group stands after each round. | `RESEARCH_MAX_EMAIL_LOOKUPS`, `RESEARCH_MAX_PHONE_LOOKUPS` and `RESEARCH_MAX_PHOTO_LOOKUPS` for the run. A field is looked up once in a run, whoever asks. |
| Reporting tree | `read_reporting_tree` | One request to The Org, saved as the account's tree. | One request in a run, whoever asks. |
| Roster photos | `enrich_roster_photos` | Launches the photo pass over the org chart rows and returns at once. The pass carries on after the call and after the run, a batch at a time. | `ORG_PHOTO_BATCHES_PER_RUN` and `ORG_PHOTO_GAP_LOOKUPS`, counted on the run the pass was launched in, so a second launch in the same run gets only what the first left. |
| Photos a people list arrives with | `read_org_chart` with `copyListedPhotos` | Copies the photos while the links are in hand. The links are never kept, so the caller has to say yes or no with the read. | No provider cost. Up to a minute of the read. |
| Where the account stands | `review_account` | Reads the record: the buying group and each person's fields, the allowances left, the roster and its photo pass, the tree, and what a step could still do. | Nothing. It asks no provider. |

What a run does not ask for is not done. When the run closes, a contact field nobody looked up is shown as not looked up, an account with no tree shows none, and rows without a photo show initials.

A refresh starts a new run with fresh allowances and the same rule. The agent reads where the account stands first, sees what an earlier run left (fields that missed or were never tried, a tree not read, rows waiting, a photo pass that stopped on an error) and chooses what to take up. A run that stopped part-way is replaced by the next refresh, and nothing it left unfinished resumes by itself. A photo pass that is already at work is joined by a second launch, never doubled.

There is no HTTP route for the photo pass. `POST /eve/v1/research/photos` was removed: it was described as a resume, but it started a new pass for any saved account with rows waiting, with the server's whole budget and no run to count it on, and nothing in the web app called it. A pass that paused is taken up by the next run in which the agent calls `enrich_roster_photos`, within that run's allowance. Outside research, the only way to look up photos is the operator's own command, `npm run photos` in `apps/agent`, which runs what its flags say and nothing more.

## Signals, agentic tools and the recommended outreach

The account agent starts two specialists in the same step, so they work at the same time: `buying_group` finds people, and `signals` researches what public sources show about the company’s engineering work and which agentic tools its teams use. Each call to a specialist is an Eve task, which is what makes the two run together. The account agent waits for both, reads the record back, and writes the recommended outreach itself. A third specialist, `outreach`, is no part of this and is described further down.

The signals specialist chooses how to search. For a small company it searches directly. When two or three lanes are independent (repositories, engineering writing, what people said in public) it hands each to a `scout`, a nested agent, in one step. Scouts started in one step run at once, each as its own task, and return the sources they read. A scout has no tool that writes to the page. The specialist puts what they bring back beside its own results, interprets it, and publishes.

Three rules hold in code (`apps/agent/lib/signals.ts`), whatever a model writes:

| Rule | How it is held |
| --- | --- |
| A source is one the server read | Before a finding or a tool is saved, each source is confirmed and kept only if the quoted passage is in it. A page is fetched again. A page that needs a sign-in (LinkedIn) is confirmed against a receipt: what a provider search of the same run returned for that address. A source that cannot be confirmed is left out with the reason, and a finding with none left is not published. |
| What a company sells is not what its engineers use | Every source says how it stands to the company. A product integration or a marketing page supports no level of adoption and is never saved with a tool. Use, a pilot, an evaluation or a decision against need the company’s own engineering voice. A job post supports “mentioned”. A vendor’s customer page or the press supports “reported”. A repository counts as the company’s only when its GitHub organisation is confirmed. |
| Reading is bounded | Only https pages on public host names are read, through Eve’s own `web_fetch`, which checks every address a redirect leads to. The open fetch tool is switched off for the specialist and its scouts. GitHub’s API and X’s embed service are fixed hosts. A run allows `RESEARCH_MAX_SOURCE_READS` page reads (60) and `RESEARCH_MAX_GITHUB_READS` GitHub requests (30). |

A finding carries every source it rests on: the address, the date the source itself states (never the day it was read), the passage, the author, and who or what the passage supports. The same finding is never listed twice: a second source joins the first. On the page the strongest current finding leads and the rest follow by date. A tool is one record per tool and team.

Search runs through the model’s provider (`web_search`, AI Gateway’s Parallel search by default), so it needs no key. Some sources are optional, and the specialist uses each when its tool is there: `search_linkedin` and `search_job_posts` (Crustdata through Deepline), and `find_x_handles` with `search_x_posts` (xAI, `XAI_API_KEY`). Each of those tools keeps what the provider returned as receipts on the run (`keepReceipts`), which is what lets a LinkedIn post be cited. `GITHUB_TOKEN` is optional and raises GitHub’s request limit.

`search_x_posts` is asked in two ways (`apps/agent/lib/x-signals.ts`). With no `query` it is a survey: it reads what each person of the buying group wrote about their own work over three months, with no topic, one person to a request. That is how work nobody knew to ask about is found, since a question about one subject returns nothing from a person whose work is another. With a `query` it searches for posts that bear on one thing, which the specialist asks once a survey post or another lane has given it something to ask. A survey is saved per person, so one made again in a run reads only the people it has not read: someone published or verified since, or someone whose request failed. A run allows `RESEARCH_MAX_X_SEARCHES` requests to xAI (12): one for each person surveyed, and one for every three handles a question covers.

A search that ends with no post is one of two things, and they are kept apart. `no_hits` is said only when xAI’s answer shows a search behind it: a count of searches, a search among its steps, or a cited post. When xAI answers with an empty list and none of those, the result is `unconfirmed`: an attempt that was asked and paid for, which says nothing about what was posted. It is saved like any completed search, so the same search is handed back in the run and xAI is not asked again. It is not counted as a person read: a survey lists it apart from the accounts it read, `coverage` moves the handle from `searched` to `unconfirmed`, and `buyingGroupOnX` lists the person under `postsUnconfirmed`, never under `postsNotRead`, so neither agent is sent to ask again for an answer the record already holds. A search saved before this status existed, as `no_hits` with `lookup: "unknown"`, is read the same way.

**Whose an X handle is.** A handle is searched, and a post on it is read as somebody’s own words, only when this server has itself read something independent that ties it to the account (`apps/agent/lib/x-authorship.ts`, kept word for word in `apps/web/lib`). That is a page of the company’s own site that links the handle as the company’s or under one person’s name (`find_x_handles`), or a public page that ties it to one person (`lib/x-identity.ts`): the GitHub profile the company’s own page links under their name, or that of a public member of the company’s confirmed organisation who shows their exact name, when it states the handle or links a site that does. Failing those, the X account’s own bio counts only when it links the very site that GitHub profile gives and names the company. A matching name, a handle that looks like the name or the GitHub login, and two sources that agree confirm nothing.

What a provider’s profile of a person states is a candidate and no more. The index can be out of date or a namesake’s, the handle may have passed to somebody else, and a second index that agrees can be a copy of the first, so the profile lookup suggesting the same handle does not confirm it either. A candidate is saved with the provider it came from, is not shown to a model, is not searched, and makes no post anybody’s. `check_x_candidates` (`lib/x-candidates.ts`) checks every candidate against those public pages. It asks no provider and buys nothing, so a candidate saved in any run is checked on any later one, and again on every refresh. One it confirms becomes a verified handle that stands on the page, with the provider that first suggested it kept beside it. One it does not confirm stays a candidate, said to be unconfirmed.

The same rule reads what was saved before it was held, and nothing is migrated for it. A finding or a tool that cites a post on X as the company’s or an employee’s own words, on a handle the account holds only as a candidate, was attributed on a provider’s word. It is withheld whole from `review_account`, from the outreach brief and drafts, and from the page, and a recommendation that rests on it is withheld with it. The saved record is not changed, and it is read again as soon as the handle is confirmed. A finding published again from sources that stand is saved without that post.

The buying group is published while the signals specialist works, so a person can be published after its last lookup or survey. `finish_signals` and `review_account` both return `buyingGroupOnX` (`apps/agent/lib/x-coverage.ts`), which keeps three things apart for each published person: whether they have a verified handle or a provider was asked for one, whether they have been through the separate professional profile lookup (`discover_x_profiles`), and whether a survey of the run read their posts. That lookup is owed to every published person, also one who already has a verified handle, so a handle or a finished survey never counts as the lookup having been made. Its standing follows the lookup’s own rule (`discoveryStep` in `lib/x-discovery.ts`): an outcome counts only while it stands, which is a month, and one that did not finish is never read as made. `discoveryNotMade` and `discoveryRetryable` name who the specialist can still reach. `discoveryStillOpen` names anyone whose lookup cannot be finished in the run, because it was tried as often as it will be or `RESEARCH_MAX_PROFILE_LOOKUPS` is used, and both agents report those as open. On a server that is not set up for the lookup, nobody is owed it and nobody is listed. The specialist reaches whoever is listed before it finishes, and the account agent sends it one short follow-up when someone was published after it had finished.

Cognition’s own guides are mounted for the specialist as skills, from the one copy under `agent/skills` (`lib/signal-guides.ts`): use cases and proof, the ICP fit signals, and the names of competing tools. They are ideas for what to search for. Nothing in them is evidence about an account, and nothing from them is published.

The overview’s Recommended outreach is the account agent’s own reading of both results: one published person and one or two sentences on what to raise with them, with the findings it rests on linked. A reason to write now is recorded only when one named source of a cited finding supports it, and it is shown only for as long as that source carries it (below). The person need not be the author of any source. It is a note for the rep. Research drafts no message. Drafts are a separate request (below).

### How long a finding stays worth raising

Nothing stays timely for a fixed time. The first version let every recent source carry a reason to write now for 92 days. Karim’s note on it: “i guess its actually case by case for the signal but i imagine for quite a few things theres like a 3 month cutoff but yea even then certain things at 3 months are too stale and its like max 30 days or something”. So the length is a judgement made for each finding, by the agent that read its sources, and code holds only the edges of it (`apps/agent/lib/signals.ts`).

| Question | Whose judgement | What code holds |
| --- | --- | --- |
| Is the work still open? (`state` on a finding) | The signals specialist, from the latest source it can find, on a first pass and again on every refresh. | A finding recorded as `resolved` stays as a record. It never leads the Signals list, where it keeps its place by date among the rest, cannot be named the strongest, is read after the open ones by the account agent and in the drafting brief, and no reason to write now can be recorded on it. A reason already saved on it is withheld from the page, the account agent and the drafting brief from that moment, whatever date it was saved to run to. |
| How long is it worth raising? (`usefulDays` on a finding) | The signals specialist, for that finding: a week or two for what moves fast, about a month for most things, two to three months for slow work a source shows still open. There is no number per kind of finding. | Whole days from 1 to 92, counted from the date the source itself states, never from the day it was read. 92 is the most a source’s date alone carries. A finding nobody judged is read under 30 days, so what was not thought about ages early. |
| How long does a reason to write now stand? (`whyNow.usefulDays`, or `whyNow.event`) | The account agent, for that reason: fewer days than the finding when the reason moves faster than the work behind it. | Never more days than its finding has. An event the source’s own passage states, such as a deadline, holds the reason until the event has passed, however old the source. The moment it runs to is worked out once and saved as `until`, and the page compares that one moment. |
| How does a finding stand on a later day? (`timing`) | Nobody’s: it is read from the record on the day asked (`findingTiming`): `current`, `due`, `aged`, `resolved` or `undated`. | `review_account` gives it to the account agent and `read_brief` to the outreach specialist, with what it means for the copy. It refuses nothing. A draft whose cited findings have all aged is saved with a `timingNote` for the rep, and a brief with nothing current says the research needs a refresh. |
| Which finding leads when the rep comes back? | The signals specialist names one when it finishes (`top`). | The named finding leads only while it stands. The rule for that is one file with no imports, `finding-end.ts`, kept word for word in `apps/agent/lib` and `apps/web/lib` because the apps deploy apart, with a test that holds the two copies identical. A finding stands until the moment saved with it (`currentUntil`, worked out by that rule when the finding is saved). Once the named finding no longer stands, the best of those that do leads in its place: no refresh, no provider. When nothing stands, nothing leads and no row carries the top tag. A finding that no longer stands stays in the list, by its date, and still opens with its sources. A finding no source dates to a month or a day stands at no time: it is listed and does not lead, whoever named it. |
| What happens to a saved reason when its finding is confirmed again? | Nobody’s. | A reason cannot outlast its finding. Confirmed for fewer days, the saved reason is cut to those days from the same source’s date. If the finding no longer holds the source, or the source no longer states the date or the event the reason was recorded on, the reason ends at once. It is never lengthened and never moved to another source. Only its `until` changes, which is what the page and the brief compare: the words stay on the record. |

Two things keep a finding current past its days: a later source, from whose date the days count again, or a day it falls due that is still ahead. A page read again on a refresh is not a later source.

A day counts as stated only when a passage writes it as one date (`statesDate` in `finding-end.ts`). The same check holds a finding’s due day and the `event` of a reason to write now:

| What the passage says, for 11 December 2026 | Stated? |
| --- | --- |
| “Regression testing is due December 11.” on a page dated 20 November 2026 | Yes. The year follows from the page’s date: the next such day after it was written. |
| “We evaluated 11 vendors in December. The pilot ended on November 30, 2026.” | No. A number, a month and a year that only share a passage are not a date. |
| “We completed the migration on December 11, 2025.” on a page dated 10 January 2026 | No. A year written with the date is the year meant. |
| “We completed the migration on December 11.” on that page | No. With no year written, words that tell of the date as over mean the one before the page was written. |

Whether words look ahead or back is read from the verb nearest the date and no further. In doubt the day is not stated, and the finding is read by its source’s date and its own days, so an unsupported date makes nothing more pressing than its source does.

Records saved before this are read as they are and not rewritten. A reason saved under the earlier 92 days keeps the `until` it was saved with. Two saved moments are checked again on each read, with no research and no provider: a `currentUntil` that is the end of the finding’s own `date`, which is what a due day was saved as, and the `until` of a reason recorded on an `event`. Each is kept only while a passage on the record still states that day. Where none does, the finding is read by its latest source and the reason is withheld.

A finding saved before `currentUntil` was kept has none, and is read by the same rule from what it does hold, so an old account does not go on leading with what it found long ago:

| What the old record holds | How long it stands |
| --- | --- |
| A source dated to a day or a month | Thirty days from the end of that day or that month, taking its latest such source. Thirty is the default for a finding nobody judged, and no other number is chosen for it. |
| A `date` later than every dated source, which a source’s own passage states | Until that day is over, however old the source. A date no passage states holds nothing up, and the finding is read by its sources. |
| Only a source dated to a year, or no dated source | At no time. It is listed and can be opened, and it does not lead. |

The day a record was read, confirmed or refreshed is never asked. The page, `review_account` and the brief all read an old record this way, so they agree on what leads and on how each finding stands.

## Outreach drafts and feedback, on request

A third specialist, `outreach`, drafts one email and one LinkedIn connection note to one published person. It runs only when a rep asks for drafts or gives feedback on one. A research or refresh request never reaches it. On the account page it is asked only by “Draft outreach” under the recommendation, described below. It reads the saved records, researches nothing and sends nothing.

| Request | How | What happens |
| --- | --- | --- |
| Drafts for a researched account | `POST /eve/v1/outreach` with `{ "domain", "person"?, "note"? }` | The agent delegates to `outreach`. No research run is opened and no provider is asked. `note` is the rep’s direction for this one draft. It is followed once and never kept as feedback. |
| A draft for one person, asked by several callers at once | `POST /eve/v1/outreach` with `{ "domain", "person" }` and nothing else | The first caller opens the request and starts the turn. A caller that posts the same while it is `open` is answered with the same `request` and `joined: true`, and no second turn starts. A post with a `note` or `feedback` always opens its own request. |
| Feedback on a draft | `POST /eve/v1/outreach` with `{ "domain", "feedback" }` | The feedback is kept and a new version is drafted. |
| Research and drafts together | `POST /eve/v1/research` with `{ "domain", "outreach": true }` | The usual run, then drafts to the recommended person. The account page never sends the flag. |
| Read the result | `GET /eve/v1/outreach?domain=` | Every saved version a rep may read, each feedback note with the drafts it shaped, and each request with how it ended. A version that cites a withheld finding is kept and not read back. |

A `POST` answers with `request`, the id of what was asked. The readback lists it under `requests`, the latest first, and a caller waits only while its `status` is `open`:

| `status` | What it means |
| --- | --- |
| `open` | The turn has not ended. `drafts` already lists a version saved so far. |
| `drafted` | The turn ended and saved the versions in `drafts`. |
| `no_draft` | The turn ended and saved none. `reply` is the agent’s closing answer, which says why. The earlier version is still the copy. |
| `failed` | The turn failed, or 15 minutes passed with no end reported. `error` says which. |
| `cancelled` | The turn was stopped. |

```zsh
curl -s -X POST localhost:4317/eve/v1/research -H 'content-type: application/json' -d '{"domain":"example.com","outreach":true}'
curl -s -X POST localhost:4317/eve/v1/outreach -H 'content-type: application/json' -d '{"domain":"example.com","feedback":"Shorter, and lead with the deadline."}'
curl -s 'localhost:4317/eve/v1/outreach?domain=example.com'
```

Six rules hold in code (`apps/agent/lib/outreach.ts`), whatever a model writes:

| Rule | How it is held |
| --- | --- |
| A direction is not feedback | Which of the two a rep’s words are comes from the field the caller used, `note` or `feedback`, and the route records it before the turn starts. While a session is answering a request, `record_feedback` keeps only what the rep posted as feedback: the same words, saved as posted, about the person they were posted about. A direction is refused, however it reads and whether or not an earlier draft exists, and so is anything else a model passes, also when feedback was posted beside it. The brief hands the specialist the rep’s words as posted, in `asked`, named for what they are, and only those that bear on the person the brief is for. A request belongs to the account’s session on the release that took the post: a session on another release is not handed it, is not held back by it, and adds no draft to it. Feedback that reaches the agent with no request on record is still judged by the agent. |
| A draft is to a person on the page, about something the page holds | The contact is a published person, addressed from the record. Every draft cites at least one published finding. An account with none gets no draft. The address on a draft is one at the account’s own domain. Any other address a lookup returned may be personal and is left off. |
| A figure is one a cited source states | Each number in the copy has to be in a cited finding, the company’s facts, or the one proof quoted, and that proof has to be in Cognition’s knowledge word for word. Lengths follow the messaging guide. |
| The knowledge is the current one | The brief carries `currentKnowledge()` (`lib/knowledge.ts`): what Cognition’s own pages have changed since the skills were written, and how recently they were checked. A proof can be quoted from a skill or from an update’s passage. A proof that an update has changed or retired is refused, with what replaced it. Each draft records the skills’ date and the freshness it was checked at, and says so to the rep when the pages were not checked recently. |
| Feedback shapes the copy and supplies no fact | A note is the rep’s words, for one account or for every account. The brief lists the notes that apply, a draft lists the ones it followed, and each note lists the drafts that followed it. Notes are never read when a draft’s claims are checked. |
| Prose changes wording only | `polish_draft` is optional and comes after a draft is saved. It takes a person’s key and no text, so Prose is sent the saved email body and note, which is what the rep reads, and nothing else. A rewrite passes two gates. The first is mechanical: every name, figure and link still there, none added, nothing negated, most of the words the same. What passes is saved as a candidate and is not the copy. The second is the outreach agent’s own comparison of each statement and qualifier with the draft and the cited evidence, settled through `review_polish` as accept, refine or decline. Until then, after a decline, and whenever Prose is not set up or fails, the draft as written is the copy. Prose is asked once and no person is asked. |

Drafts and notes are their own documents beside the accounts (`outreach/<domain>.json`, which also holds the requests, and `outreach/feedback.json`). The account record is untouched, and the account page reads the drafts only for the popup below.

### Draft outreach on the account page

Under the overview’s Recommended outreach, “Draft outreach” opens a popup with an email and a LinkedIn note to the recommended person. The rep copies either one. Nothing is sent and no mailbox is connected.

| Account | Where the draft comes from |
| --- | --- |
| Researched from a domain | The latest version the specialist saved for the recommended person. `GET /accounts/<domain>/outreach` reads it from `outreach/<domain>.json` in the store, and `POST` asks the agent through `POST /eve/v1/outreach` with that person. The popup then reads again until the request is no longer `open`. |
| The sample | Its fixture: the draft the first signal the recommendation cites carries for the person. |

The rules for the route are in `apps/web/lib/outreach.ts`:

- The person is the one the page recommends, read from the record. A request cannot name anyone else or add a direction.
- A saved draft is shown only while the page still holds every finding it cites. One that cites a finding a refresh dropped, or one withheld since, is not shown.
- Opening the popup for a person nobody has drafted for asks for a draft once. After that a new one is written only on “Redraft”, “Try again” or “Write draft”. A request made while one is being written joins it.
- A request that ended with no draft shows the agent’s reason, and a failed one shows the error, each with a way to ask again.
- A read-only copy has no agent. It shows a draft saved with its snapshot and starts none.

Prose is on when `PROSE_API_KEY` is set, and that is its only setting. `lib/prose.ts` posts to `https://api.slashy.com/v1/chat/completions` with the model `prose`, as its [API reference](https://labs.slashy.com/docs/api-reference/create-a-chat-completion) gives them. The address and model are fixed in code and a redirect is not followed. Copy that holds an email address, a phone number, something shaped like a key, or working notes is not sent.

The mechanical gate alone is not enough. Prose turned “With regard to the Atlas migration, are the 12 services on the agenda for Monday?” into “Are the 12 services part of the Atlas migration on Monday?”: the same names, figure and day, with Monday moved from the agenda onto the migration. That case is the regression test in `test/outreach.test.mjs`. In the readback, each draft’s `copy` is what a rep uses, and `polish.candidate` is only what Prose returned.

The change check compares the proof, since every figure about Cognition reaches the copy through it. A retired claim the copy makes in its own words, with no proof quoted, is not caught in code: the brief and the specialist’s instructions carry that.

On the account pages, Intent and Posts are one tab, Signals. Addresses under `/intent` and `/posts` redirect to it.

## Personas plan the search and prove nothing

The buying-group specialist plans its role searches from Cognition's ICP and persona guide. There is one copy of the guide, `apps/agent/agent/skills/cognition-icp-personas/SKILL.md`. The account agent loads it as a skill, and the specialist, which cannot load its parent's skills, mounts the same file as a skill of its own (`agent/subagents/buying_group/skills/cognition-icp-personas.ts` imports its text at build time). Edit the guide once and both agents read the change.

On a first pass the specialist loads the guide and its own method skill, `cognition-buying-center`, before its first role search. The method fits the guide to the account: it reads the size and shape of the engineering team from the company facts and the org chart, decides which rows of the buying-center map this company plausibly has as separate jobs, refines a search that missed, and ranks the people found. A small team gets a small group, with one person plausibly holding several roles. It is not given an enterprise buying group.

A persona is a hypothesis about the account. It is never evidence of authority, of a reporting line or of a fact about the company. A title that matches a persona still gets a title-based role, and reporting lines still come only from The Org.

Personas stay internal. The specialist says which persona led it to someone in its reply to the account agent, and nowhere a rep reads. A person's Context line on the People list is two short plain sentences, about 15 to 25 words: what the person does, from their title and any source about them, then why a rep would reach out, worded as one question to ask because it is not yet verified. The first-contact rationale adds the one unknown that matters most. This is guidance in the specialist's instructions, its method skill and the tool descriptions. Nothing validates the text, because a source fact can legitimately contain the word (a company called Persona, for one).

The scripted pass, which has no model, writes the same shape from what its lookups returned: the title, the company, and the search question the person matched (`scriptedContext` in `lib/roles.ts`). It states no responsibility the title does not.

## Searching people by what they do

The buying-group specialist has two ways to find people. `find_people` is the role search: Deepline's company-to-contact play, which matches titles at the account's domain. `find_people_semantic` is a search of professional profiles for one sentence about the work, for a responsibility that titles hide or that the company words its own way. The specialist decides when a question warrants it and may ask the same question both ways. It is a second search and never a replacement.

The semantic search is Exa's people search, run as Deepline's atomic `exa_search` tool on the organisation's connected Exa key (`lib/semantic-people.ts`): `category: "people"`, `type: "neural"`, the sentence with the company's name and domain in it, and highlights. It is a tool and not a play, so no play file is added and no saved play has to be deployed, and it is run without `--max-credits`, which the CLI accepts for plays only. One call returns at most ten profiles, and a run sends at most `RESEARCH_MAX_SEMANTIC_SEARCHES` calls (four unless set).

Crustdata's semantic person search was the first choice and is not used. Deepline rejects the `search` and `mode` fields of `crustdata_v3_person_search` before the request reaches Crustdata (`VALIDATION_ERROR`, "Unexpected field"), and no Crustdata key is held outside Deepline. If Deepline starts accepting those fields, the search could be held to the account's domain by an exact filter, which Exa cannot do.

Because Exa cannot be held to a domain, a profile's employer is a name on the profile. That is never taken as employment:

| A returned profile is | When | What the specialist can do |
| --- | --- | --- |
| `people` | It is a person already on the account whose record carries evidence of current employment, matched on the LinkedIn profile. | Publish by key. What the profile says of the position is kept as one line of evidence. |
| `roster` | It is an org chart row that confirms the person works there: any ZoomInfo row, or a people-list row the index marks as current staff. | Publish by the row id, through the same check any row is published under. |
| `leads` | Nothing scoped to the domain has returned the person, or the row is an investor, an adviser, a contractor or an unconfirmed match. | Nothing yet. A lead is saved on the search and never among the people, so it cannot be published. |
| `leftOut` | The profile shows no current position at the company. | Nothing. |

A match on the name alone is accepted only when the profile states a current position at the company, exactly one person or row carries the name, and no second profile disagrees. It joins a profile to a row or a person and writes nothing to either.

To confirm a lead, the specialist asks `find_people` for the title shown or reads the org chart, then calls `find_people_semantic` again with the same query. That second call searches nothing: the profiles saved the first time are read against the account as it now stands.

A fit to the search is retrieval evidence and nothing more. The search sets no buying role and adds nothing to `foundBy`, and a person found this way is published with the role their title supports, like anyone else. A search that fails is reported with what Deepline said and may be tried once more. After two failures, or when the search is not available to the server at all (no Exa connection, for one), the run stops asking. A semantic question is never answered by a search on titles or keywords.

## The research model

The account agent and the buying-group specialist run the same model with the same settings (`lib/agent-model.ts`, from the choice in `lib/model.ts`). On a deployed server that is GPT-6.2 Sol through AI Gateway (`openai/gpt-6.2-sol`), at medium reasoning, on OpenAI's Ultrafast service tier.

| Setting | How it is sent | Why this way |
| --- | --- | --- |
| Model | The Gateway id `openai/gpt-6.2-sol` as the agent's `model`. | The deployment reaches AI Gateway with the project's own identity and needs no key. |
| Reasoning | `reasoning: "medium"` on the agent. | Eve passes it with each model call as the AI SDK's own reasoning option. The one exception is Eve's own recovery: a reply that came back empty because it ran out of output is asked for once more at low. |
| Service tier | `modelOptions.providerOptions.openai.serviceTier: "ultrafast"`. | Ultrafast is OpenAI's `service_tier: "ultrafast"`, a tier of its own. Eve and the Gateway client send OpenAI's provider options to Gateway untouched, and the OpenAI adapter sends this one as `service_tier`. Gateway's unified `gateway.serviceTier` accepts only `flex` and `priority` and replaces the provider's tier when it is set, so it is left unset. |

The tier is asked for by its exact name. Nothing substitutes priority, the SDK's `fast` alias for it, or the `openai/gpt-6.2-sol-fast` catalog model. If Gateway or OpenAI refuses the tier, the model call fails and the run is recorded as failed with that error. [OpenAI Ultrafast mode](https://developers.openai.com/api/docs/guides/ultrafast-mode)

`RESEARCH_MODEL` names another choice: `scripted` for the fixed pass with no model, `openai:gpt-6.2-sol` for the same model and settings on `OPENAI_API_KEY` without Gateway, or any other Gateway id or `anthropic[:id]`, `openai[:id]`, `chatgpt[:id]`, which run as named on the provider's defaults with no reasoning or tier set. With no `RESEARCH_MODEL`, a server that has `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` uses that key before Gateway, and a machine with no credential runs the scripted pass. Eve reads the agent's model when it builds, so a changed setting takes effect on the next deployment.

`GET /eve/v1/research` reports the choice as `model`, `reasoning` and `serviceTier`, and each run record keeps the label it was admitted with, for example `openai/gpt-6.2-sol via AI Gateway, medium reasoning, ultrafast tier`. These are what the server asks for. The tier a call was actually served on is in the provider's response.

## Engineering tools and competitive context

Research the team's engineering workflow alongside its firmographics. Record the tool, team or repository, local or hosted execution, who initiates work, who reviews it, adoption scope, dated evidence and any unresolved questions. A tool mentioned by an employee, a bounded pilot and a production default have different implications. Preserve the original product name on dated evidence.

The compact account view should answer which tools a team uses, whether it is evaluating them, and what a named user or buyer has said about the experience. Record an assessment with its speaker, date and scope. A merge rate is an outcome; it does not tell us whether the buyer likes the tool or wants to switch. Unknown use and a confirmed decision to decline a product are separate states.

A post can substantiate several facts while keeping a single evidence record. For example, a platform lead's dated account of a Droid pilot can update the tool's usage and feedback fields. If the lead also says the team will select a vendor next month, that decision is an intent signal. The summary can surface the upcoming decision and link to the underlying records. The rep can open the original post in context from either record. A post that only mentions routine tool use stays available as evidence without creating a new intent event.

The name and layout of the tools section are under design review. The broader vendor landscape belongs in product knowledge. A replacement opportunity requires overlap on the same workflow, and actual displacement requires evidence that work or budget moved. An incumbent's customer logo alone establishes neither. [Research and buyer questions](competitive-landscape.md)

## Agent and Play responsibilities

Eve owns the conversation and chooses what to investigate next based on what it learned. The number and order of research steps are open. A primitive is a capability the agent can call, such as identifying a company, enriching a person, or collecting sourced account developments. A Deepline Play can run the provider sequence, fallback logic, validation and result handling inside that capability. Exa discovery and Context.dev source reading remain available for questions outside a Play’s coverage.

The same principle applies to a higher-level research Play. A useful result would be observations attached to sources, dates, the entity they concern, and unanswered questions. Eve can use those results to choose a lead, test contradictory evidence, or end the investigation. The exact tool menu, data store, and policies for refreshing each type of evidence remain open.

## Verified Deepline contracts

| Need | Available capability | What the caller should preserve |
| --- | --- | --- |
| Resolve a name | The Crustdata company-identification tool can return multiple candidates. The company-to-domain Play returns a proposed domain, its source and a needs-verification flag. | Candidate name, domain, LinkedIn and disambiguating details before confirming identity. |
| Enrich a resolved company | The company-to-info Play accepts a domain or name and returns company facts. Name-only lookup returns the closest match. | Query by the confirmed domain and keep unknown fields visible. |
| Enrich a selected person | Person-to-email and person-to-phone are separate prebuilt Plays. The email Play can use a LinkedIn profile or name plus domain. | Email and phone status independently, source, validation result and misses. A phone line can be active without verifying ownership. |
| Collect research leads | Company-to-news returns dated events and source articles. The catalogue also exposes company job postings and owned GitHub repositories. | A link to the original and what it actually supports. An owned repository or job post alone establishes little about current buying intent. |
| Run a bounded research pass | Deepline publishes an account-research Play authoring recipe. It calls for sources, retrieval and observation dates, facts, hypotheses and unresolved cases. | An evidence bundle the agent can inspect and extend. The recipe itself requires authoring. |

A scalar child Play can be invoked by a compatible parent. A child that owns a dataset, CSV, event wait or explicit timeout needs its own top-level run. Eve can start a run, persist its public ID, show progress, and wait or poll durably. The current Deepline HTTP reference uses `run.id` and `run.status`; result datasets have paginated reads. This integration was researched, not executed in this design session. [Deepline Play guide](https://deepline.com/docs/sdk-v2/plays) · [Current API reference](https://deepline.com/docs/api-reference) · [Eve workflow tools](https://github.com/vercel/eve/blob/main/docs/tools/workflows.mdx)

Provider result reuse is configurable. For example, the inspected LinkedIn-to-email contract defaults to seven days and person-to-email to thirty days. A page refresh can recheck a decisive live fact while reusing appropriate contact or company data. Each fact should retain when it was observed and last checked so re-rendering the page does not give old evidence a new date. [Deepline Play guide](https://deepline.com/docs/sdk-v2/plays) · [Enrichment waterfalls](https://deepline.com/docs/features/waterfall-enrichment) · [Account-research recipe](https://deepline.com/docs/recipes/research-workflow)

## Acceptance targets from the assignment

Show company research, buying centers and relevant people, concrete evidence of a present Devin use case, personalized email and LinkedIn, and learning from feedback. Each task should run independently and as part of a requested full workflow. A reproducible local repo or ZIP, examples of each output, a two- to three-paragraph implementation write-up and a five- to ten-minute Loom are the submission deliverables.

## Fable’s design review and the next decisions

Fable 5.2 reviewed the project at high reasoning and took a second pass after seeing the current Deepline contracts. Its strongest suggestions were to save the confirmed account identity across threads, verify whether important evidence is still actionable, and show what changed on a return visit. It supported keeping a general research Play bounded and keeping messaging as a follow-up, with a separate explicitly requested end-to-end example. These are design suggestions. Source publication, provider observation, and verification dates may differ or be unavailable; the UI should only show dates we actually have.

## Decisions still to make

| Topic | Open decision |
| --- | --- |
| Research quality and stopping | What evidence connects current work to a specific Devin capability? What would invalidate that angle? When should the agent finish, including on a thin account or after reaching a time or spend limit? |
| People and relationships | How should the agent prioritize project owners, practitioners, champions, technical evaluators and likely budget holders? How should the page present uncertain reporting lines and, where available, existing Cognition relationships? |
| Account page and refresh | What belongs on the first screen? Which fields need sources, dates and change history? Who can open the page and see contact details? How should two threads refreshing one account handle conflicting findings? |
| Messaging, delivery and feedback | What should a drafting request produce, who authorizes sending on each channel, and how does a rep see that earlier feedback influenced a new draft? When can a preference or correction apply across accounts? |
| Cognition product knowledge | Which official sources and product use cases count? When a positioning update changes a claim, how are earlier recommendations or drafts revisited? |
| Take-home evaluation | Which examples demonstrate a useful angle, an honest dead end and a correction? What can a reviewer reproduce locally, and how do we assess whether the agent found something a rep would miss in twenty minutes? |
