# Design & documentation · Change log

**Covers:** TDD, prototype, README, CLAUDE.md, the change logs and other project documents.

Newest log entry first. Rule and entry format: [`../CLAUDE.md`](../CLAUDE.md).

## Design baseline

> **Superseded (28 Dec 2026).** The baseline below is TDD v0.5 (.NET, React, IIS) and is kept for history. The current design is `Doc/STI_KPI_App_TDD.html` v0.36, on the STI-C stack.

### Documents
| Document | Version | Status |
|---|---|---|
| `Doc/STI_KPI_App_TDD.html`: technical design (EN + TH headings) | **0.5**, 12 Nov 2026 | For IT review. Governed by STI-STD-2026-001 |
| `Doc/STI_KPI_App_Prototype.html`: clickable mock-up of the nine screens | — | Design reference for screens and wording (vanilla JS, not migrated as code) |
| `changes/*.md`: per-area design baseline and change log | — | Kept current with every change |

### What the TDD covers
| TDD section | Area file |
|---|---|
| 1. Overview: scope, Tier 1, standalone app at `/kpi` | [deployment-ops.md](deployment-ops.md) |
| 2. Architecture: stack, solution layout, deployment | [backend.md](backend.md), [frontend.md](frontend.md), [deployment-ops.md](deployment-ops.md) |
| 3. Data model: tables, Base and Goal KPIs, scoring, ERP feed | [database.md](database.md), [backend.md](backend.md), [erp-integration.md](erp-integration.md) |
| 4. Modules, flows and API | [backend.md](backend.md), [frontend.md](frontend.md) |
| 5. UI, branding and language | [frontend.md](frontend.md) |
| 6. Security, access and NFRs | [auth-security.md](auth-security.md), [deployment-ops.md](deployment-ops.md) |
| 7. Roadmap, risks and open items | Open items are split across the area files |

### Scope
- **In scope:** KPI register, target approval, monthly actuals with RAG and evidence, scoring, quarterly and year-end reviews, dashboards, and the ERP feed for production KPIs (2027). Individual KPIs, self and manager assessment, HR calibration and privacy controls (2028).
- **Out of scope:** payroll and bonus calculation, a full HR system, replacing the ERP.
- The two-layer framework: **Base KPI + Goal KPI = Total KPI**, tracked monthly and reviewed quarterly and at year end.

### Sources the TDD is built from
- `STI_KPI_App_Design.md` (draft v0.1, 30 Oct 2026) and `STI_KPI_WebApp_Plan.md` (draft v0.1, 27 Oct 2026). The TDD replaces the plan's technology section.
- `STI_KPI_Framework_Summary_EN-TH.md` (two-layer KPI framework, Oct 2026)
- STI-STD-2026-001 STI Application Development Standard (27 Aug 2026), including `docs/03-auth.md`
- STI Main: `STI-TH-Group/Mainpage`, `SSO-Handshake.md` and `Backend/sso/`

## Open items
- [ ] TDD v0.6: fold in the eight STI Main differences recorded in [auth-security.md](auth-security.md)
- [ ] Business: scoring scale, RAG thresholds and the range rule
- [ ] Business: fiscal year, number of teams and owners, who builds it, process owner
- [ ] Sign-off on the six decisions requested in TDD section 7 (listed in the area files)

## Log

### 2026-12-28: TDD v0.30, weights total 100
- **What:** Weights of a month total 100, and an approved month stays as it is once it has started.
- **Why:** Decision of 28 December.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** Replaces relative weights.

### 2026-12-28: TDD v0.29, monthly lists as built
- **What:** Sections 4, 8, 9 and 10 follow what is built.
- **Why:** Step 0.3 of the design.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** None

### 2026-12-28: TDD v0.28, who keeps and who approves
- **What:** Sections 4, 6, 9 to 12 follow the rule: the management of a team keeps JD and Base KPIs, Management approves each version.
- **Why:** Decision of 28 December: teams' management keeps them, Management approves before a revision is live.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** The monthly list of a team is still approved by the group in its profile.

### 2026-12-28: TDD v0.27, first import figures
- **What:** 171 library entries, 28 Goal KPIs, 193 work points.
- **Why:** The Sales KPI plan replaced the earlier Sales KPIs and work points.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** Figures only.

### 2026-12-28: TDD v0.26, four strategies
- **What:** Goal, strategy, KPI, and nothing in between.
- **Why:** STI has four strategies; key actions are not strategies.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** Text only.

### 2026-12-28: TDD v0.25, Team JD moves to Phase 0
- **What:** The app is the master of every team's JD, and its work points are the reason for the Base KPIs, so the JD comes with the library in step 0.2.
- **Why:** The KPI app is the master of the team JDs from now on.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** Step 1.3 is dropped. JDs of positions stay in Phase 2.

### 2026-12-28: TDD v0.24, vision, mission and core values
- **What:** Where they are kept and shown.
- **Why:** The user asked to capture them as the approved document has them.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** Text only.

### 2026-12-28: TDD v0.23, approved wording
- **What:** The Goal and the four strategies use the exact wording of the approved vision and strategy document.
- **Why:** Management approved that wording; it isn't to be rewritten.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** Text only.

### 2026-12-28: TDD v0.22, library drafts and import result
- **What:** Everyone who signs in can read library drafts, marked as drafts, so nobody registers a KPI twice. A Goal or strategy needs only its name. The result of the import is listed.
- **Why:** Step 0.2 of the design.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`
- **Impact:** Drafts of team lists stay limited as before.

### 2026-12-28: TDD v0.21, primary approver, delegates and org chart page
- **What:** Each approver group has one primary and at least one delegate. The Org chart page of step 0.1 is described.
- **Why:** Requested by the business: each management group has a primary and a delegate.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`, `changes/*.md`
- **Impact:** Both may approve; an incomplete group is flagged, not blocked. Sending lists to the primary first comes with approvals in step 0.2.

### 2026-12-28: Next Process stays under Production
- **What:** Confirmed by the business. Chart S-HR-04 Rev.1 draws it under the General Manager; the app keeps it as a section of Production.
- **Why:** The KPI structure follows the department, not the reporting line on the chart.
- **Files:** none
- **Impact:** No change to the tree or the approver groups. Next Process lists go to Production management.

### 2026-12-28: TDD v0.20, KPIs set by month
- **What:** Start date, end date and the standing / ad hoc choice are removed. A KPI on a month's list is used for that month. `kpi_list_item` holds one row per version, month and KPI.
- **Why:** Requested by the business: KPIs are set and evaluated by month anyway.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`, `changes/*.md`
- **Impact:** To build in step 0.3 with the team lists. No code yet.
- **Ref:** TDD sections 4, 7 and 8

### 2026-12-28: TDD v0.19, Goal as the top level
- **What:** Three levels in the library: Goal, Strategy (with key actions), KPI. Types are GOAL, STRATEGY, GOAL_KPI and BASE_KPI. Every strategy belongs to one Goal. Goals and strategies are not picked or scored.
- **Why:** Requested by the business: Goal > Strategy > KPI.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`, `changes/*.md`
- **Impact:** To build in step 0.2 with the library. No code yet.
- **Ref:** TDD sections 4 and 8

### 2026-12-28: TDD v0.18, copy from the previous month
- **What:** A team can fill one or more months of its KPI plan from the month before: same KPIs, targets and weights, into the draft. A revised KPI comes in its newest approved version; earlier months keep the old one.
- **Why:** Requested by the business, so teams only enter what changes.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `CLAUDE.md`, `changes/*.md`
- **Impact:** To build in step 0.3 with the team lists. No code yet.
- **Ref:** TDD section 4

### 2026-12-28: TDD v0.17 on the STI-C stack
- **What:** Technical design rewritten in English and Thai: same stack as STI-C, KPI library and team lists with versions, approver groups, planning by month for the year, four scoring levels, phases 0 to 2. README and CLAUDE.md follow it.
- **Why:** The KPI app is built the way the sales CRM was. Teams need to finish their 2027 KPIs first.
- **Files:** `Doc/STI_KPI_App_TDD.html`, `README.md`, `CLAUDE.md`, `changes/*.md`
- **Impact:** STI-STD-2026-001 needs an exception, together with STI-C. Thai text still needs proofreading by a person.
- **Ref:** TDD sections 1 to 11

### 2026-11-12: Area files filled from TDD v0.5 and checked against STI Main
- **What:** Added a design baseline and an open-items checklist to every area file, from TDD v0.5. Checked the SSO design against the STI Main code and recorded the differences.
- **Why:** Each area file should show the agreed design as well as its changes, and KPI must work with STI Main as it is built.
- **Files:** `changes/*.md`, `CLAUDE.md`
- **Impact:** The TDD needs a v0.6 for the STI Main differences (see [auth-security.md](auth-security.md)).
- **Ref:** [backend.md](backend.md), [frontend.md](frontend.md), [database.md](database.md), [auth-security.md](auth-security.md), [erp-integration.md](erp-integration.md), [deployment-ops.md](deployment-ops.md)

### 2026-11-12: Change-log rule and per-area change logs
- **What:** Added `CLAUDE.md` with the standing rule to record every change in `changes/<area>.md`, and created one log per area of work.
- **Why:** To keep one traceable record of changes per area from the start of the project.
- **Files:** `CLAUDE.md`, `changes/*.md`
- **Impact:** Every later commit or PR must add an entry to the matching area file.
- **Ref:** Branch `docs/design-and-prototype`

### 2026-11-12: Technical design v0.5 and prototype added
- **What:** Added the technical design document (version 0.5, for IT review) and the interactive HTML prototype.
- **Why:** Baseline design for IT review before Phase 1 (MVP, Jan–Mar 2027).
- **Files:** `Doc/STI_KPI_App_TDD.html`, `Doc/STI_KPI_App_Prototype.html`, `README.md`
- **Impact:** The decisions requested in TDD section 7 need sign-off before build starts.
- **Ref:** Branch `docs/design-and-prototype`; TDD sections 1–7
