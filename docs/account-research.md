# Account research

A rep enters a company domain in the web app or confirms it on a Slack card. Both start research in the account’s session and share its saved record. In the account’s Slack thread, a rep can ask follow-up questions or request drafts without mentioning the app. For a question the record cannot answer, the agent can run one Parallel Turbo search. Its receipt records whether a search ran. Links come from the returned results, and the reply leaves the saved account unchanged. The page shows findings, people and lookup outcomes as they arrive. A refresh can fill gaps in an existing record. See the [agent README](../apps/agent/README.md#slack) for the Slack flow and the [competitive landscape](competitive-landscape.md) for examples of interpreting an incumbent tool. The rep can save the reviewed email in Gmail or approve delivery from their own Gmail or LinkedIn account in Slack.

## Logos, profile photos and sources

With `NEXT_PUBLIC_LOGO_CLIENT_ID` set, the account header uses Context.dev Logo Link with the confirmed domain. Otherwise it shows an initial. The image URL is `https://logos.context.dev/?publicClientId={publicClientId}&domain={domain}&type=icon&theme=light`. Logo Link supplies a monogram when it has no logo. [Logo Link](https://docs.context.dev/brand/logo-link)

The entry form previews that mark while the domain is typed, and guesses the ending. A dot after a name is taken as `.com` at once, and each letter after it narrows the guess to the likeliest ending that starts so: `.a` is `.ai`, `.d` is `.dev`. Letters that start no listed ending are read as written after a short pause, so `.ar` is `.ar`. Letters that are a whole ending and also start a likelier one stay the guess: `.co` is drawn as `.com` until typing has rested on it for 1.2 seconds, and then as `.co`. Only text typed by key is guessed from. A pasted or filled-in address is read as written. Cognition’s mark and the company’s appear beside the field: the company’s first letter at once, then its logo when the image has loaded. A logo that fails or takes more than a few seconds leaves the letter. The preview is decoration. A guess is never written into the field, never submitted and never starts research, and the form submits the same with or without it. It asks Logo Link only for a normalized domain, once for each domain drawn. The endings guessed are a short list in `apps/web/lib/domain-preview.ts`, with the rest of the rules and the waits, and the mark for a domain is decided in `apps/web/lib/domain.ts`, which the account pages share.

Agentic tools use the same service. A tool is recorded by the name its source gives it, not by a domain, so `apps/web/lib/tool-logos.ts` reads the name as a product (then the company in the name, then the record's vendor) and asks Logo Link for that product's domain. A name the file does not know shows the first letter of the tool's name and is never given another product's logo. The letter also shows without `NEXT_PUBLIC_LOGO_CLIENT_ID`, and in the browser when the image does not load. On the overview and on the Agentic tools tab a tool is a tile: its logo, its name and how firmly its use is known. What was seen, the sources and the open questions are in the record the tile opens.

People rows, org-chart nodes and person details reuse the photo for the matched person. The Deepline person-enrichment Play looks up the confirmed LinkedIn URL with Crustdata Person Enrich and reads `basic_profile.profile_picture_permalink` when present. The person appears immediately with initials until a photo is available. Photo, email and phone resolve independently. [Crustdata Person Enrich](https://docs.crustdata.com/person-docs/enrichment/reference)

For X posts, display the actual author's handle and X avatar. A matched Crustdata profile can supply `social_handles.twitter_identifier.slug`, as a candidate only: it is not the person's handle until a public page confirms it (see “Whose an X handle is” below). Use X user lookup with `user.fields=profile_image_url` for the account and avatar. Use xAI X Search to discover relevant posts, retaining the author and original post link. An unresolved handle or missing photo leaves the fallback visible. [X user lookup](https://docs.x.com/x-api/users/lookup/integrate) · [xAI X Search](https://docs.x.ai/developers/tools/x-search)

Each signal links to its evidence. The Halden Freight sample uses fictional identities and sample portraits.

## Reporting lines

Reporting lines come from The Org and from nowhere else. When the agent asks for the tree in a research run or a refresh (the `read_reporting_tree` tool, or the scripted pass, which lists it as a step), the server asks The Org once for the account's domain (`GET https://api.theorg.com/v1.2/companies/org-chart?domain={domain}&section=orgChart`, with the server's `THE_ORG_API_KEY` in the `X-Api-Key` header) and saves what comes back as the account's `orgTree`: each position, the manager id The Org gave it, the request it came from and when it was read. A run in which nobody asks keeps the tree the account had, or none. The tree is drawn on the overview and on the Org chart tab as an expandable chart, above the roster of people the account already holds.

The tree adds nobody to the account and moves nobody. A position on it cannot be published into the buying group. A position is joined to a person or roster row already on the account only when the whole name matches and exactly one position, at most one person and at most one row carry that name. Anyone The Org names differently, or does not name, stays where they were and is listed as having no reporting line stated. A manager is never read from a tier, a title, the order of a list or anything a model writes.

A slow or failing answer is retried within the read. A refusal, a missing chart or a server with no key is recorded as the lookup's result on Activity. A refresh that cannot read the tree keeps the one already saved, with the date it was read. An account saved before the tree existed gets one when a refresh asks for it.

To add a tree to one saved account without a research run, use `npm run org-tree` in `apps/agent`. With `--from` it takes the tree from a saved response of the request above and calls no provider. It changes the account's tree and nothing else, never creates an account, and writes only with `--write`.

```zsh
npm run org-tree -- example.com --from /path/to/saved-response.json
npm run org-tree -- example.com --from /path/to/saved-response.json --write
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

## Signals, agentic tools and the recommended outreach

The account agent starts two specialists in the same step, so they work at the same time: `buying_group` finds people, and `signals` researches what public sources show about the company’s engineering work and which agentic tools its teams use. Each call to a specialist is an Eve task, which is what makes the two run together. The account agent waits for both, reads the record back, and writes the recommended outreach itself. A third specialist, `outreach`, is no part of this and is described further down.

On the account pages a rep reads one list of signals, on the Signals tab. There is no list of posts: what a person posted is shown as a source of the signal, or of the tool, that rests on it. Addresses under `/intent` and `/posts` redirect to Signals, and an address that named a post opens that post as a source on the record that rests on it.

A signal that rests on a post is found in that one list and reads as one there. Under its title the row says “X post”, who wrote it and the post’s own opening words, and it is still the one row with its own type, whether it rests on one post or on four (`signalPost` in `apps/web/lib/model.ts`). “X post” and the name of a post in the Source column open the post on X itself, and the quoted words open the saved passage. Any other source a row names opens its own record, as before, and the marks beside it open each other place the signal rests on.

The list is narrowed by the filter under its heading, above the rows, by where signals come from and by their type, and the two combine: `/signals?source=x` is the signals that rest on a post on X, and `/signals?source=x&type=hiring` the hiring ones among them. Narrowed to one place, a row leads with its first source from there. Nothing about this changes what is published or the order: a post is on the page only when a finding or a tool cites it, one finding with several sources is one row, and the narrowed list is the same list with rows left out (`feedKeys`).

Every signal has its own “Draft outreach”: a button at the end of its row, the same among the row’s tools, and on its record. It is described under “Draft outreach on the account page” below.

The signals specialist chooses how to search. For a small company it searches directly. When two or three lanes are independent (repositories, engineering writing, what people said in public) it hands each to a `scout`, a nested agent, in one step. Scouts started in one step run at once, each as its own task, and return the sources they read. A scout has no tool that writes to the page. The specialist puts what they bring back beside its own results, interprets it, and publishes.

Three rules hold in code (`apps/agent/lib/signals.ts`), whatever a model writes:

| Rule | How it is held |
| --- | --- |
| A source is one the server read | Before a finding or a tool is saved, each source is confirmed and kept only if the quoted passage is in it. A page is fetched again. A page that needs a sign-in (LinkedIn) is confirmed against a receipt: what a provider search of the same run returned for that address. A source that cannot be confirmed is left out with the reason, and a finding with none left is not published. |
| What a company sells is not what its engineers use | Every source says how it stands to the company. A product integration or a marketing page supports no level of adoption and is never saved with a tool. Use, a pilot, an evaluation or a decision against need the company’s own engineering voice. A job post supports “mentioned”. A vendor’s customer page or the press supports “reported”. A repository counts as the company’s only when its GitHub organisation is confirmed. |
| Reading is bounded | Only https pages on public host names are read, through Eve’s own `web_fetch`, which checks every address a redirect leads to. The open fetch tool is switched off for the specialist and its scouts. GitHub’s API and X’s embed service are fixed hosts. A run allows `RESEARCH_MAX_SOURCE_READS` page reads (60) and `RESEARCH_MAX_GITHUB_READS` GitHub requests (30). |

A finding carries every source it rests on: the address, the date the source itself states (never the day it was read), the passage, the author, and who or what the passage supports. The same finding is never listed twice: a second source joins the first. On the page the strongest current finding leads and the rest follow by date. A tool is one record per tool and team. Agentic tools and the overview list a tool once, by name, however many records it has: the tile says how firmly it is known and of which teams or people, and its record lists every observation, each with its own address and sources.

What one person does with a tool by themselves is a record of its own, marked `scope: "personal"`, and is never a team’s. `publish_tool` saves one only when it names that one person, rests on a source confirmed as their own words, and takes a level that can be one person’s: in use, evaluating, mentioned or declined. A pilot is a team’s, and “reported” is a third party’s. The page labels such a record “Personal use” or “Experimenting” and names the person where a team would be named, and the account agent and the drafting specialist are told to write of it only as that person’s. The same tool at a team is a separate record.

A post a person on the account wrote reaches the page in one way: as a source of a finding, or of a tool record. A post that changes who a rep contacts, what they bring up or when is published as a finding with its author named, or is added to the finding that already describes the same work, beside that finding’s other sources. It is saved as that person’s own words only on an X handle verified for them, or as a provider search of the run returned it. A post that passes no such test is on no page, however it was collected: the specialist says in its reply what the person writes about. Whether a post passes is the specialist’s judgement. No tool writes a post to the page by itself.

Earlier runs could keep such a post for its author’s page as a record of its own (`signals.posts`). Nothing writes one now, and no page lists one. The saved records are not deleted and not turned into findings: `review_account` hands the ones nothing cites to the next refresh as `signals.keptPosts`, and the specialist puts each to the test of a finding. An address that opened a kept post still opens it, as a source.

Every post a search of X returns on a verified handle is counted until it is settled (`postsLedger`). `finish_signals` hands back `xPosts`: how many came back, how many a finding or a tool cites, how many the specialist noted as left out, and the ones with no answer yet. The specialist publishes what such a post shows or gives it in `postsLeftOut` with a reason. A post an earlier run kept is not settled by that: it is read again. The count decides nothing about a post. It makes leaving one out something the research did and said.

### What is published, and what a refresh does with what is held

The specialist researches widely and publishes narrowly. Every lane runs on every pass, people’s posts on X included. A finding is then published for one reason: it changes who a rep should contact, what specifically they should bring up, or when. Ordinary engineering work, the product, a tool’s everyday use and anything the team itself said is not a priority are not findings, however well sourced. A tool’s use goes under Agentic tools, with the pull request or post as its source. The rest goes in the specialist’s reply as account context. An account can end a pass with no finding, and that is a complete result.

Whether something passes is the specialist’s judgement. No code reads a title or a passage for it. What code holds is the shape of that judgement (`apps/agent/lib/signals.ts`):

| Rule | How it is held |
| --- | --- |
| A finding says what it changes | `publish_finding` requires `forRep`: which of who, what and when it changes, whose pain or decision it is, and what the rep would do. It is saved with the finding for the account agent and is not drawn on the page. It is given again with each publish. A finding said to change who a rep contacts has to name a person or a team. |
| What was already over is not a finding | A finding the account does not hold is refused when it arrives as `resolved`. Closing a finding the account holds, by its `id`, is unchanged. |
| One event is one finding, and a tool at work is a tool | Publishing a finding names what the account already holds that shares a source or a named person with it (`sameEvent`), and any tool record that rests on the same source (`alsoATool`). Publishing a tool names the findings that rest on its source (`alsoAFinding`). These refuse nothing: whether two are the same event, and whether a finding is only a tool in use, is the specialist’s to say. A duplicate is retired into the finding that stays. |
| A finding comes off the page only when the run finishes | `retire_findings` stages a decision, with a reason, and changes nothing a rep sees. `finish_signals` retires what was staged in the write that records the outcome. A run that fails, is cancelled or ends first leaves every finding, the finding named to lead and the recommendation as they were, and the next run starts with nothing staged. Publishing a staged finding again keeps it. |
| Nothing is deleted | A retired finding moves whole from `signals.findings` to `signals.retired`, with the reason, the run and, for a duplicate, the finding it was merged into. The page, the Slack card and the drafting brief read `signals.findings` and so stop showing it with no change of their own. `review_account` lists what was retired, apart from what is published, for the two research agents. The last 80 are kept. |
| What was judged once is not published again by rediscovery | A retired finding published again from only the sources it already had is refused before a page is read, with the reason it was retired for. It comes back with a source it did not have, or when its `id` is given on purpose, and then keeps the day it was first found. |
| What rested on a retired finding does not go on standing | A recommendation that cites a retired finding, or rests its reason on one, is withheld whole, also when it cites other findings that still stand. It is not rewritten: its words, links and reason stay as saved. One rule, `retiredSupport` in `finding-end.ts`, is read by the account agent, the Slack card, the drafting brief and the page, for the recommended contact and for a suggestion kept beside it. A draft written for a withheld recommendation, or one that cites a retired finding, is not shown on the page and not sent from Slack, and stays in the drafts document. The recommendation stands again if the finding is published again and is replaced when the account agent records one. One that cites no finding is untouched. A link to a merged finding moves to the finding that stays, with a reason to write now when that finding holds its source. |

On a refresh every finding the account holds gets the same test as one found that day: it is published again with its `id`, closed as resolved, merged, or retired. `finish_signals` names under `notJudgedInThisRun` whatever the run did neither for, so no finding stays on the page only because nobody looked again. A finding whose source could not be read or searched in the run is left as it is: a failed read retires nothing.

Findings saved before this have no `forRep` and are read as before. Nothing is migrated. The next refresh of an account is what puts them to the test.

Search runs through the model’s provider (`web_search`, AI Gateway’s Parallel search by default), so it needs no key. Some sources are optional, and the specialist uses each when its tool is there: `search_linkedin` and `search_job_posts` (Crustdata through Deepline), and `find_x_handles` with `search_x_posts` (xAI, `XAI_API_KEY`). Each of those tools keeps what the provider returned as receipts on the run (`keepReceipts`), which is what lets a LinkedIn post be cited. `GITHUB_TOKEN` is optional and raises GitHub’s request limit.

`search_x_posts` is asked in two ways (`apps/agent/lib/x-signals.ts`). With no `query` it is a survey: it reads what each person of the buying group wrote about their own work over three months, with no topic, one person to a request. That is how work nobody knew to ask about is found, since a question about one subject returns nothing from a person whose work is another. With a `query` it searches for posts that bear on one thing, which the specialist asks once a survey post or another lane has given it something to ask. A survey is saved per person, so one made again in a run reads only the people it has not read: someone published or verified since, or someone whose request failed. A run allows `RESEARCH_MAX_X_SEARCHES` requests to xAI (12): one for each person surveyed, and one for every three handles a question covers. Within that total, one request is kept back for each published person who is still owed a survey (`surveysOwed` in `lib/x-coverage.ts`, handed to the search by the `search_x_posts` tool): somebody who holds a verified handle no survey of the run has asked for, or who holds none while the profile lookup or the public check could still give them one in this run. A survey of the buying group’s people can spend a request that is kept back. A question, and a survey of the company’s account or of anyone outside the group, cannot, and comes back `not_searched` with the code `allowance_reserved` and the names. So a person whose handle is verified late in a run, as when the lookup ties one at the end of the pass, can still be read. Nothing is kept back for a step that is closed: a lookup the server is not set up for or has no room left to make, and a survey already answered. `discover_x_profiles` reads nobody’s posts itself. It names whoever holds a verified handle no survey has read under `toSurvey`, and the specialist runs the survey.

A search that ends with no post is one of two things, and they are kept apart. `no_hits` is said only when xAI’s answer shows a search behind it: a count of searches, a search among its steps, or a cited post. When xAI answers with an empty list and none of those, the result is `unconfirmed`: an attempt that was asked and paid for, which says nothing about what was posted. It is saved like any completed search, so the same search is handed back in the run and xAI is not asked again. It is not counted as a person read: a survey lists it apart from the accounts it read, `coverage` moves the handle from `searched` to `unconfirmed`, and `buyingGroupOnX` lists the person under `postsUnconfirmed`, never under `postsNotRead`, so neither agent is sent to ask again for an answer the record already holds. A search saved before this status existed, as `no_hits` with `lookup: "unknown"`, is read the same way.

**Whose an X handle is.** A handle is searched, and a post on it is read as somebody’s own words, only when this server has itself read something independent that ties it to the account (`apps/agent/lib/x-authorship.ts`, kept word for word in `apps/web/lib`). That is a page of the company’s own site that links the handle as the company’s or under one person’s name (`find_x_handles`), or a public page that ties it to one person (`lib/x-identity.ts`): the GitHub profile the company’s own page links under their name, or that of a public member of the company’s confirmed organisation who shows their exact name, when it states the handle or links a site that does. Failing those, the X account’s own bio counts only when it links the very site that GitHub profile gives and names the company. A matching name, a handle that looks like the name or the GitHub login, and two sources that agree confirm nothing.

One thing that is not a public page also ties a handle to a person: the professional profile lookup (`discover_x_profiles`, `lib/x-discovery.ts`), which is asked for one person by the LinkedIn address the account holds for them. Its answer is a tie when four parts of it say so (`lookupTie`). Each has to be stated and be the word that ties, and anything short of that goes to the public check like any other suggestion:

| Part of the answer | What ties | What does not |
| --- | --- | --- |
| `status` | `found` | anything else |
| `candidates` | a list of exactly one X account | two entries, also two that name the same account |
| `flags` | a list that is there and empty | no list, `null`, a caution, a caution this server has no name for, anything that is not a caution’s name |
| `identity.anchor`, `identity.linkedin` | `linkedin_url` and `match` | a record matched by name and company, an address not in the record, or no word |
| `identity.name` | `full` | `partial`, or no word |

Those four are sufficient, by the lookup’s own contract. What the answer says beside them does not make the tie and is not asked for. `identity.companyDomain` saying `current`, `past`, `not_in_record` or `not_provided`, and `identity.email` saying `matched`, `not_provided` or `unknown`, are neutral. They stay neutral when a personal address was sent with the request, which has no part in the tie. Only a word that says the employer or the address is at odds with the person (`mismatch`, `not_matched`) stops it. The lookup raises a caution with such a word, so the handle goes to the public check either way, and it still does if the caution is missing.

A handle held on that tie is saved with what the tie was and nothing private: the person’s key, the LinkedIn address and the name they were asked about by, the handle, and the answer in the words above with its empty list of cautions. No personal address is saved, and none is among the parts that are checked. The agent and the page both hold the saved record to the account as it stands whenever they read it (`tiedByLookup` in `lib/x-authorship.ts`). The tie holds only while the person is on the account under that same full name, the account holds that same LinkedIn address for them, the handle is the one the answer was for, and the answer saved is one that ties. A record that says only that a lookup was made, one saved before these parts were kept, and one whose person has since changed name or address do not pass. Each is read as a candidate, by both readers and without a migration.

The lookup stands for a month, and is then made again. A handle that stands on an earlier answer is no check on a later one, since it is the same lookup. The same handle tied again stands on the new answer. Any other answer the lookup finishes (another account, two accounts, none, a caution, a tie it no longer makes) withdraws the tie, and so does a second lookup that gives the same handle to somebody else on the account, which leaves it nobody’s. A lookup that did not finish changes nothing. A withdrawn handle is not removed: it stays on the record as a candidate, so a finding that read a post on it as the person’s own words is withheld from that moment, and `check_x_candidates` can still confirm it. A public page outranks the lookup throughout. A handle a page confirms keeps the page as its evidence whatever the lookup says, a lookup never replaces a page, and a page that later confirms a handle held on the lookup becomes its evidence.

What a provider’s profile of a person states is a candidate and no more. The index can be out of date or a namesake’s, the handle may have passed to somebody else, and a second index that agrees can be a copy of the first, so the profile lookup suggesting the same handle does not confirm it either. A candidate is saved with the provider it came from, is not shown to a model, is not searched, and makes no post anybody’s. `check_x_candidates` (`lib/x-candidates.ts`) checks every candidate against those public pages. It asks no provider and buys nothing, so a candidate saved in any run is checked on any later one, and again on every refresh. One it confirms becomes a verified handle that stands on the page, with the provider that first suggested it kept beside it. One it does not confirm stays a candidate, said to be unconfirmed.

The same rule reads what was saved before it was held, and nothing is migrated for it. A finding or a tool that cites a post on X as the company’s or an employee’s own words, on a handle the account holds only as a candidate, was attributed on a provider’s word. It is withheld whole from `review_account`, from the outreach brief and drafts, and from the page, and a recommendation that rests on it is withheld with it. The saved record is not changed, and it is read again as soon as the handle is confirmed. A finding published again from sources that stand is saved without that post.

The buying group is published while the signals specialist works, so a person can be published after its last lookup or survey. `finish_signals` and `review_account` both return `buyingGroupOnX` (`apps/agent/lib/x-coverage.ts`), which keeps three things apart for each published person: whether they have a verified handle or a provider was asked for one, whether they have been through the separate professional profile lookup (`discover_x_profiles`), and whether a survey of the run read their posts. That lookup is owed to every published person, also one who already has a verified handle, so a handle or a finished survey never counts as the lookup having been made. Its standing follows the lookup’s own rule (`discoveryStep` in `lib/x-discovery.ts`): an outcome counts only while it stands, which is a month, and one that did not finish is never read as made. `discoveryNotMade` and `discoveryRetryable` name who the specialist can still reach. `discoveryStillOpen` names anyone whose lookup cannot be finished in the run, because it was tried as often as it will be or `RESEARCH_MAX_PROFILE_LOOKUPS` is used, and both agents report those as open. On a server that is not set up for the lookup, nobody is owed it and nobody is listed. The specialist reaches whoever is listed before it finishes, and the account agent sends it one short follow-up when someone was published after it had finished.

Cognition’s own guides are mounted for the specialist as skills, from the one copy under `agent/skills` (`lib/signal-guides.ts`): use cases and proof, the ICP fit signals, and the names of competing tools. They are ideas for what to search for. Nothing in them is evidence about an account, and nothing from them is published. The competing-tools guide is condensed from longer research kept under `apps/agent/knowledge/competition`, which the specialist and the account agent read a part at a time with `competitive_reference` (`lib/competition.ts`): the tools of one category, or what one named tool is and where it leaves a trace in a company’s own sources. It is read the same way, as terms and places to look.

The overview’s Recommended outreach is the account agent’s own reading of both results: one published person and one or two sentences on what to raise with them, with the findings it rests on linked. A reason to write now is recorded only when one named source of a cited finding supports it, and it is shown only for as long as that source carries it (below). The person need not be the author of any source. It is a note for the rep. Research drafts no message. Drafts are a separate request (below).

When a recommended person wrote a post that explains the recommendation, the account agent links it (`posts` on `recommend_outreach` and on each entry of `recommend_outreach_options`, at most three). Which post explains it is the agent’s judgement. Whose words a post is, is held in code (`ownPosts` and `postsFor` in `apps/agent/lib/signals.ts`). Nothing is published for it and no list of posts is kept: a post is linkable when the record already holds it as that person’s own words, as a source of a finding or a tool, as a receipt of a post a search of X returned under a handle verified for them and saved under their name, or as a post an earlier run kept. `review_account` lists these for each published person under `ownPosts`. Anybody else’s post, an address the record does not hold and a post on a candidate handle are refused, and then nothing is recorded. The link is saved whole with the recommendation, from the record’s copy: address, day, words and author. So the overview and the Slack card draw it from the recommendation itself, each opening the post. One of the other recommendations may rest on such a post from the last three months in place of a finding. A re-evaluation that records the same person again keeps their links unless it gives `posts`. A saved link is read on the day it is shown by one rule both apps hold word for word (`linkedPostStands` in `lib/x-authorship.ts`): when the handle it is on is a candidate, is held for somebody else or is no longer held, the whole recommendation is withheld, and it is read again as saved once the handle stands. When a fresh check of X refuses the post as that person’s, the recommendation that links it is taken down and recorded again by the next run. A linked post is not a finding and carries no reason to write now. The outreach brief carries the selected person’s linked posts as `recommended.posts`, so they are part of the key a draft is matched by, on the agent and on the page alike: the posts’ compared addresses, sorted, after the five entries the key always had. A recommendation that links none keeps the key it had. Every check on saving or sending a draft is unchanged.

### Which finding leads, and who is first

Which finding a rep raises first and who they start with is one decision. The account agent makes it when it records the recommended outreach, because it alone holds both the people and the findings. `recommend_outreach` takes the finding that leads in `lead`, and the recommendation is saved with the comparison it was recorded with (`outreach.ranking`).

Three agents used to answer parts of this: the signals specialist named a finding (`signals.top`), the buying-group pass named a person from titles and roles (`recommendation`), and the account agent named a person and a note. The page and the Slack card read the three apart, and could lead with one finding while recommending somebody for another. Both earlier choices are still saved as they were named. They are now what a reader falls back to.

| Place | What it reads |
| --- | --- |
| Signals list, on the overview and its tab | The lead the recommendation was recorded with, while that finding stands. Then the finding the signals specialist named, then the best of what stands. |
| Recommended outreach, and the draft popup under it | The saved recommendation. |
| First contact on the people list and in the run’s notes | The recommendation’s person. |
| Slack card | The same lead as the Signals list, and the recommendation’s person. |
| Drafting brief | The same lead, to the same person. |

The recommendation decides these only while a rep may be shown it. One that is withheld, because a finding it cites is withheld or has been retired, names no lead and no first contact, and each place reads what it read before: the specialist’s finding and the buying-group pass’s contact. A recommendation saved before the comparison was kept is read the same way, and nothing is migrated. Its lead is read on the day like any finding, by the freshness rule below: once the finding it leads with has run out of days, the next that stands leads, with no new decision.

Which finding leads is the agent’s judgement. No code reads a title or a passage for it, and nothing names an account, a person or a vendor. What code holds is the shape of the judgement, against what the record shows (`rankingFor` in `apps/agent/lib/signals.ts`):

| Rule | How it is held |
| --- | --- |
| A lead stands | It is a finding a rep can raise today, `current` or `due`, which the recommendation cites. Left unsaid, the lead is the first finding cited that stands. |
| A first-hand finding is not passed over in silence | A finding is first-hand when a published person it names wrote one of its sources themselves: an employee’s own statement that the record joins to that person (`ownWords` in `finding-end.ts`). When one stands and the agent leads with a finding that is not first-hand, `lead.setAside` has to give, for each one passed over, one of two grounds. `deadline`: the lead’s own timing is `due`, so one of its passages states a day still ahead. `team_blocker`: one of the lead’s own sources, in the company’s or an employee’s own voice, named by its address. Anything else is refused and nothing is saved. That the other work is larger, has more people on it, names its owners or is rated higher is no ground. |
| The team’s word is the agent’s reading, on the record | Code checks that the source named is the lead’s own and first-party. Whether its passage says the team is held up is the agent’s to judge. The source and its passage are saved beside the decision, where anyone can check the reading. |
| The person follows the words | When the lead is first-hand, the person recommended is one whose own words it is in, unless `lead.contactWhy` says why somebody else is the one to write to. |

`review_account` returns `ranking`: the findings a rep can raise today with what the record shows of each (`candidates`, with `ownWords`), what leads and who is first as the page shows them today, and the comparison the saved recommendation was recorded with (`recorded`).

### Deciding again for a saved account

An account that is already saved does not need researching again to get this decision. A re-evaluation asks the account agent for it from the saved record alone (`apps/agent/lib/reevaluate.ts`).

| | |
| --- | --- |
| Ask | `POST /eve/v1/research` with `{ "domain", "reevaluate": true }`. Only the literal `true` asks for one. Any other value under that name is refused, so a request that meant a re-evaluation never starts research. From the pages, `POST /accounts/<domain>/ranking`. |
| What runs | One turn of the account agent in the account’s own session: `review_account`, then `recommend_outreach` with `lead`, then `recommend_outreach_options` for the others kept beside it. |
| The others | The overview shows up to four more recommendations after the first, each for another published person, on a finding a rep can raise today or a post of their own from the last three months (`additionalOutreach`). They were ranked beside the first, so the same turn decides them again from the saved record: an account researched before they were kept has none, and a list kept beside an earlier first can hold the person the first is now for or rest on findings retired since. The turn records them under the checks a research run holds them to, and only beside a first this re-evaluation recorded, which holds for an empty list too. None is a complete answer, and nothing is added to fill the block. An entry for a person the list already held, which says nothing of posts, keeps the posts saved with theirs while each still stands as that person’s, as the first one does: a refresh replaces what the last search of X returned, so a saved link can stand and no longer be one the turn could name again. Named posts are checked as in a run, an empty list takes them off, and a research run carries none over. Until the turn records them, the saved list is read as it always is: nobody twice, nobody unpublished and nothing withheld (`standingOptions` in `apps/agent/lib/signals.ts`, and the page’s own reading in `apps/web/lib/live-model.ts`). |
| What bounds it | It is not a research run and opens none. Every lookup, page read, publish and retirement belongs to an open research run and refuses without one, so no provider is asked and no allowance is spent. The findings, their sources, the people and both earlier choices are untouched. The cost is the model’s turn. Only its own turn records in it: both tools read the id the turn was started for from the session and check it against the record in the step that saves (`recordingAs` in `apps/agent/lib/signals.ts`), so a turn that outlives its re-evaluation records nothing in the research run that follows, and a research turn records nothing in a re-evaluation. |
| When it is refused | While research is open for the account, which records the recommendation itself. On a server with no model. For an account that is not saved, or has nobody published. |
| Research meanwhile | The two never have an account at once. Research asked for while a re-evaluation is open, from the page or the Slack card, starts nothing and is answered 409 with how long at most until the same request is admitted (`admitRun` in `apps/agent/lib/research.ts`). |
| How it ends | The turn’s end closes it, as `recorded` when a recommendation was saved and `unchanged` when none was. One whose turn never reported an end stops accepting a recommendation after fifteen minutes. `account.reevaluation` keeps the latest, with who and what led before it, who the overview showed after the first (`before.others`), and when its turn decided the others again (`othersRecordedAt`). A turn that records the first and ends before the others leaves the saved list as it was, and the readback says so. It is not counted as a research run and is in no history. |
| Drafts | A draft is kept under the recommendation it was written for. One written for the earlier recommendation is not shown in the popup and not sent from Slack, and no longer says who “him” means in a thread. None is deleted, and a new one is written when a rep asks. |

An ordinary refresh makes the same decision at its end, on new research.

### Reading the decision back

`GET /eve/v1/research?domain=<domain>` returns the decision as it stands, and `npm run ranking -- <domain>` in `apps/agent` prints the same from the store its environment selects. From the pages it is `GET /accounts/<domain>/ranking`. Each reads the saved record, asks no provider and writes nothing.

```zsh
npm run ranking -- example.com
npm run ranking -- example.com --at 2026-12-20
npm run ranking -- example.com --json
curl -s 'localhost:4317/eve/v1/research?domain=example.com'
curl -s -X POST localhost:4317/eve/v1/research -H 'content-type: application/json' -d '{"domain":"example.com","reevaluate":true}'
```

The readback gives the lead finding and which record named it, the first contact and which record named them, the findings a rep can raise today, the recorded comparison with any source it named for a ground, the latest re-evaluation, and under `surfaces` what the Signals list, the overview, the people list, the Slack card and the draft would each show. `surfaces.others` lists the recommendations the overview’s pager steps through after the first, in its order, and is empty when the block shows one recommendation with no pager. `surfaces.othersSaved` is there when the record holds any beside the first: how many are saved, how many of them are shown, and the run or re-evaluation that recorded them. `--at` reads the same record as of a later day, to see what leads once findings age.

### How long a finding stays worth raising

A hiring announcement and a multi-quarter migration can both be relevant, but they age at different rates. The signals specialist estimates how long each finding is useful from its sources. The timing rules in `apps/agent/lib/signals.ts` bound that estimate.

| Question | Whose judgement | What code holds |
| --- | --- | --- |
| Is the work still open? (`state` on a finding) | The signals specialist, from the latest source it can find, on a first pass and again on every refresh. | A finding recorded as `resolved` stays as a record. It never leads the Signals list, where it keeps its place by date among the rest, cannot be named the strongest, is read after the open ones by the account agent and in the drafting brief, and no reason to write now can be recorded on it. A reason already saved on it is withheld from the page, the account agent and the drafting brief from that moment, whatever date it was saved to run to. |
| How long is it worth raising? (`usefulDays` on a finding) | The signals specialist, for that finding: a week or two for what moves fast, about a month for most things, two to three months for slow work a source shows still open. There is no number per kind of finding. | Whole days from 1 to 92, counted from the date the source itself states, never from the day it was read. 92 is the most a source’s date alone carries. A finding nobody judged is read under 30 days, so what was not thought about ages early. |
| How long does a reason to write now stand? (`whyNow.usefulDays`, or `whyNow.event`) | The account agent, for that reason: fewer days than the finding when the reason moves faster than the work behind it. | Never more days than its finding has. An event the source’s own passage states, such as a deadline, holds the reason until the event has passed, however old the source. The moment it runs to is worked out once and saved as `until`, and the page compares that one moment. |
| How does a finding stand on a later day? (`timing`) | Nobody’s: it is read from the record on the day asked (`findingTiming`): `current`, `due`, `aged`, `resolved` or `undated`. | `review_account` gives it to the account agent and `read_brief` to the outreach specialist, with what it means for the copy. It refuses nothing. A draft whose cited findings have all aged is saved with a `timingNote` for the rep, and a brief with nothing current says the research needs a refresh. |
| Which finding leads when the rep comes back? | The account agent names one when it records the recommended outreach (`lead`, above). Before that, and whenever that recommendation is withheld, the one the signals specialist named when it finished (`top`). | The named finding leads only while it stands. The rule for that is one file with no imports, `finding-end.ts`, kept word for word in `apps/agent/lib` and `apps/web/lib` because the apps deploy apart, with a test that holds the two copies identical. A finding stands until the moment saved with it (`currentUntil`, worked out by that rule when the finding is saved). Once the named finding no longer stands, the best of those that do leads in its place: no refresh, no provider. When nothing stands, nothing leads and no row carries the top tag. A finding that no longer stands stays in the list, by its date, and still opens with its sources. A finding no source dates to a month or a day stands at no time: it is listed and does not lead, whoever named it. |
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

When a rep asks for outreach, the specialist builds a brief from the saved research on one published person. Prose writes the email and LinkedIn message. The saved subject, body and LinkedIn text become available immediately in Slack and on the account page. Delivery has its own private approval step.

| Request | How | What happens |
| --- | --- | --- |
| Drafts for a researched account | `POST /eve/v1/outreach` with `{ "domain", "person"?, "note"?, "correspondence"? }` | The agent delegates to `outreach`, which uses saved research and calls Prose to write the draft. `note` is the rep’s direction for this one draft, and what they know of the person that no record holds. It is followed once and never kept as feedback. `correspondence` is earlier messages between the rep and the person, pasted as they are: the server hands them to Prose itself. |
| A draft for one person, asked by several callers at once | `POST /eve/v1/outreach` with `{ "domain", "person" }` and nothing else | The first caller opens the request and starts the turn. A caller that posts the same while it is `open` is answered with the same `request` and `joined: true`, and no second turn starts. A post with a `note`, `feedback` or `correspondence` always opens its own request. |
| A draft from one signal | `POST /eve/v1/outreach` with `{ "domain", "person", "finding", "findingKey"? }` | The draft is that finding’s, to that person, whether or not the finding leads and whatever the account recommends. The specialist passes the finding and its version to `write_draft`, and Prose’s brief then holds that one finding with its own sources, no other finding and nothing of the recommendation. The request and the version are scoped by the finding as it is published now and the person (`apps/agent/lib/signal-draft.ts`), so the request never joins, and is never answered from, a request for the person’s recommendation, and the version starts from no copy written for anything else. `findingKey` is the key the caller worked out. If the record has moved on the answer is `409`. |
| Feedback on a draft | `POST /eve/v1/outreach` with `{ "domain", "feedback" }` | The feedback is kept and a new version is drafted. |
| Research and drafts together | `POST /eve/v1/research` with `{ "domain", "outreach": true }` | Starts research and then drafts. The web entry form offers this as **Research and draft**. |
| Read the result | `GET /eve/v1/outreach?domain=` | Every saved version a rep may read, each feedback note with the drafts it shaped, and each request with how it ended. A version that cites a withheld finding is kept and not read back. Each version says where it stands in `processing`, and provides `copy` for the current, usable version. |

A `POST` answers with `request`, the id of what was asked. The readback lists it under `requests`, the latest first, and a caller waits only while its `status` is `open`:

| `status` | What it means |
| --- | --- |
| `open` | The turn has not ended. `drafts` already lists a version saved so far. |
| `drafted` | The turn saved at least one version. Read its ID from `drafts` and its available text from `copy`. |
| `no_draft` | The turn ended and saved none: the brief was missing something, or Prose did not answer, or what it wrote could not be kept. `reply` is the agent’s closing answer, which says why. The earlier version is still the copy. |
| `failed` | The turn failed, or 15 minutes passed with no end reported. `error` says which. |
| `cancelled` | The turn was stopped. |

```zsh
curl -s -X POST localhost:4317/eve/v1/research -H 'content-type: application/json' -d '{"domain":"example.com","outreach":true}'
curl -s -X POST localhost:4317/eve/v1/outreach -H 'content-type: application/json' -d '{"domain":"example.com","feedback":"Shorter, and lead with the deadline."}'
curl -s 'localhost:4317/eve/v1/outreach?domain=example.com'
```

Drafting rules in `apps/agent/lib/outreach.ts`

| Rule | How it is held |
| --- | --- |
| A direction is not feedback | Which of the two a rep’s words are comes from the field the caller used, `note` or `feedback`, and the route records it before the turn starts. While a session is answering a request, `record_feedback` keeps only what the rep posted as feedback: the same words, saved as posted, about the person they were posted about. A direction is refused, however it reads and whether or not an earlier draft exists, and so is anything else a model passes, also when feedback was posted beside it. The brief hands the specialist the rep’s words as posted, in `asked`, named for what they are, and only those that bear on the person the brief is for. A request belongs to the account’s session on the release that took the post: a session on another release is not handed it, is not held back by it, and adds no draft to it. Feedback that reaches the agent with no request on record is still judged by the agent. |
| Recipient and evidence | The recipient must be published on the account. The brief includes the selected findings or the verified posts supporting a recommendation. A work address must belong to the account’s domain. |
| The knowledge is the current one | The brief carries `currentKnowledge()` (`lib/knowledge.ts`): what Cognition’s own pages have changed since the skills were written, and how recently they were checked. A passage can be offered to Prose from a skill or from an update’s passage. One that an update has changed or retired is refused before Prose is asked, with what replaced it. Each draft records the skills’ date and the freshness it was written at, and says so to the rep when the pages were not checked recently. |
| Feedback shapes the copy and supplies no fact | A note is the rep’s words, for one account or for every account. Every note that applies is in the brief Prose writes from, named as the rep’s preference. No model passes one on or leaves one out. The version lists the notes its brief held, and each note lists the drafts written with it. |
| Prose writes the copy | `write_draft` builds the brief and asks Prose for both channels. Once both messages pass the format checks and are saved, readers use the original subject, body and LinkedIn text. Earlier factual-review decisions on Prose-authored versions do not change what the rep sees. |
| A rep’s own edit is the rep’s words | A rep can change the email of a version they were shown, or the LinkedIn text of a note or a message, in the editor on their Slack review (`lib/outreach-edit.ts`). One edit changes one of the two, the version records which (`edited.part`), and the other part is carried over as the rep was shown it. That text is not sent to Prose, no model rewords it and no turn of the agent is started for it. `saveRevision` holds it to the server’s checks and saves it as the next version exactly as the rep wrote it, under what the version it was made from was written for: the same recommendation, or the same signal while that signal still reads as it did. The checks are the lengths, no placeholder, no em dash, no address or number to call, no figure that neither the email the rep was shown nor anything that version cites states, no day a cited source was published, and a comparison the selected recommendation asks for. A text that is refused changes nothing: the rep is told what stands in the way, under the field it is in, and writes it themselves. An edit is not saved over a newer version, or once the recommendation, the signal or the proof it rests on has changed. The version has an `edited` record and is `edited` in `processing`: it has copy from the moment it is saved. When the rep then asks the agent to change it, Prose writes the new version, with the rep’s text handed to it as the copy they have. |
| A version written the earlier way is read as it was | Before this, a model wrote the draft and Prose reworded it. Such a version has a `polish` record and no `written` one. It is shown and sent where that record shows it came through the check required then. One that did not has no copy, and nothing brings it through now, since the rewrite path is gone: a new version takes its place. Nothing is migrated. |
| No message goes out with an em dash | The shared format check rejects an em dash in an email or LinkedIn message. Links and addresses are excluded from the punctuation check. |

#### What Prose is given

The brief is one text, made by `proseBrief` from what `writeDraft` reads out of the records. It proposes no angle, no ask and no sentence: those are Prose’s.

| Part | Where it comes from |
| --- | --- |
| Who is writing | A sales rep at Cognition, which makes Devin, and their name where the place they asked from verified it. In a Slack thread that is the full name Slack gives for the person whose signed message started the turn, read off the turn’s identity by the tool (`repName`). A model cannot supply it, and nothing else of the identity is read. The account page and the route have no rep to name, so the brief then names nobody and tells Prose to leave no place for a name. No signature block is written: a mailbox’s own signature is added when an email is sent. |
| Who it is to | The published person: name, title, team, their part in a purchase with whether that rests on the title alone or on a source, and why the research thinks they matter. The address and profile on file are never in it. |
| Their company and buying group | The company’s name, industry, size and what it does, and the other published people with their titles and roles, for context only. |
| What the research recommends raising | The account agent’s saved recommendation for this person, named as the research’s note and not a source, with its reason to write now only while that still stands. When the rep chose it, Prose is told to write to it. Otherwise it is context. The posts of this person’s own that the recommendation links are placed beside it, each as a source with its author, its day and its words, from the record’s verified copy (`standingOutreach`). A draft asked for from one signal is given neither the note nor its posts. |
| What public sources say | For a selected signal, that one finding with its own sources and no other, whether or not it leads: Prose is told the rep asked from it and to open on it, and, where the record ties the person to none of it, that the rep chose them and nothing is to be written as theirs. For a selected recommendation, the findings it cites. Otherwise every finding the page lists, up to six, or the ones the specialist names when the rep’s words say which. Each has how it stands today, the research’s summary and what is not known, named as the research’s reading, and each source with where it was published, what kind of source it is, who wrote it and whether that is the person written to, its date and its passage. No link is given. Prose is told which a message opens on: a finding that is current or still falls due where there is one, and for a recommendation the rep chose, one of its own findings, also where it has aged. A finding that is aged, resolved or undated is given as what was said or done, with a question about where it stands, and when none is current the brief says so. |
| Agentic tools on record | Each team’s record, with how far its sources go. What one person does with a tool by themselves is in the brief only of that person, as theirs alone, so a message to a colleague cannot hold it (`toolsFor`). |
| What Devin does | The passages of Cognition’s knowledge the specialist offered, each found in the skills or in an update’s passage word for word before it is placed. They are the only thing Prose is told about Devin. The specialist offers the ones that fit and Prose chooses. |
| What the rep asked for | The rep’s words for this draft, whole, up to 1,500 characters: what they asked of it, and what they said that no record holds, such as how they know the person or what was said when they met. From the request the route recorded (`note`), or as the agent was handed them where there is no request on record, as in a Slack thread. The same words from both are placed once. They shape the message and supply no figure. |
| The rep’s standing preferences | The feedback notes that apply. |
| Earlier messages with this person | Only what the rep gave, such as an email they want answered, whole and with its paragraphs, up to 4,000 characters. On the route the caller posts them as `correspondence`: they are recorded with the request and the server places them in the brief itself, so they do not depend on a model passing them on. In a Slack thread the account agent passes on what the rep pasted and the specialist hands it to `write_draft`. No mailbox and no LinkedIn conversation is read for a brief, on either way in. The server removes correspondence from the request when it closes. |
| The text the rep has now | With `revise`, the copy the rep was last shown, for Prose to change. Where the rep edited the email themselves, it is their text. For a selected signal or recommendation it is the last copy written for that very selection, and never one written for anything else. |

An email address, a phone number and anything shaped like a key are taken out of every text before it is placed, and `lib/prose.ts` refuses to send a brief that still holds an address or a key. A brief that would run past 24,000 characters gives up its last findings first.

The same write serves the account page and a Slack thread. Both reach the specialist through the account agent, the specialist has one tool that writes, and that tool has one path.

Every email, reply, follow-up, LinkedIn message, connection note, comment and revision is a version written through `write_draft`, so each takes that path. What each part is for is said in the call: a first email or a reply, and a connection note, a message to a connection or a comment under a post. The account agent has no drafting tool and is told to write and reword no outreach text itself, in a Slack thread as anywhere else.

`write_draft` answers one of two ways. When Prose wrote both parts and both passed, a version is saved and `written` is true. Otherwise nothing is saved, and `processing` says how: `failed` when Prose did not answer, `skipped` when it was not asked because `PROSE_API_KEY` is not set or the brief held what is never sent, and `refused` when it wrote a text the server could not keep, also after it was told why. The version a rep had before then stands as it was.

A Prose-authored version has a `written` record. Its processing state is `written` and its copy is the text Prose saved, including for a version that previously had an automated rejection or correction. Reading an existing draft requires no new provider call.

A rep’s private edit creates an `edited` version. It preserves the edited channel verbatim and carries forward the other channel from the version the rep opened.

A version saved the earlier way has a `polish` record and no `written` one, and is read from that:

| `processing` | What it means | What a rep is shown |
| --- | --- | --- |
| `reviewed` | Prose rewrote a part, and the agent compared every rewrite and accepted, corrected or declined it. | The draft as written then, with each accepted or corrected rewrite in its place. |
| `kept` | Prose answered for every part and left nothing to review: it returned the same words, or the mechanical gate refused the rewrite. | The draft as written then. |
| `waiting` | A rewrite was never reviewed. | Nothing. |
| `failed` | Prose was asked about a part and did not answer. | Nothing. |
| `skipped` | Prose was not asked about a part. | Nothing. |
| `earlier` | The version was saved before Prose processed every draft, and its record does not show that Prose and the review ran for every part. | Nothing. |

The oldest of those records have no answer for each part, so they are read by what they do show. The agent’s decision on a part’s rewrite settles that part. So does a decision on the other part in the same record, where Prose returned no rewrite for this one and nothing was noted against it. Then the version is `reviewed`. A rewrite nobody reviewed is `waiting`. Anything else, including a version with no record of Prose at all or with a status alone, is `earlier`. Nothing is migrated: each saved version stays as it was written. The account page reads such a record the same way (`standing` in `apps/web/lib/outreach.ts`).

An earlier version that came through then is still the copy: a rep was shown it, and may have sent it. When the rep asks for it to be changed, Prose is handed that copy like any other and writes the new version. An earlier version that did not come through is not brought through now, since Prose is no longer asked to reword a draft. It has no copy, a turn that meets it is told to have a new version written, and it is handed none of the old text to write from.

The account page and Slack read the saved version for the requested recipient and selection. A private delivery review binds the sender, recipient, channel and exact copy. The rep must approve that review before delivery.

Drafts and notes are their own documents beside the accounts (`outreach/<domain>.json`, which also holds the requests, and `outreach/feedback.json`). The account record is untouched, and the account page reads the drafts only for the popup below.

### Draft outreach on the account page

Under the overview’s Recommended outreach, “Draft outreach” opens a popup with an email and a LinkedIn note to the recommended person. The rep copies either one. Nothing is sent and no mailbox is connected.

| Account | Where the draft comes from |
| --- | --- |
| Researched from a domain | The latest version the specialist saved for the recommended person. `GET /accounts/<domain>/outreach` reads it from `outreach/<domain>.json` in the store, and `POST` asks the agent through `POST /eve/v1/outreach` with that person. The popup then reads again until the request is no longer `open`. |
| The sample | Its fixture: the draft the first signal the recommendation cites carries for the person. |

The rules for the route are in `apps/web/lib/outreach.ts`:

- The person is the one the page recommends, read from the record. A request cannot name anyone else or add a direction.
- A Prose-authored draft shows the saved subject, body and LinkedIn text as soon as it is available. The popup also recognizes the rep’s own edits and usable versions from the earlier rewrite workflow.
- A saved draft is shown only while the page still holds every finding it cites. One that cites a finding a refresh dropped, or one withheld since, is not shown.
- Opening the popup for a person nobody has drafted for asks for a draft once. After that a new one is written only on “Redraft”, “Try again” or “Write draft”. A request made while one is being written joins it.
- A request that ended with no draft shows the agent’s reason, and a failed one shows the error, each with a way to ask again.
- A read-only copy has no agent. It shows a draft saved with its snapshot and starts none.

Each signal has the same button: at the end of its row and among the row’s tools wherever signals are listed, and among the actions of the signal’s own record. It opens the same popup, with the draft written from that signal.

- The draft is to the person the record ties to the signal, who is the one its row names as its owner (`signalRecipient` in `apps/web/lib/model.ts`). A signal about a team, or about people the account does not hold, has no such person, and nobody is stood in for them. The popup asks the rep who the draft is to, from the people the account holds (`signalChoices`), and asks for nothing until they have said. An account that holds nobody says so. The brief tells Prose when the rep selected the recipient and the record offers no direct tie to the finding.
- It is that signal’s draft or none. The route reads and asks by the signal (`GET` and `POST /accounts/<domain>/outreach` with `signal`), and a saved version is shown only when it was written for this signal and this person, opens on this finding, and the finding still reads as it did: its wording, its date, whether it is resolved, and each source’s address, passage and date (`apps/web/lib/signal-draft.ts`, kept word for word with the agent’s). A refresh that confirms the finding keeps its draft. One that changes it leaves the earlier version behind, and the next press asks for a new one.
- A draft saved for the recommended outreach, for another signal or for the person in general is never opened in its place, and a signal’s draft is never opened in theirs.
- The sample’s is built from its fixture: the subject, opening and question the signal carries for its owner.

Prose is on when `PROSE_API_KEY` is set, and that is its only setting. Without it research runs as before and no draft is written. `lib/prose.ts` posts to `https://api.slashy.com/v1/chat/completions` with the model `prose`, as its [API reference](https://labs.slashy.com/docs/api-reference/create-a-chat-completion) gives them. Each request is a fixed instruction for the channel, which tells Prose that it is the writer, that the facts are the brief’s and that no em dash is used, and the brief. The address and model are fixed in code and a redirect is not followed. A brief that holds an email address or something shaped like a key is not sent, and a text that comes back holding an address, a phone number, a key or working notes is not kept.

On a published person’s page, **Saved draft** opens the latest draft written for that person independently of a signal or recommendation. The popup reads `GET /accounts/<domain>/outreach/person?person=<key>`. Opening it does not generate a new version.

## Personas plan the search and prove nothing

The buying-group specialist plans its role searches from Cognition's ICP and persona guide. There is one copy of the guide, `apps/agent/agent/skills/cognition-icp-personas/SKILL.md`. The account agent loads it as a skill, and the specialist, which cannot load its parent's skills, mounts the same file as a skill of its own (`agent/subagents/buying_group/skills/cognition-icp-personas.ts` imports its text at build time). Edit the guide once and both agents read the change.

On a first pass the specialist loads the guide and its own method skill, `cognition-buying-center`, before its first role search. The method fits the guide to the account: it reads the size and shape of the engineering team from the company facts and the org chart, decides which rows of the buying-center map this company plausibly has as separate jobs, refines a search that missed, and ranks the people found. A small team gets a small group, with one person plausibly holding several roles. It is not given an enterprise buying group.

A persona is a hypothesis about the account. It is never evidence of authority, of a reporting line or of a fact about the company. A title that matches a persona still gets a title-based role, and reporting lines still come only from The Org.

Personas stay internal. The specialist says which persona led it to someone in its reply to the account agent, and nowhere a rep reads. A person's Context line on the People list is two short plain sentences, about 15 to 25 words: what the person does, from their title and any source about them, then why a rep would reach out, worded as one question to ask because it is not yet verified. The first-contact rationale adds the one unknown that matters most. This is guidance in the specialist's instructions, its method skill and the tool descriptions. Nothing validates the text, because a source fact can legitimately contain the word (a company called Persona, for one).

The scripted pass, which has no model, writes the same shape from what its lookups returned: the title, the company, and the search question the person matched (`scriptedContext` in `lib/roles.ts`). It states no responsibility the title does not.

## Searching people by what they do

The buying-group specialist has two ways to find people. `find_people` is the role search: Deepline's company-to-contact play, which matches titles at the account's domain. `find_people_semantic` is a search of professional profiles for one sentence about the work, for a responsibility that titles hide or that the company words its own way. The specialist decides when a question warrants it and may ask the same question both ways. It is a second search and never a replacement.

The semantic search is Exa's people search, run as Deepline's atomic `exa_search` tool on the organisation's connected Exa key (`lib/semantic-people.ts`): `category: "people"`, `type: "neural"`, the sentence with the company's name and domain in it, and highlights. It is a tool and not a play, so no play file is added and no saved play has to be deployed, and it is run without `--max-credits`, which the CLI accepts for plays only. One call returns at most ten profiles, and a run sends at most `RESEARCH_MAX_SEMANTIC_SEARCHES` calls (four unless set).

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

The account agent and its specialists, including the signals scout, use the shared model configuration (`lib/agent-model.ts`, from the choice in `lib/model.ts`). With the default AI Gateway configuration, the agent requests GPT-6.2 Sol (`openai/gpt-6.2-sol`), at medium reasoning, on OpenAI's Ultrafast service tier.

| Setting | How it is sent | Why this way |
| --- | --- | --- |
| Model | The Gateway id `openai/gpt-6.2-sol` as the agent's `model`. | The deployment reaches AI Gateway with the project's own identity and needs no key. |
| Reasoning | `reasoning: "medium"` on the agent. | Eve passes it with each model call as the AI SDK's own reasoning option. The one exception is Eve's own recovery: a reply that came back empty because it ran out of output is asked for once more at low. |
| Service tier | `modelOptions.providerOptions.openai.serviceTier: "ultrafast"`. | Ultrafast is OpenAI's `service_tier: "ultrafast"`, a tier of its own. Eve and the Gateway client send OpenAI's provider options to Gateway untouched, and the OpenAI adapter sends this one as `service_tier`. Gateway's unified `gateway.serviceTier` accepts only `flex` and `priority` and replaces the provider's tier when it is set, so it is left unset. |

The tier is asked for by its exact name. Nothing substitutes priority, the SDK's `fast` alias for it, or the `openai/gpt-6.2-sol-fast` catalog model. If Gateway or OpenAI refuses the tier, the model call fails and the run is recorded as failed with that error. [OpenAI Ultrafast mode](https://developers.openai.com/api/docs/guides/ultrafast-mode)

`RESEARCH_MODEL=openai:gpt-6.2-sol` asks OpenAI directly for the same model, on `OPENAI_API_KEY`, with the same two settings. The label then reads `openai/gpt-6.2-sol, medium reasoning, ultrafast tier`. What changes is who runs each built-in:

| Part | Through AI Gateway | On an OpenAI key |
| --- | --- | --- |
| Model calls | Gateway, with the project's own identity. | OpenAI's Responses API through Eve's `openai()` helper, which reads `OPENAI_API_KEY`. The OpenAI adapter Eve ships takes `serviceTier: "ultrafast"` by that name and sends it as `service_tier`. |
| Context window | Read by Eve from the Gateway model catalog. | 200,000 tokens, which `lib/agent-model.ts` sets for every model it builds from a key. Eve compacts a session by this number. |
| A session's saved history | Sent as the Gateway client sends it. | Sent whole with `store: false`, so no request asks OpenAI to look up an item by id (`lib/portable-history.ts`). A session that began through Gateway carries on: its tool calls and results go as their content, and a search Gateway ran goes as an ordinary function call and its output. Reasoning carries over as encrypted content, and reasoning saved without it is left out. |
| The thread's search (`public_search`) | Parallel in `turbo` mode, in one step asked of the agent's model. | The same search. That one step still goes through Gateway, asked of `openai/gpt-6.2-sol` at the same reasoning and tier, so the server has to reach Gateway as well. Without that the tool answers `unavailable` and makes no call. |
| Signals search (`web_search`) | Parallel, through Gateway. | OpenAI's own web search. Eve gives a direct OpenAI model its vendor's search and does not apply `provider: 'parallel'` to it. |
| Page reads (`read_source`, Eve's `web_fetch`) | The server's own fetch. | The same. |

`RESEARCH_MODEL` names another choice: `scripted` for the fixed pass with no model, `openai:gpt-6.2-sol` for the same model and settings on `OPENAI_API_KEY` (the table above), or any other Gateway id or `anthropic[:id]`, `openai[:id]`, `chatgpt[:id]`, which run as named on the provider's defaults with no reasoning or tier set. With no `RESEARCH_MODEL`, a server that has `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` uses that key before Gateway, and a machine with no credential runs the scripted pass. Eve reads the agent's model when it builds, so a changed setting takes effect on the next deployment.

`GET /eve/v1/research` reports the choice as `model`, `reasoning` and `serviceTier`, and each run record keeps the label it was admitted with, for example `openai/gpt-6.2-sol via AI Gateway, medium reasoning, ultrafast tier`. These are what the server asks for. The tier a call was actually served on is in the provider's response.

## Engineering tools and competitive context

Research the team's engineering workflow alongside its firmographics. Record the tool, team or repository, local or hosted execution, who initiates work, who reviews it, adoption scope, dated evidence and any unresolved questions. A tool mentioned by an employee, a bounded pilot and a production default have different implications. Preserve the original product name on dated evidence.

The compact account view should answer which tools a team uses, whether it is evaluating them, and what a named user or buyer has said about the experience. Record an assessment with its speaker, date and scope. A merge rate is an outcome; it does not tell us whether the buyer likes the tool or wants to switch. Unknown use and a confirmed decision to decline a product are separate states.

A post can substantiate several facts while keeping a single evidence record. For example, a platform lead's dated account of a Droid pilot can update the tool's usage and feedback fields. If the lead also says the team will select a vendor next month, that decision is an intent signal. The summary can surface the upcoming decision and link to the underlying records. The rep can open the original post in context from either record. A post that only mentions routine tool use stays available as evidence without creating a new intent event.

A replacement opportunity requires overlap on the same workflow, and actual displacement requires evidence that work or budget moved. An incumbent's customer logo alone establishes neither. [Research and buyer questions](competitive-landscape.md)

The vendor landscape itself is product knowledge, held by the agent as the `cognition-competition` skill and the dated research behind it ([Competitive reference](../apps/agent/README.md#competitive-reference)). An answer about a competing tool, on the page or in a Slack thread, keeps three things apart: what the account's record shows it uses, what the research says about the vendor as of its date, and what follows for Devin, which is a judgement. The research never shows that an account uses a tool, and an answer drawn from it saves nothing to the account.
