# Cognition account research agent
Working notes from the December 7 design conversation

## The experience Karim described

A rep gives the Slack agent one company name or domain. For a name, the agent does enough discovery to present likely matches and usually asks for confirmation. For a supplied domain it checks the website and resolves the company identity. Once the account is confirmed, the research job starts. A targeted independent subsidiary gets its own research. Parent-company context can be shown without researching the parent.

Once identity is confirmed, the rep can open the permanent, Cognition-branded account page immediately. The page fills in as evidence arrives. Post the first useful, verified finding in Slack as soon as it is available, even if ownership is still being researched. Update that same message as the agent learns more and keep the permanent page link in it. Contact details fill in on the account page without individual Slack updates. The wording and layout of the summary remain open for experiments.

The page exposes successive levels of detail for each item. A person appears as soon as the agent establishes their identity and relevance. Their role, connection to the project, and supported reporting relationships can appear as those become known. The agent automatically looks up work email and phone for relevant people in the hierarchy, including decision makers. Each field appears when its own lookup resolves. Contact lookup for one person can run while the agent discovers another person or investigates engineering work. A pending or unsuccessful lookup leaves the person and their research visible. For companies, relevant engineering work, posts, repositories and sources can likewise appear as they are discovered.

Each Slack thread retains its account context. Other threads on the same account reuse the same page. On return, the agent reads the existing research, verifies it, and refreshes the page. Attributed factual corrections are shared. Individual writing preferences stay with the rep. A weekly refresh of Cognition positioning, product changes, and customer examples is under consideration.

An ordinary research request covers the full research job. Outreach starts when the rep asks for it. The agent should then be able to draft email and LinkedIn messages using the current research, and use feedback on those messages. A rep who explicitly requests the full outreach workflow should be able to start with just a company. Actual delivery permissions remain open.

## Logos, profile photos and sources

The account header uses Context.dev Logo Link with the confirmed account domain. The image URL is `https://logos.context.dev/?publicClientId={publicClientId}&domain={domain}&type=icon&theme=light`. Logo Link supplies a monogram when it has no logo. [Logo Link](https://docs.context.dev/brand/logo-link)

People rows, org-chart nodes and person details reuse the photo for the matched person. The planned Deepline person-enrichment Play looks up the confirmed LinkedIn URL with Crustdata Person Enrich and reads `basic_profile.profile_picture_permalink` when present. The person appears immediately with initials until a photo is available. Photo, email and phone resolve independently. [Crustdata Person Enrich](https://docs.crustdata.com/person-docs/enrichment/reference)

For X posts, display the actual author's handle and X avatar. A matched Crustdata profile can supply `social_handles.twitter_identifier.slug`. Use X user lookup with `user.fields=profile_image_url` for the account and avatar. Use xAI X Search to discover relevant posts, retaining the author and original post link. An unresolved handle or missing photo leaves the fallback visible. [X user lookup](https://docs.x.com/x-api/users/lookup/integrate) · [xAI X Search](https://docs.x.ai/developers/tools/x-search)

Keep source links and dates with the relevant intent signal or post. Omit the standalone Sources panel and navigation tab. These provider calls describe the intended integration. The Paper examples use fictional identities and sample portraits.

## Reporting lines

Reporting lines come from The Org and from nowhere else. A research run or a refresh asks The Org once for the account's domain (`GET https://api.theorg.com/v1.2/companies/org-chart?domain={domain}&section=orgChart`, with the server's `THE_ORG_API_KEY` in the `X-Api-Key` header) and saves what comes back as the account's `orgTree`: each position, the manager id The Org gave it, the request it came from and when it was read. The tree is drawn on the overview and on the Org chart tab as an expandable chart, above the roster of people the account already holds.

The tree adds nobody to the account and moves nobody. A position on it cannot be published into the buying group. A position is joined to a person or roster row already on the account only when the whole name matches and exactly one position, at most one person and at most one row carry that name. Anyone The Org names differently, or does not name, stays where they were and is listed as having no reporting line stated. A manager is never read from a tier, a title, the order of a list or anything a model writes.

A slow or failing answer is retried within the read. A refusal, a missing chart or a server with no key is recorded as the lookup's result on Activity. A refresh that cannot read the tree keeps the one already saved, with the date it was read. An account saved before the tree existed gets one on its next refresh.

To add a tree to one saved account without a research run, use `npm run org-tree` in `apps/agent`. With `--from` it takes the tree from a saved response of the request above and calls no provider. It changes the account's tree and nothing else, never creates an account, and writes only with `--write`.

```zsh
npm run org-tree -- tldraw.com --from /path/to/saved-response.json
npm run org-tree -- tldraw.com --from /path/to/saved-response.json --write
```

The command writes to whichever account store its environment selects, as the apps do: the local files by default, or the hosted store when it is run with `ACCOUNT_STORE=blob` and that store's `BLOB_READ_WRITE_TOKEN`.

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
