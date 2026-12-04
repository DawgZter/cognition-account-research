---
description: "Use when picking a Devin use case for an account or choosing a customer proof point or metric (by industry, region, scale) for a brief, email or LinkedIn message."
metadata:
  snapshot: "2026-12-08"
  source-file: "use-cases-and-proof.md"
---
<!-- Snapshot 2026-12-08. Source of truth: cognition-knowledge/use-cases-and-proof.md. See sources.md for every URL. -->

# Use cases → proof points (snapshot 8 Dec 2026)

How Eve uses this file:
1. Find the account's **observable pain** (job posts, engineering blog, earnings call, incidents, migrations, CVEs, hiring freezes).
2. Map that pain to ONE use case below.
3. Pick the 1–2 **closest-peer** proof points by industry, size, stack or region.
4. Never borrow a proof point whose context doesn't match, such as a startup metric for a G-SIB.

## A. Use-case catalogue (what Cognition itself markets)

| # | Use case | Best-fit signals in an account | Devin surface | Strongest proof (peer → metric, date) |
|---|---|---|---|---|
| 1 | **Legacy modernization / code migration** (COBOL→Java/cloud, .NET→Java, Perl→Go, framework/version upgrades, monolith → modules) | Job posts for COBOL/mainframe/.NET/Struts; "modernization" in 10-K/annual report; SI modernization contracts; end-of-life stacks | Devin Cloud (+ FDEs; partners Infosys, Cognizant, MongoDB AMP, AWS Transform) | Itaú: 6x faster .NET→Java (59 services), 5x faster SQL Server migration of 800 DB objects (2025-12-02). Nubank: 8–12x eng-time efficiency, 20x cost savings on a multi-million-LOC ETL monolith (2024-11-14). Comarch: 10M-line ERP, 5 yrs → 18 months, epic cycle 80.5 → 13.5 days (2026-09-16). Mercedes-Benz: in a 4-week pilot, Devin analysed 200,000+ lines of COBOL and cut estimated modernization time from 8 months to 8 days; it then deployed the full suite in R&D and IT (2026-04-27, [blog](https://cognition.ai/blog/mercedes-benz-cognition)). MHI (Japan): COBOL data-link migration ~3 yrs → ~1 yr expected. DeNA: 6x Perl→Go. Fortune-500 COBOL post ([blog](https://cognition.ai/blog/how-devin-is-modernizing-cobol-at-fortune-500-companies)). Access Group: 480x faster on legacy migration tasks (2026-10-08). |
| 2 | **Data platform migration** (Redshift/Teradata/Oracle/SQL Server/Informatica → Snowflake/Databricks) | Databricks/Snowflake job posts; warehouse consolidation; Informatica EOL | Devin for Databricks Migrations (2026-11-19) | AngelList: Redshift→Snowflake 5.2x faster (2026). Wayfair: 8–12x faster database migrations (2026-11-09). Itaú SQL Server objects (above). |
| 3 | **Security vulnerability remediation / AppSec backlog** | Large Snyk/Checkmarx/Veracode/Wiz backlog; CVE news; AppSec hiring; regulator findings; PCI/SOX | Devin Security (Swarm, Scans, Threats, Remediation Program, Security Bot, **Red Teaming** for live systems) | Itaú: 70% of security vulnerabilities auto-remediated. Red Teaming launch quotes: Pylon "didn't see a single false positive" (2026-12-07). ~20% of all Devin sessions are security work (2026-12-03). LTM managed remediation for banks (2026-07-28). |
| 4 | **Incident response / on-call / production reliability** | SRE/on-call hiring; public status-page incidents; Sentry/Datadog/PagerDuty stack; support-escalation backlog | **Devin Oncall** (Alert Responders, Support + Bug Responders) | Modal: useful early investigation on 80% of incidents. AngelList: root-causes 70% of incidents (vs 20% for homegrown agent), 50% handled end-to-end in a week. Reducto: weekly pages 3–5 → ~0. Gap Inc.: "millions in sales recovered", proactively finds/fixes ecommerce issues at 1,500+ orders/min peak (2026-11-25). Crosby: first pass on 20–40 bugs/alerts per day in ~5 mins. Tavrn: 35-second median alert → investigation. |
| 5 | **Tech-debt burn-down / maintenance at scale** (flaky tests, lint, dependency bumps, N+1 queries, feature flags) | Big monorepos; "platform"/"developer productivity" teams; DORA metrics talk | Devin Cloud + Schedule Devins + Bots | Ramp: 80 PRs merged/week, 10,000+ hrs/month saved on rote tasks (2025-03-25). Gumroad: 1,583 PRs merged, #1 contributor in 5 of 7 repos (2025-05-07). |
| 6 | **Test generation / QA / regression** | QA/SDET hiring; low coverage; manual regression cycles; regulated release gates | Devin Cloud, Bots (QA Engineer template), Devin Review | RV Tech (Rivian–VW JV): 10–15x test-generation velocity (2026-04-20). Litera: 93% faster regression cycles, +40% coverage (2025-08-25). Wayfair: regression testing 2 weeks → 1 hour. Comarch: coverage 60% → 100%. Itaú: coverage ~50% → 90%+. |
| 7 | **Org-wide engineering throughput** (AI-native SDLC, "every engineer runs agents") | CEO/CTO public AI mandates; engineering-headcount freeze with growth targets | Devin Cloud + Desktop + Review + Bots | Wayfair: 1,600+ engineers, 40,000+ Devin PRs merged, 2.78x PR throughput on one team (2026-11-09). Access Group: 5x PRs merged YoY, 2,000+ engineers daily, 250 products (2026-10-08). EBANX: 92% of merged PRs authored by Devin; 6-week workstream in 12 hours (2026-08-20). Citi: CEO Jane Fraser on the Q3-2026 call (2026-10-13): "14,000 of our engineers use our main agentic coding tool, Devin", tech vendor spend -30% YoY (see note). |
| 8 | **Persistent outcome ownership (Bots)** | Parity gaps (iOS vs Android), latency/perf OKRs, release management pain, small team / big surface | **Devin Bots** | Bilt: "about 1,600 PRs" in a week from Bots (Will Laughlin, VP Eng, 2026-11-17). Fireworks: "tripled my productivity overnight." Cognition's own Android Bot: 1,134 PRs in 44 days. |
| 9 | **Code review at scale** | PR queues; reviewer burnout; "AI code is flooding review" | Devin Review 2.0 | Typical review $0.25–$0.75; 82% cheaper since August (2026-11-05). |
| 10 | **Documentation / codebase understanding / onboarding** | Large polyrepo estates; M&A integrations; offshore/SI handovers | DeepWiki, Ask Devin, Codemaps | Itaú: 300,000+ repos documented. Airbyte: docs kept current for 700+ connectors, 990 issues triaged in 90 days (2026-09-29). |
| 11 | **Data analysis by non-engineers** | Data team backlog; BI request queues | DANA / Devin in Slack | Eight Sleep: support manager built a pipeline + dashboard in <1 hour; "8x more across the whole company". Ripple Treasury: 70 teammates outside engineering using Devin for technical Qs; untriaged bug backlog -75% (2026-09-17). |
| 12 | **Regulated delivery (GxP, HIPAA, FedRAMP)** | Life sciences, healthcare, public sector | Devin Cloud / Desktop (FedRAMP High), BAA | Evinova (AstraZeneca group): 8x faster GxP documentation, 66% of clear-cut bugs fixed autonomously (2026-04-30). Tavrn: 6x output "inside HIPAA constraints". Gov: Army, Navy, Treasury, NASA-JPL users (2026-02-25). |
| 13 | **Services/SI delivery margin** | IT services firms, consultancies, agencies | Devin for partners | Endava: 2,000+ employees provisioned (up from 200 seats late 2025), ~30% delivery productivity, 78% PR merge rate (2026-08-20). WPP Enterprise Solutions: 30–40% SDLC efficiency, won a 3-yr renewal; test-framework migration 80 → 8 days. AHEAD: 8–40x across 8 use cases; 3 APIs in a day vs 4 weeks (2026-06-22). Cognizant + Cognition at Odyssey Logistics: "37% net cost saving" (devin.ai/customers listing card, checked 2026-12-08). |
| 14 | **Game / graphics / GPU development** (NEW) | Unity/Unreal/Godot studios; simulation; ML teams needing GPUs in CI | Devin Cloud GPU VMs (NVIDIA T4), Bots, Devin for Gaming program | Jenny Xu's Talofa studio: ~50 → 1,900 PRs/week with ~20 Bots (2026-11-17). Talofa has since been sold to Cognition (GamesBeat, 2026-12-02), so treat it as an insider example. Keeno and Hidden Door are cohort/early-access users without metrics. **No arm's-length game-studio metric found as of 2026-12-08.** |

## B. Customer story index (devin.ai/customers, read 2026-12-08)

Format: Customer (industry, region): headline metrics. Story date. URL slug under `https://devin.ai/customers/`.

**Financial services / fintech**
- **Itaú Unibanco** (bank, Brazil): 6x .NET→Java (59 services); 5x SQL Server migration (800 objects); 70% vulns auto-remediated; 300k+ repos documented; test coverage ~50% → 90%+. 2025-12-02. `itau`
- **Nubank** (digital bank, LatAm): 8x eng-time efficiency (body says 12x), 20x cost savings, ETL monolith refactor. 2024-11-14. `nubank`
- **Citi**: the devin.ai/customers listing has a card "How Citi cut 30% of tech vendor spend with Devin" (checked 2026-12-08), but its detail page was not retrievable. Evidence is CEO remarks on the Q3 2026 earnings call (2026-10-13): 14,000 engineers on Devin, 30% YoY tech vendor spend reduction. Cognition's $78B post adds ">20x ROI" (2026-12-03). Rollout to ~40,000 devs reported 2025-07-14 (press). Use carefully: the 30% vendor-spend figure is Citi-wide, not solely attributable to Devin.
- **Goldman Sachs**: piloting Devin per CNBC (2025-07-11); named as a customer in the $78B post (2026-12-03). No metrics.
- **EBANX** (payments, Brazil): 92% of merged PRs by Devin; 6-week workstream in 12 hours; "150 engineers' worth" of output. 2026-08-20. `ebanx`
- **Ramp** (fintech, US): 80 PRs/week; 10,000+ hrs/month saved. 2025-03-25. `ramp`
- **AngelList** (fund admin): Redshift→Snowflake 5.2x faster (`angellist`); Oncall root-causes 70% of incidents (`angellist-oncall`). 2026.
- **Ripple Treasury**: untriaged bug backlog -75%; 3x bugs fixed/day; 70 non-engineers using Devin. 2026-09-17. `ripple`
- **Común** (payments, LatAm, 13-person eng team): 3x output; backend PRs 50 → 170/week; 82% of backend PRs by Devin. 2026-08-26. `comun`
- **Bilt** (rent rewards): 800+ PRs since Feb, 117 PRs/week, ">50% PR acceptance" (2025 story); Bots quote "about 1,600 PRs" in a week (2026-11-17). `bilt`
- **FE fundinfo** (fund data, UK): +10% eng capacity immediately; 2–4x projected; 1,800 repos. 2026-01-20. `fefundinfo`
- **Basis** (AI for accounting firms; used by 40%+ of the top 100 accounting firms): cloud agents. 2026-11-11. `basis`
- **Hippo** (insurance). 2026-06-25. `hippo`

**Retail / consumer / marketplaces**
- **Wayfair**: 1,600+ engineers; 40,000+ Devin PRs merged; regression testing 2 weeks → 1 hour; 8–12x faster DB migrations; 2.78x PR throughput on one team. 2026-11-09. `wayfair`
- **Gap Inc.**: "millions in sales recovered"; proactive ecommerce issue detection at 1,500+ orders/min peak; 75M sessions in the 9-day holiday period. 2026-11-25. `gap`
- **Rohlik Group** (grocery, CZ/EU): 2x engineering throughput; warehouse robotics integration in 8 months vs 2–3 years industry; 30x faster prototyping. 2026-08-24. `rohlikgroup`
- **Eight Sleep** (consumer hardware): "8x more across the whole company"; data use cases. `eight-sleep`
- **Gumroad**: 1,583 PRs merged, 85% merge rate, ~316 bugs root-caused. 2025-05-07. `gumroad`
- **Linktree** (50M+ users). 2025. `linktree`

**Industrial / automotive / aerospace / public**
- **GE Aerospace**: 2x user stories completed by a previously constrained team. 2026-08-16. `geaerospace`
- **RV Tech** (Rivian–VW JV): 10–15x test-generation velocity; 3–4 engineers moved from support back to product. 2026-04-20. `rvtech`
- **Mercedes-Benz**: 4-week pilot, 200k+ lines of COBOL analysed, 8 months → 8 days; global rollout of Devin + Windsurf + Devin for Terminal. 2026-04-27 ([blog](https://cognition.ai/blog/mercedes-benz-cognition)). The ex-Mercedes CIO now works at Cognition (2026-10-22).
- **Mitsubishi Heavy Industries (MHI)** (Japan; JA page): COBOL migration ~3 years → ~1 year expected; top-down mandate. `ja/customers/mhi`
- **NVIDIA, Elevance Health, Fireworks, US Navy, NASA**: named as customers in the $78B post (2026-12-03). No public metrics.

**Software / SaaS / AI-native**
- **The Access Group** (UK software): 5x PRs merged YoY; 480x faster legacy migration tasks; 50% of incoming bugs fixed report→PR; 2,000+ engineers daily across 250 products. 2026-10-08. `access-group`
- **Comarch** (Poland, ERP): see #1. 2026-09-16. `comarch`
- **Litera** (legal tech): 93% faster regression; 5 major products in 3 weeks; "250 engineers operating at the speed of a thousand". 2025-08-25. `litera`
- **The Citation Group** (UK compliance): 271 merged PRs at 80% merge rate; 50% efficiency improvement; 85% faster legacy app refresh. 2025-09-10. `thecitationgroup`
- **Airbyte**: 2x faster support-ticket resolution; 990 issues triaged in 90 days; docs for 700+ connectors. 2026-09-29. `airbyte`
- **Modal**: 80% of incidents get a useful early investigation. 2026-09-01. `modal`
- **Reducto**: weekly pages 3–5 → ~0; 10–15 min early warning before alerts fired. 2026-10-13. `reducto`
- **Exa**: engineers never pull code locally; multi-week Devin session → 30–40 PRs. 2026-08-04. `exa`
- **Eon**: 98% of merged Era PRs by Devin; 2,720 sessions launched by other sessions. 2026-11-11. `eon`
- **Melius**: "100 PRs a day with a small team". 2026-08-03. `melius`
- **Mercor** ($10B valuation): "engineers build around the clock". 2026-10-28. `mercor`
- **Hamming**: 25% of total code volume. 2025-08-20. `hamming`
- **Crossmint**: OSS (GOAT SDK). 2025. `crossmint`
- **Serval**: "How we took a browser agent from 24% to 100% in two days with Devin Bots". A Serval engineer's X article (2026-12-04, quoted by [Walden Yan, 2026-12-06](https://x.com/walden_yan/status/2129714118034903410)) describes a Bot running a hill-climb loop: child Devins each test one hypothesis, merges are gated by median-of-3 runs, and a different-model reviewer checks the work. The score went from a 24% median to 100% in ~46 hours, "nobody on the team wrote the fixes". Also a devin.ai/customers card. A good Bots pattern: "metric + Bot to improve it".
- **Gamma**: listing card "taught Devin to rebuild any slide pixel for pixel" (checked 2026-12-08; detail page not read).
- **Decagon, Fireworks AI, OpenRouter, Reducto, Bilt**: Bots launch quotes (2026-11-17).
- **Pylon, Parallel, Gumloop**: Red Teaming launch quotes (2026-12-07).
- **DeNA** (Japan): 6x Perl→Go; complex data analysis 1 day → 5 min; 100% company-wide rollout. `ja/customers/dena`
- **AI inside** (Japan): product development 6 → 3 months with 2 engineers + Devin. `ja/customers/ai-inside`

**Healthcare / life sciences / legal**
- **Evinova** (AstraZeneca group): 8x faster GxP documentation; 3x faster migrations; 66% of clear-cut bugs fixed autonomously. 2026-04-30. `evinova`
- **Latent Health**: 30% more PRs per engineer vs Claude Code alone; 50 automations; 100% of engineers active. 2026-10-08. `latent`
- **Tavrn** (HIPAA): 6x output (8 people "ships like fifty"); 35-sec median alert→investigation. 2026-09-01. `tavrn`
- **Compiled Health**: ~430 eng hours in two weeks. 2026-08-21. `compiledhealth`
- **Finch Legal**: 3,000 PRs; "20 months of engineering time" saved. 2026-07-16. `finch`
- **Crosby** (AI-native law firm): first pass on 20–40 bugs/alerts per day in ~5 min; Sentry noise -50%. 2026-09-29. `crosby`

**IT services / agencies (also channel partners)**
- **Endava**: 2026-08-20. `endava`
- **WPP Enterprise Solutions**: 2026-08-20. `wpp-enterprise-solutions`
- **AHEAD**: 2026-06-22. `ahead`
- **Infosys, Cognizant, LTM**: partnership posts (see company.md).

## B2. Additional public evidence (Exa customer census, 2026-12-08; not on devin.ai/customers; verify before quoting)
- **Santander UK**: "rolling out Devin to more than 200 engineers this week" (Ildefonso Olmedo, LinkedIn, [2026-04-24](https://www.linkedin.com/feed/update/urn:li:activity:7453379823508402176)). Scope only, no efficiency figure.
- **OCBC** (Singapore bank): "initial productivity gains of up to 30%"; SIT first-pass rate went from <50% to >80%; users grew from 200 to 2,000+ in 8 months (Cognition Singapore post [2026-04-30](https://cognition.com/blog/singapore); [Michael Chung, LinkedIn 2026-07-18](https://www.linkedin.com/posts/michael-hl-chung_ocbc-devin-cognition-activity-7484199082216030208-VWsN)).
- **Itaú (extra detail):** >75% of technology teams use it; bank-wide throughput +20–30%; cycle time -10–15% (Cognition posts, Apr–Sep 2026, per the Exa census).
- **Cognizant (own data):** Devin "cut time to release-ready code by more than 50 percent and accelerated greenfield development five to six times". **Odyssey Logistics**: throughput up ~⅓, 37% net cost saving ([Cognizant, 2026-09-23](https://news.cognizant.com/2026-09-23-Cognizant-and-Cognition-put-autonomous-AI-engineering-into-production-at-Odyssey-Logistics,-with-a-37-percent-net-cost-saving)).
- **WPP → Halfords**: 110% of contracted scope in 9 weeks (3 weeks early); unit-test coverage 80% → 99%.
- **Dell**: Codeium/Devin user; an internal poll found 78% wrote first code revisions faster ([Dell](https://www.dell.com/en-us/infohub/articles/making-the-case-for-software-development-with-ai)). Codeium-era.
- **ServiceNow**: ~10% productivity increase with **Windsurf** ([The New Stack, 2025-10-17](https://thenewstack.io/servicenow-says-windsurf-gave-its-engineers-a-10-productivity-boost/)).
- **Visma**: per Microsoft's customer story: "50% reduction in engineering costs", "2x developer productivity", "up to 10x on complex modernization" ([Microsoft, 2025-05-29](https://www.microsoft.com/en/customers/story/24262-cognition-ai-azure)).
- **Microsoft**: uses Devin internally and is a cloud partner (same source).
- **JPMorganChase**: deployed **Codeium** Enterprise (2024-10-31). Not evidence of Devin Cloud.
- **Philips (Enterprise Informatics)**: Code Scans test, estimated 96% PR merge rate and 700+ hours saved ([2026-09-16](https://devin.ai/blog/introducing-code-scans)).
- **Wells Fargo**: four-day Devin workshop (Cognition LinkedIn, 2026-10-29). Not a deployment.
- **Mitsubishi UFJ eSmart Securities** (DevinCon Tokyo panel, [2026-11-02](https://devin.ai/ja/blog/devincon-2026-insourcing-panel)): **no project-cost reduction yet; ~20% of coding output merged**. A candid limit; useful calibration for Japanese FS.
- **Hg** (PE): 20+ portfolio companies engaged with Cognition (2025-04-17). A PE channel.
- **Snyk**: partnership and integration (2025-10-15).
- **Logos only, no detail:** BNY ([London post 2026-01-28](https://cognition.com/blog/cognition-london)), Natura (São Paulo post), ActiveCampaign (AWS SCA), Lowe's, AT&T, Fox (devin.ai/automations), Hertz (devin.ai/enterprise), Cisco (Windsurf), Elevance, Verizon (interview mention, unverified).
- **Misattribution traps:**
  - Goldman's "3–4x" was a **forecast** by its CIO, not a result.
  - Citi's 30% vendor-spend drop came from insourcing; Citi did not say Devin made engineers 30% faster.
  - Rivian ≠ RV Tech (JV), so don't double-count.
  - Codeium/Windsurf deployments (JPMC, Dell, ServiceNow, Capital One) ≠ Devin Cloud deployments.
  - Cognition's own Global-1000 benchmark page says "Build and Test take 66% of spend and produce 74% of merged PRs" ([devin.ai/paid/cloud-agent-benchmark](https://devin.ai/paid/cloud-agent-benchmark)). It is undated.

## C. Proof-selection rules for Eve
- **Industry first, then scale, then stack.**
  - Banks: Itaú, Nubank, Citi (earnings-call quote), EBANX, FE fundinfo, OCBC (APAC), Santander UK (scope only).
  - Retailers: Wayfair, Gap.
  - Industrials and automotive: GE Aerospace, RV Tech, Mercedes, MHI.
  - UK: Access Group, Citation Group, FE fundinfo.
  - Japan: DeNA, MHI, AI inside.
  - LatAm: Itaú, Nubank, EBANX, Común.
- **Enterprise buyers (>1,000 engineers):** prefer Wayfair, Access Group, Itaú, Citi or Nubank. Avoid startup "% of PRs" metrics such as EBANX 92% or Eon 98%, because they can sound alarming to a regulated CTO.
- **"Ratio" metrics need context.** For 8–12x, 480x and similar, state the scope ("on legacy migration tasks").
- **Never combine two customers' metrics** into one claim. Never call a logo a customer unless it appears in a story, a Cognition post or a public customer statement.
- **Stale proof:** stories older than 12 months (Nubank 2024, Ramp/Gumroad 2025) are still valid but should be dated ("in 2024, Nubank…").
