---
description: "Use when deciding whether an account fits Cognition's ICP, scoring fit signals, or mapping the buying center, personas and direct reports to target."
metadata:
  snapshot: "2026-12-08"
  source-file: "icp-and-personas.md"
---
<!-- Snapshot 2026-12-08. Source of truth: cognition-knowledge/icp-and-personas.md. See sources.md for every URL. -->

# Who Cognition sells to (snapshot 8 Dec 2026)

## 1. What Cognition says about its own customers (quoted)
- "Our customers are primarily the largest enterprise companies in the world. Before they buy, they will consult with market research vendors like Gartner, IDC, and Forrester." ([Head of Analyst Relations JD, published 2026-10-20](https://jobs.ashbyhq.com/cognition/a3f31e70-e948-44d0-8ce3-f16b2979ff52))
- "Cognition works with engineering leaders who are figuring out how to introduce AI into some of the largest and most complex organizations in the world. They're making decisions about how thousands of engineers will work, which systems to modernize…" ([Customer Community Lead JD, 2026-11-24](https://jobs.ashbyhq.com/cognition/b8f45f85-9b82-48bf-ba1b-cd5b291add69))
- Regional Sales Director roles "driving net-new and expansion revenue across **Fortune 500 accounts**"; a separate **Digital Native** RSD covers "early stage through enterprise companies" (posted 2026-11-27, [jobs.ashbyhq.com/cognition](https://jobs.ashbyhq.com/cognition)).
- ABM role: own demand "across our highest-priority verticals and major strategic accounts… Cognition's ICP, buying committees, intent signals, pain points, technical environments, buying triggers" ([ABM/Enterprise Demand JD](https://jobs.ashbyhq.com/cognition)).
- Account Director JD: "Navigate layered customer organizations including working directly with C-suite executives, Tech and AI leaders, procurement and legal stakeholders… qualify the best use cases and teams to deploy Devin."
- Reach claims:
  - "six of the eight US G-SIBs and three of the six top US health insurers" ([McKinsey alliance, 2026-11-16](https://devin.ai/blog/cognition-mckinsey-alliance))
  - "100+ Fortune 500" customers (Scott Wu interview, 2026-11-24; interview claim)

## 2. Segments (tiers)

| Tier | Definition | Why it fits | Evidence | Status |
|---|---|---|---|---|
| **T1: Global enterprise, regulated** | Fortune 500 / Global 2000 with 1,000+ engineers. Banks, insurers, health payers, pharma, automotive, aerospace, telco, public sector. | Large legacy estates (COBOL, .NET, Java 8, Perl), security backlogs, outsourcing spend to displace, need for VPC/compliance | Citi, Goldman, Itaú, Nubank, Elevance, Mercedes, GE Aerospace, MHI, Evinova, US Navy, NASA | Quoted focus |
| **T2: Large digital natives / scaled tech** | 200–5,000 engineers, cloud-native, high PR volume | Throughput, on-call, test automation, Bots | Wayfair, Gap (ecommerce), Ramp, AngelList, Airbyte, Modal, Mercor, Rohlik | Quoted ("Digital Native" sales team) |
| **T3: AI-native startups / scale-ups** | <200 engineers, agent-forward culture | Fast adoption, Bots, % of PRs by Devin; self-serve Teams/Max | EBANX, Común, Eon, Exa, Reducto, Decagon, Fireworks, Bilt, Melius, Tavrn | Quoted (startup program, Teams plan) |
| **T4: SIs / IT services / consultancies** | Sell Devin-powered delivery, or use it to protect delivery margin | Partner and customer at once | Infosys, Cognizant, LTM, Endava, WPP, AHEAD, zeb, McKinsey (alliance) | Quoted |
| **T5: Public sector / defense** | Federal agencies, primes | FedRAMP High (Desktop/CLI), GovCloud, IL4–6 | Army, Navy, Treasury, NASA-JPL; Anduril, Palantir, SNC | Quoted |
| **T6 (new): Game / graphics studios** | Indie to mid studios on Unity/Unreal/Godot | GPU VMs, Bots, credits program | Program launched 2026-12-02; no external customer story yet | New. Low-confidence enterprise fit |

**Geographies with dedicated teams (2026-12-08):**
- US: SF, NYC, Austin, DC.
- UK/Europe: London, Madrid.
- Japan: Tokyo.
- APAC: Singapore; Sydney roles.
- LatAm: São Paulo.
- MENA: Dubai, Riyadh, Doha.
- Also South Korea, India, Thailand.

Prioritise accounts in these regions; local proof exists for UK, Japan and Brazil.

## 3. Fit signals (score accounts with these; INFERRED from customer stories + use-case catalogue)

Strong signals (each ties to a published proof point):
1. **Named legacy modernization**: COBOL/mainframe, .NET Framework, Perl, Struts, Java 8, Oracle/Teradata/Informatica/Redshift exits. Look in job posts, RFPs, annual reports and SI contract news. → use case 1/2
2. **Security debt in public**: breach or CVE headlines, large AppSec hiring, regulator findings, scanner vendor case studies (Snyk/Checkmarx/Veracode/Wiz). → use case 3 / Red Teaming
3. **Reliability pain**: public incident history or status-page outages, SRE/on-call hiring, Sentry/Datadog/PagerDuty stack. → Oncall
4. **Executive AI-productivity mandate**: CEO/CTO quotes on AI engineering productivity, flat engineering headcount with growth targets, earnings-call mentions of "agentic". → org-wide throughput, AI Productivity Guarantee
5. **Large engineering org with outsourcing/vendor spend**: Citi's "30% vendor spend" story is the template. → CFO/procurement angle
6. **Already using a competitor**: Copilot, Claude Code, Grok Build (ex-Cursor), Codex. This is not disqualifying. Cognition positions Devin as complementary/async, and Devin Desktop can run Claude Agent/Codex via ACP. → "cloud agents for async work"
7. **Mobile parity / platform sprawl / small team with big surface** → Bots
8. **GPU/graphics/ML workloads** → GPU VMs (new)

Negative or caution signals:
- Strict air-gap required for the full cloud agent. Only Desktop/CLI are FedRAMP High Authorized; Devin Cloud is In Process.
- No GitHub/GitLab/Bitbucket/Azure DevOps (unusual VCS).
- Very small engineering team with no backlog. Self-serve is the right route, not an AE motion.
- Recent public commitment to a single competitor platform. Still possible, but lead with a complementary wedge (Review, Security, Oncall).

## 4. Buying center map (who to find at each account)

Cognition's JD names "C-suite executives, Tech and AI leaders, procurement and legal". Map these roles to titles, and pull their **direct reports** too (the take-home asks for buying centers plus direct reports).

| Role in deal | Typical titles | What they care about | Devin hook | Proof to cite |
|---|---|---|---|---|
| **Economic buyer** | CIO, CTO, Chief Digital/Technology Officer, CEO (smaller co.) | Cost of engineering, vendor/outsourcing spend, speed of transformation, board AI narrative | AI Productivity Guarantee (up to $10M); vendor-spend reduction; modernization timelines | Citi (CEO quote, 30% vendor spend), Mercedes (8 months → 8 days), Comarch (5 yrs → 18 months) |
| **Technical champion** | VP/SVP Engineering, Head of Platform Engineering, Head of Developer Experience/Productivity, Distinguished Engineer | Throughput, DORA metrics, toil, developer experience, rollout friction | Cloud agents in parallel, Slack/Jira/Linear integrations, Review, Bots | Wayfair, Access Group, Ramp |
| **AI/innovation leader** | Chief AI Officer, Head of AI Engineering, GenAI CoE lead | Getting from pilots to production; model choice; governance | Model-agnostic "agent lab"; Plugins/Skills governance (BlackRock); hierarchical budgets | BlackRock plugins post, Citi scale |
| **Security buyer** | CISO, Head of AppSec, Offensive Security/Red Team lead, VP Security Engineering | Vulnerability backlog, MTTR, pentest cost/cadence, false positives | Security Swarm, Remediation Program, **free Red Teaming test through Jan 2027** | Itaú 70% auto-remediated; Pylon "no false positives" |
| **Reliability owner** | VP/Head of SRE, Infrastructure, Production Engineering; Head of Support Engineering | MTTR, pages, incident cost, peak-season risk | Devin Oncall | Gap, Modal, AngelList, Reducto |
| **Modernization owner** | Head of Enterprise Architecture, Mainframe/Legacy program director, Transformation Office, Head of Data Platform | Program timelines, SI cost, risk | Devin + FDEs + SI partners; Databricks/MongoDB/AWS Transform | Itaú, Nubank, MHI, Comarch, AngelList |
| **Quality owner** | Head of QA/Test, SDET lead, release management | Regression time, coverage, release cadence | Test generation, QA Bot | RV Tech, Litera, Wayfair |
| **Finance / procurement** | CFO, VP Finance, IT Procurement, FinOps, Vendor management | Predictable spend, ROI, consumption risk | Hierarchical budgets, efficiency cost controls, Guarantee, marketplace purchase (AWS/Azure/GCP commits) | Citi vendor-spend; Guarantee FAQ |
| **Risk / legal / compliance** | CISO office, DPO, General Counsel, Model Risk (banks) | Data use, retention, IP, residency, auditability | SOC 2 Type II, ZDR with model providers, no training on enterprise data without consent, VPC/Dedicated, CMK, BAA, FedRAMP | Trust Center |
| **Partner influencer** | SI account lead (Infosys, Cognizant, LTM, Accenture-type), McKinsey partner, AWS account team | Delivery margin, co-sell | Partner programs, marketplace co-sell | Infosys/Cognizant/LTM posts |

**Direct-report heuristics (for Eve's org mapping):**
- Under the CTO or CIO, look for VP Platform, VP Infrastructure/SRE, Head of DevEx, Chief Architect, Head of QA, and Head of Data.
- Under the CISO, look for Head of AppSec, Red Team lead, and Vulnerability Management lead.
- In banks, also look for **Heads of Engineering per line of business** and "Engineering Excellence"/"Developer Productivity" groups.

## 5. Persona messaging cheatsheet (one line each)
- **CIO/CTO:** "Cognition guarantees Devin delivers at least the engineering value you pay for (up to $10M in credits). Citi now runs it across 14,000 engineers."
- **VP Eng/Platform:** "Wayfair's 1,600 engineers merged 40,000+ Devin PRs. Agents run in parallel in their own VMs and report in Slack."
- **CISO/AppSec:** "One free Devin Red Teaming test per org through January 2027. It finds issues on live systems and hands back merge-ready fixes."
- **SRE:** "Modal has Devin investigate 80% of incidents before an engineer opens the thread."
- **Modernization lead:** "Itaú moved 59 .NET services to Java 6x faster; Mercedes cut an 8-month COBOL estimate to 8 days in a pilot."
- **CFO/procurement:** "Buy through AWS/Azure/GCP marketplaces, set hierarchical budgets, and back it with a value guarantee."

All lines above are drafts built on sourced facts. Regenerate per account; never send them as-is.
