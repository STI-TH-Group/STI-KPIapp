# Frontend (STI.Kpi.Web) · Change log

**Covers:** React SPA: screens, navigation, TH/EN text, STI branding, accessibility.
**TDD reference:** section 2 (Solution layout), section 4 (Modules) and section 5 (UI, branding and language).

Newest log entry first. Rule and entry format: [`../CLAUDE.md`](../CLAUDE.md). The baseline below is TDD v0.5 (`Doc/STI_KPI_App_TDD.html`); keep it current as changes land.

## Design baseline (TDD v0.5)

> **Superseded (28 Dec 2026).** The baseline below is TDD v0.5 (.NET, React, IIS) and is kept for history. The current design is `Doc/STI_KPI_App_TDD.html` v0.36, on the STI-C stack.

### Stack and role
- **React 19 + Vite + TypeScript + Tailwind 4**. `npm run dev` on port **5330**, proxying `/api` to 5230.
- Owns screens, navigation, TH/EN text and instant feedback while typing. It **never** touches the database or decides permissions; route guards and hidden buttons are UX only.
- `npm run build` output goes into the backend's `wwwroot`. Set `base: '/kpi/'` in `vite.config.ts` and `basename="/kpi"` on the router.
- `src/` holds `lib/api.ts`, `stores/auth.tsx`, `i18n/index.ts`, `components/`, `pages/` and `features/scoring.ts`.

### Pages (one per prototype screen)
| Module | Page | Phase |
|---|---|---|
| M7 Company board | `BoardPage` | 1 |
| M1 KPI register | `RegisterPage`, `KpiDrawer` | 1 |
| M2 Targets and approval | `KpiDrawer` → approval tab | 1 |
| M3 Monthly results | `EntryPage` | 1 |
| Goal + Base layers | `BaseKpiPage`, layer view | 1 |
| M4/M5 Quarterly review | `ReviewPage` | 2 |
| M6 Year-end review | `YearEndPage` | 3 |
| M8 Admin | `Admin*Pages` | 1–3 |
| M9 My KPIs | `MyKpiPage` | 4 (2028) |

- Every list screen has the standard's four states: loading, error with retry, empty, data. A new search resets to page 1.
- The register, entry grid and boards show a **Base / Goal badge** and a layer filter. The KPI tree shows Goal KPIs under their strategy, and goal-linked Base KPIs with a link marker.
- The draft and approval views show the Base/Goal weight split, with an **amber notice** when it is outside range. Submit and approve still work.
- The entry grid shows target, last value and RAG. A comment is required for amber and red. ERP KPIs are read-only, but owners can comment on them.

### Sign-in behaviour (see [auth-security.md](auth-security.md))
- With no token, or on a 401, send the browser to `/kpi/sso/start?returnUrl=…`. This is silent while the STI Main session is alive.
- After the callback, call `POST /api/auth/session` and send the app token as `Authorization: Bearer`, as the standard's `lib/api.ts` does. No token ever appears in a URL.
- On a 403, show the bilingual message from the API.
- Sign-out sends the user on to STI Main to end that session too.
- The local admin login page `/kpi/admin/login` is not linked from the staff navigation.

### Branding and language
- Brand tokens only, in Tailwind `@theme` (`index.css`): Navy `#1B2D5B`, Tech Cyan `#00A3E0`, Precision Green `#00A878`, Precision Silver `#8C8C8C`.
- Fonts: Rajdhani (headings), Open Sans (EN body), Sarabun (Thai), bundled with `@fontsource`. Bootstrap Icons bundled. **No CDN at runtime.**
- Logo: STI v2 plus the app's own **STI K** mark (`Template/Branding/k/`). No STI-X or Resin marks inside the app.
- **Thai is the default.** Every string is a TH/EN pair in `i18n/index.ts`.
- Every value column uses the `.num` class (tabular figures).
- Charts are small in-house SVG components (the prototype's `chart()`, ported). No charting library unless a screen needs one.
- Shared components come from the template: `KpiCard`, `StatusBadge`, `PaginationBar`. Promote the RAG dot, team score card and entry grid to `Standard/packages/sti-ui/` once a second app needs them.

### Devices and accessibility
- Office PCs and supervisor phones or tablets: layouts work at 768 px, with touch targets ≥ 44 px.
- Visible focus, `aria-label` on icon buttons, `role="alert"` on errors (standard section 05).
- Board and entry grid respond in under 1 s on the intranet.

### Porting from the prototype (`Doc/STI_KPI_App_Prototype.html`)
1. Port the prototype's strings into `i18n/index.ts`. They are already TH/EN pairs.
2. Port its CSS tokens into Tailwind `@theme`, and build pages from the template's shared components.
3. Port `ach`, `scoreOf`, `periodVal` and `teamScore` to `features/scoring.ts`, using the prototype's sample data as the first test cases.
4. Replace the sample `KPIS`, `UNITS` and `STRATS` with API calls.

The prototype is vanilla JS in one file. It is the reference for screens and wording, not code to migrate.

## Open items
- [ ] Assignment picker: no staff search is available to KPI yet, so admins may have to type usernames (see [auth-security.md](auth-security.md))

## Log

### 2026-12-29: Strategy map from any page
- **What:** A button in the top bar, and the menu entry, open the strategy map as a popup over the current page. `#strategy` still opens it as a page. Version 0.7.1.
- **Why:** People need the map while they plan or register KPIs, without losing their place.
- **Files:** `public/js/{main,strategy}.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** On a phone the top bar no longer repeats the page name.

### 2026-12-29: Easier to use
- **What:** One language at a time with a TH | EN switch, also on the sign-in page. "What to do now" on the first page. People with one team go straight to it in KPI plan and Results. "Save and next" while entering results. The code of a KPI is a small label; the system gives it. KPI library in three tabs: Goals and strategies, Goal KPI by strategy, Base KPI by team (own team first), without pages. The strategy map is drawn as a house. KPI plan names the months that are approved or planned instead of twelve letters.
- **Why:** Every text was shown twice, nothing said what to do next, and codes were mixed with names.
- **Files:** `public/js/*.js` (new `lang.js`), `public/css/app.css`, `src/routes/{todo,library,results}.js`
- **Impact:** New texts go through `say(en, th)`. `/api/todo` is new; a code is optional when an entry is registered.

### 2026-12-28: Menu by function
- **What:** Overview (My team, Company board), Monthly work (KPI plan, Results, Approvals), KPI library (Strategy map, KPI library), Organisation, System. Monthly KPIs is now called KPI plan. Results to confirm are also on the Approvals page.
- **Why:** The KPI group mixed pages for looking with pages for working.
- **Files:** `public/js/{main,home,lists,results,approvals}.js`, `src/routes/revisions.js`
- **Impact:** Addresses of the pages stay the same.

### 2026-12-28: My team is the board of the own team
- **What:** Laid out like the Company board: score, results entered, failed KPIs, the month before, KPIs at each level, score by month, failed KPIs and every KPI with its result. A KPI without a result shows the month before, named. People in several teams choose one from a list. What a person may do is folded below.
- **Why:** Members should see where their team stands; people are usually in one team.
- **Files:** `public/js/{home,board}.js`, `public/css/app.css`, `src/routes/lists.js`
- **Impact:** None.

### 2026-12-28: Company board and clearer level colours
- **What:** New page: four key figures, average score by month, failed KPIs (repeated ones first) and every team by department with its KPIs at each level. The four level colours are the same everywhere and easier to tell apart.
- **Why:** Step 1.1.
- **Files:** `public/js/{board,main}.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** None.

### 2026-12-28: Results, the month on the first page, and a regrouped menu
- **What:** New page Results. The first page is now My team KPIs: the month's KPIs with target, result, level and score. The menu is grouped into KPI, KPI library, Organisation and System.
- **Why:** Members could only see the plan, and the menu mixed KPI pages with organisation pages.
- **Files:** `public/js/{results,home,main,lists}.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** Team JD is no longer in the bottom bar on a phone; Results is.

### 2026-12-28: Weights with sliders
- **What:** Weights: a slider and a number per KPI, all KPIs of a month in one dialog, Share equally, and a running total of 100: amber below, red above. Submit is off until every planned month totals 100.
- **Why:** Decision of 28 December.
- **Files:** `public/js/lists.js`, `public/js/approvals.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** Submit is now shown but off while something is missing, also for KPIs and JDs.

### 2026-12-28: Monthly KPIs
- **What:** Monthly KPIs: the plan of every team, and per team the months, targets, weights, the year at a glance, what changes, add from the library and copy from the month before. Submit and approve on the same page or in Approvals. The screen check now also measures dialogs.
- **Why:** Step 0.3 of the design.
- **Files:** `public/js/lists.js`, `public/js/approvals.js`, `public/js/main.js`, `public/js/home.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** Strategy map left the phone's bottom bar; it is in the menu.

### 2026-12-28: Approvals page and versions
- **What:** Approvals: waiting, submitted and drafts, by team, several at once. KPI and JD pages: Revise, Submit, Take back, Return, Approve, Discard, what changes, and approved versions. Approvals takes the place of Teams in the phone's bottom bar.
- **Why:** Decision of 28 December: teams' management keeps them, Management approves before a revision is live.
- **Files:** `public/js/approvals.js`, `public/js/library.js`, `public/js/jd.js`, `public/js/home.js`, `public/js/main.js`, `scripts/ui-check.js`
- **Impact:** None

### 2026-12-28: Team JD in Thai and English
- **What:** Team cards, KPI tags, related work and the edit lists show both languages.
- **Why:** The page showed some parts in one language only.
- **Files:** `public/js/jd.js`, `public/css/app.css`
- **Impact:** Display only.

### 2026-12-28: Four strategies, key actions as text
- **What:** The map shows each strategy with its KPIs, then its key actions as plain text.
- **Why:** STI has four strategies; key actions are not strategies.
- **Files:** `public/js/strategy.js`, `public/js/library.js`
- **Impact:** A strategy without a KPI is marked; a key action no longer is.

### 2026-12-28: Team JD
- **What:** `#jd`: every team with its role and progress; a team page with role, customers, not our job, R1–R4, work points and their KPIs, gaps marked; editing for members who may edit Base KPIs. A KPI page shows the work it measures.
- **Why:** The KPI app is the master of the team JDs from now on.
- **Files:** `public/js/jd.js`, `public/js/library.js`, `public/js/main.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** The org chart moved from the phone's bottom bar to the menu.

### 2026-12-28: Vision, mission and core values
- **What:** Shown above the Goal on the Strategy map, read only.
- **Why:** The user asked to capture them as the approved document has them.
- **Files:** `public/js/strategy.js`, `public/css/app.css`
- **Impact:** Thai from the Thai edition, English from the English edition.

### 2026-12-28: KPI library and strategy map
- **What:** `#library`: search and filter, an entry page, register, edit a draft; entries that look alike are shown while a name is typed. `#strategy`: Goal, strategies, key actions and their KPIs, with gaps marked. The phone's bottom bar keeps five pages; the others are in the menu.
- **Why:** Step 0.2 of the design.
- **Files:** `public/js/library.js`, `public/js/strategy.js`, `public/js/main.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** Submitting and approving come next in step 0.2.

### 2026-12-28: Org chart drawn as a tree
- **What:** Boxes with connecting lines from the company down. A box shows the head; choosing it shows everyone named there. Narrow screens get one indented tree.
- **Why:** The first version was hard to read as a chart.
- **Files:** `public/js/org.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** Display only. Names give no rights.

### 2026-12-28: Primary approver and delegates
- **What:** The members dialog of an approver group chooses the primary approver. The page flags a group without a primary or without a delegate.
- **Why:** Requested by the business: each management group has a primary and a delegate.
- **Files:** `public/js/approvers.js`, `public/js/members.js`, `scripts/ui-check.js`
- **Impact:** Both may approve; an incomplete group is flagged, not blocked. Sending lists to the primary first comes with approvals in step 0.2.

### 2026-12-28: Org chart page
- **What:** New page **Org chart** (`#org`): every unit with the people who head or supervise it. Administrators also see what is still to confirm.
- **Why:** Requested by the business: check the org chart built from existing data.
- **Files:** `public/js/org.js`, `public/js/main.js`, `public/css/app.css`, `scripts/ui-check.js`
- **Impact:** Brought forward from step 1.2, read-only. Not in the TDD yet.

### 2026-12-28: Screens for step 0.1
- **What:** My teams, Teams (tree and team profile), Approver groups, Users, Feedback, sign-in; light and dark, desktop and phone, installable. Shell as STI-C with the STI K mark.
- **Why:** Step 0.1 of the plan.
- **Files:** `public/`, `scripts/ui-check.js`
- **Impact:** None
- **Ref:** [backend.md](backend.md), TDD section 9

### 2026-11-12: Design baseline recorded from TDD v0.5
- **What:** Recorded the frontend design: stack, pages, sign-in behaviour, branding, accessibility, porting steps.
- **Why:** Starting point for change tracking before Phase 1.
- **Files:** `changes/frontend.md`
- **Impact:** None; no code yet.
- **Ref:** TDD v0.5 sections 4–5; [design-docs.md](design-docs.md)
