---
description: "Use when you must show or check the source URL and access date behind a Cognition fact."
deferred: true
metadata:
  snapshot: "2026-12-08"
---

# Sources (accessed 2026-12-08)

## 0. Research methods and non-URL sources
- **Exa deep research** (`agent_run`, effort `ultra`), three runs completed 2026-12-08:
  - (a) Cognition company, products and pricing (≈53 KB report)
  - (b) competitive landscape (≈49 KB)
  - (c) public customer-evidence census (≈117 KB, 256 searches)
  - Raw reports are kept in the working folder `cognition-knowledge-work/exa_*.md`, not shipped.
- **Direct crawl:**
  - All ~97 cognition.ai/cognition.com blog posts
  - 327 devin.ai sitemap pages (product pages, devin.ai/blog, /customers/*, /ja/customers/*)
  - docs.devin.ai release notes (markdown); devin.ai/pricing, /bots, /bots/templates, /gaming-credits, /guarantee, /oncall, /outposts, /partners
  - All fetched 2026-12-08 with curl + BeautifulSoup
- **Ashby job-board API** `https://api.ashbyhq.com/posting-api/job-board/cognition`: 126 open roles, pulled 2026-12-08.
- **Context.dev** `brand-retrieve-unified` for cognition.ai (2026-12-08). It returned a stale employee range (51–200) and the X handle; used only to flag staleness.
- **X API** post lookups (2026-12-08): @cognition and @walden_yan posts cited inline. Post IDs were verified by direct lookup.
- **Take-home PDF** and the repo `DawgZter/cognition-gtm-research` (README.md, docs/account-research.md, docs/competitive-landscape.md, apps/agent/agent/*), read through the GitHub connector 2026-12-08.
- Eve framework docs (`eve` npm package v1.6.1, docs/instructions.mdx, skills.mdx, schedules.mdx) for drop-in conventions.

## 1. Cognition company blog (cognition.ai → cognition.com)
| URL | Used in | HTTP |
|---|---|---|
| https://cognition.ai/blog | system-prompt-cognition | 200 |
| https://cognition.ai/blog/1b-run-rate | company | 200 |
| https://cognition.ai/blog/ai-data-analyst | products | 200 |
| https://cognition.ai/blog/ai-guarantee | messaging, products | 200 |
| https://cognition.ai/blog/android-emulator | products | 200 |
| https://cognition.ai/blog/auto-triage | products | 200 |
| https://cognition.ai/blog/aws-sca | company | 200 |
| https://cognition.ai/blog/building-in-london | company | 200 |
| https://cognition.ai/blog/closing-the-agent-loop-devin-autofixes-review-comments | products | 200 |
| https://cognition.ai/blog/codemaps | products | 200 |
| https://cognition.ai/blog/cognition-at-78b | company, products | 200 |
| https://cognition.ai/blog/cognition-for-government | company, products | 200 |
| https://cognition.ai/blog/cognizant-cognition | company | 200 |
| https://cognition.ai/blog/corridor-joining-cognition | company | 200 |
| https://cognition.ai/blog/deepwiki | products | 200 |
| https://cognition.ai/blog/deepwiki-mcp-server | products | 200 |
| https://cognition.ai/blog/devin-can-now-manage-devins | products | 200 |
| https://cognition.ai/blog/devin-can-now-schedule-devins | products | 200 |
| https://cognition.ai/blog/devin-fedramp-high-in-process | company, products | 200 |
| https://cognition.ai/blog/devin-for-terminal | products | 200 |
| https://cognition.ai/blog/devin-fusion | products | 200 |
| https://cognition.ai/blog/devin-is-getting-a-windows-pc | products | 200 |
| https://cognition.ai/blog/devin-review | products | 200 |
| https://cognition.ai/blog/devin-security-vulnerability-remediation-program | products | 200 |
| https://cognition.ai/blog/frontier-code | products | 200 |
| https://cognition.ai/blog/funding-growth-and-the-next-frontier-of-ai-coding-agents | company | 200 |
| https://cognition.ai/blog/how-devin-is-modernizing-cobol-at-fortune-500-companies | use-cases-and-proof | 200 |
| https://cognition.ai/blog/how-eight-sleep-uses-devin-as-a-data-analyst | products | 200 |
| https://cognition.ai/blog/infosys-cognition | company | 200 |
| https://cognition.ai/blog/interaction | company | 200 |
| https://cognition.ai/blog/introducing-devin | company | 200 |
| https://cognition.ai/blog/introducing-devin-2-2 | products | 200 |
| https://cognition.ai/blog/introducing-devin-desktop | company, products | 200 |
| https://cognition.ai/blog/introducing-devin-security-swarm | competitive-landscape, products | 200 |
| https://cognition.ai/blog/launching-in-japan | company | 200 |
| https://cognition.ai/blog/local-fusion | products | 200 |
| https://cognition.ai/blog/ltm-cognition-partnership | company, products | 200 |
| https://cognition.ai/blog/mcp-marketplace | products | 200 |
| https://cognition.ai/blog/mercedes-benz-cognition | products, use-cases-and-proof | 200 |
| https://cognition.ai/blog/new-self-serve-plans-for-devin | products | 200 |
| https://cognition.ai/blog/one-year-of-building-together | company | 200 |
| https://cognition.ai/blog/series-d | company | 200 |
| https://cognition.ai/blog/series-e | company | 200 |
| https://cognition.ai/blog/singapore | company | 200 |
| https://cognition.ai/blog/swe-1-5 | products | 200 |
| https://cognition.ai/blog/swe-1-6 | products | 200 |
| https://cognition.ai/blog/swe-1-7 | products | 200 |
| https://cognition.ai/blog/swe-2 | products | 200 |
| https://cognition.ai/blog/swe-2-1 | products | 200 |
| https://cognition.ai/blog/swe-2-flash | products | 200 |
| https://cognition.ai/blog/swe-check-10x-faster | products | 200 |
| https://cognition.ai/blog/swe-grep | products | 200 |
| https://cognition.ai/blog/welcoming-dioxus | company | 200 |
| https://cognition.ai/blog/welcoming-tierzero | company, products | 200 |
| https://cognition.ai/blog/windsurf | company | 200 |
| https://cognition.com/blog/cognition-london | use-cases-and-proof | 200 |
| https://cognition.com/blog/singapore | use-cases-and-proof | 200 |

## 2. devin.ai blog
| URL | Used in | HTTP |
|---|---|---|
| https://devin.ai/blog | system-prompt-cognition | 200 |
| https://devin.ai/blog/ahead-partnership | company | 200 |
| https://devin.ai/blog/cognition-mckinsey-alliance | company, icp-and-personas | 200 |
| https://devin.ai/blog/devin-apps | products | 200 |
| https://devin.ai/blog/devin-cloud-in-your-terminal | products | 200 |
| https://devin.ai/blog/devin-for-databricks-migrations | company | 200 |
| https://devin.ai/blog/devin-for-mongodb-modernizations | company | 200 |
| https://devin.ai/blog/devin-gets-a-gpu | products | 200 |
| https://devin.ai/blog/devin-gets-a-mac | products | 200 |
| https://devin.ai/blog/devin-in-aws-transform | company, products | 200 |
| https://devin.ai/blog/devin-in-pylon | products | 200 |
| https://devin.ai/blog/devin-review-2 | products | 200 |
| https://devin.ai/blog/devin-security-2 | products | 200 |
| https://devin.ai/blog/devin-teams-plan | products | 200 |
| https://devin.ai/blog/efficiency-based-cost-controls | products | 200 |
| https://devin.ai/blog/gartner-windsurf-cognition-magic-quadrant-ai-coding-assistants | competitive-landscape | 200 |
| https://devin.ai/blog/governing-ai-agents-at-scale-with-blackrock | products | 200 |
| https://devin.ai/blog/hierarchical-budgets | products | 200 |
| https://devin.ai/blog/introducing-code-scans | products, use-cases-and-proof | 200 |
| https://devin.ai/blog/introducing-devin-bots | messaging, products | 200 |
| https://devin.ai/blog/introducing-devin-oncall | products | 200 |
| https://devin.ai/blog/introducing-devin-outposts | products | 200 |
| https://devin.ai/blog/introducing-pr-stacks | products | 200 |
| https://devin.ai/blog/memory-and-dreaming | products | 200 |
| https://devin.ai/blog/microsoft-teams-and-microsoft-365 | products | 200 |
| https://devin.ai/blog/more-efficient-devin | products | 200 |
| https://devin.ai/blog/nginx2root-java4shell-threats | products | 200 |
| https://devin.ai/blog/preparing-for-the-cryptographic-future | products | 200 |
| https://devin.ai/blog/red-teaming | company, messaging, products | 200 |
| https://devin.ai/blog/security-in-devin-review | products | 200 |
| https://devin.ai/blog/windsurf-2-0 | products | 200 |
| https://devin.ai/blog/windsurf-is-now-devin-desktop | company, competitive-landscape, products | 200 |
| https://devin.ai/blog/windsurfs-next-stage | company | 200 |
| https://devin.ai/ja/blog/devincon-2026-insourcing-panel | use-cases-and-proof | 200 |

## 3. devin.ai customer stories
| URL | Used in | HTTP |
|---|---|---|
| https://devin.ai/customers/ | use-cases-and-proof | 200 |
| https://devin.ai/customers/latent | competitive-landscape | 200 |

## 4. Cognition product pages, docs, pricing, careers, jobs
| URL | Used in | HTTP |
|---|---|---|
| https://cognition.ai | company | 200 |
| https://cognition.ai/careers | company | 200 |
| https://devin.ai | products | 200 |
| https://devin.ai/bots | messaging, products | 200 |
| https://devin.ai/bots/templates | products | 200 |
| https://devin.ai/gaming-credits | products | 200 |
| https://devin.ai/guarantee | products | 200 |
| https://devin.ai/oncall | products | 200 |
| https://devin.ai/outposts | products | 200 |
| https://devin.ai/paid/cloud-agent-benchmark | use-cases-and-proof | 200 |
| https://devin.ai/partners | company | 200 |
| https://devin.ai/pricing | products | 200 |
| https://docs.devin.ai/admin/security | products | 200 |
| https://docs.devin.ai/release-notes/overview | products, system-prompt-cognition | 200 |
| https://jobs.ashbyhq.com/cognition | company, icp-and-personas | 200 |
| https://jobs.ashbyhq.com/cognition/001a11ed-d7bb-4c78-a260-1d28c12bf61a | company | 200 |
| https://jobs.ashbyhq.com/cognition/5081e3b3-e606-4299-bd26-34ac6cdc5f0a | company | 200 |
| https://jobs.ashbyhq.com/cognition/a3f31e70-e948-44d0-8ce3-f16b2979ff52 | icp-and-personas | 200 |
| https://jobs.ashbyhq.com/cognition/b8f45f85-9b82-48bf-ba1b-cd5b291add69 | icp-and-personas | 200 |
| https://trust.cognition.ai/ | products | 200 |

## 5. X posts (official/exec accounts)
| URL | Used in | HTTP |
|---|---|---|
| https://x.com/cognition/status/2125659035231780966 | company | 200 |
| https://x.com/cognition/status/2128964649962156146 | company, products | 200 |
| https://x.com/walden_yan/status/2128174857904914649 | company | 200 |
| https://x.com/walden_yan/status/2129714118034903410 | company, use-cases-and-proof | 200 |
| https://x.com/walden_yan/status/2130000139398091188 | company, competitive-landscape | 200 |

## 6. Third-party / customer / partner / press
| URL | Used in | HTTP |
|---|---|---|
| https://gamesbeat.com/how-jenny-xu-became-an-ai-believer-sold-talofa-games-and-now-runs-devin-for-gaming-exclusive/ | company, products | 200 |
| https://keeno.dev/blog/devin-for-gaming/ | products | 200 |
| https://news.cognizant.com/2026-09-23-Cognizant-and-Cognition-put-autonomous-AI-engineering-into-production-at-Odyssey-Logistics,-with-a-37-percent-net-cost-saving | use-cases-and-proof | 200 |
| https://thenewstack.io/servicenow-says-windsurf-gave-its-engineers-a-10-productivity-boost/ | use-cases-and-proof | 200 |
| https://www.axios.com/2026/09/29/alex-stamos-cognition-cybersecurity | company | 403 |
| https://www.bloomberg.com/news/articles/2024-03-12/cognition-ai-is-a-peter-thiel-backed-coding-assistant | company | 403 |
| https://www.dell.com/en-us/infohub/articles/making-the-case-for-software-development-with-ai | use-cases-and-proof | 403 |
| https://www.linkedin.com/feed/update/urn:li:activity:7453379823508402176 | use-cases-and-proof | 200 |
| https://www.linkedin.com/posts/michael-hl-chung_ocbc-devin-cognition-activity-7484199082216030208-VWsN | use-cases-and-proof | 200 |
| https://www.martech360.com/news/cxo-moves/cognition-names-brandon-camhi-as-svp-marketing | company | 200 |
| https://www.microsoft.com/en/customers/story/24262-cognition-ai-azure | use-cases-and-proof | 000 |
| https://www.talofagames.com/blog/devin-for-gaming-cohort-1/ | products | 200 |
| https://zero-shot-learning.simplecast.com/episodes/the-work-runs-itself-with-jeff-wang-from-cognition-zero-shot-learning-qZbD_3Jd | company | 200 |

## 7. Competitor & analyst sources
| URL | Used in | HTTP |
|---|---|---|
| https://arxiv.org/html/2602.08915v2 | competitive-landscape | 200 |
| https://blog.github.com/ai-and-ml/copilot-fusion-1-among-coding-agents-at-one-third-the-cost/ | competitive-landscape | 200 |
| https://blog.github.com/news-insights/company-news/pick-your-agent-use-claude-and-codex-on-agent-hq/ | competitive-landscape | 200 |
| https://claude.com/customers/stripe | competitive-landscape | 200 |
| https://cursor.com/blog/self-hosted-machines | competitive-landscape | 200 |
| https://docs.github.com/en/copilot/get-started/plans | competitive-landscape | 200 |
| https://factory.com/news/droid-computers | competitive-landscape | 200 |
| https://factory.com/news/frontier-harness | competitive-landscape | 200 |
| https://grok.com/news/cursor-is-now-grok-build | competitive-landscape | 200 |
| https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/ | competitive-landscape | 200 |
| https://openbench.run/openbench/ | competitive-landscape | 403 |
| https://virtualizationreview.com/articles/2026/06/05/ai-firms-push-cloud-giants-from-leaders-quadrant-in-gartner-ai-coding-report.aspx | competitive-landscape | 200 |
| https://www.answer.ai/posts/2025-01-08-devin.html | competitive-landscape | 200 |

## Unverified / estimate sources (do not quote as fact)
- Tracxn headcount estimate (~640, 2026-12-04), via Exa run (a).
- TechCrunch's sourced ~$250M Windsurf price (2025-07-14). Reported, not confirmed.
- Sacra/third-party ARR estimates. Not used.
- LinkedIn profile snapshots for some leadership titles (David Morse, Emily Cohen, Andrew Karpos), via Exa run (a). Profile evidence only.
