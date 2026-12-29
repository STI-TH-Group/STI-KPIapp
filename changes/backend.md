# Backend (STI.Kpi.Api) · Change log

**Covers:** ASP.NET Core API: controllers, repositories, scoring rules, background jobs, logging, Excel.
**TDD reference:** section 2 (Architecture), section 3 (Scoring rules) and section 4 (Modules, flows and API).

Newest log entry first. Rule and entry format: [`../CLAUDE.md`](../CLAUDE.md). The baseline below is TDD v0.5 (`Doc/STI_KPI_App_TDD.html`); keep it current as changes land.

## Design baseline (TDD v0.5)

> **Superseded (28 Dec 2026).** The baseline below is TDD v0.5 (.NET, React, IIS) and is kept for history. The current design is `Doc/STI_KPI_App_TDD.html` v0.35, on the STI-C stack.

### Stack and role
- ASP.NET Core on **.NET 10**, built from `templates/tier1-core-dotnet`. Hosted on IIS (App Pool `STI.Kpi`, port **5230**, `PathBase = /kpi`).
- The **only writer** to `sti_kpi`. It owns business rules, scoring, permissions, sign-in, jobs, and all database and ERP access. It never renders pages.
- Data access with **Dapper + MySqlConnector**. Logging with **Serilog** (30-day files). Excel with **ClosedXML** (template import, board and review export).
- Serves the React build from `wwwroot`: one IIS site, one address, no CORS.
- `Auth:Mode`: `sso` in production, `local` for development before the STI Main registration exists.

### Solution layout
```
src/STI.Kpi.Api/
├─ Common/      ApiResponse, PageQuery, ExceptionMiddleware, ErpDate, PasswordHasher
├─ Auth/        SsoController, StiMainClient (exchange, JWKS cache, userinfo), LocalLoginController,
│               JwtService, AuthSessionRepository, KpiPolicies.cs   (template's LdapService removed)
├─ Features/    Register/ Targets/ Entry/ Scoring/ Reviews/ YearEnd/ Boards/ Admin/ People/
│               (Controller + Repository + Dtos per folder)
├─ Jobs/        ReminderJob, ErpImportJob, PeriodCloseJob  (IHostedService)
├─ Database/Migrations/  001_core.sql · 003_kpi_org.sql · 004_kpi_register.sql …
└─ wwwroot/     build output of STI.Kpi.Web
```

### Modules and API groups
| Module | Main API | Phase |
|---|---|---|
| M7 Company board | `GET /api/boards/company?period=&layer=` (any signed-in user) | 1 |
| M1 KPI register | `/api/kpis` (CRUD), `/api/kpis/tree?cycle=`, `/api/kpis/split?cycle=&unit=` | 1 |
| M2 Targets and approval | `POST /api/kpis/{id}/submit` · `/approve` · `/return`, each with `{ comment }` | 1 |
| M3 Monthly results | `GET/PUT /api/entries?unit=&period=` · `POST /api/attachments` (multipart) | 1 |
| Goal + Base layers | `/api/base-kpis` · `POST /api/base-kpis/seed?cycle=2027` | 1 |
| M4/M5 Quarterly review | `/api/reviews?unit=&quarter=` · `/actions` · `/change-requests` | 2 |
| M6 Year-end review | `/api/year-end?unit=&year=` · `/sign` | 3 |
| M8 Admin | `/api/admin/cycles` · `/periods` · `/org-units` · `/rules` · `/assignments` · `/audit` | 1–3 |
| M9 My KPIs | `/api/people/me/kpis` | 4 (2028) |
| Auth | `/sso/start`, `/sso/callback`, `/api/auth/session`, `/me`, `/signed-out`, `/local-login`, `/logout` (see [auth-security.md](auth-security.md)) | 1 |

Example calls:
```
GET  /api/kpis?cycle=2027&unit=INJ&layer=goal&strategy=S2&status=approved&page=1&pageSize=50
GET  /api/kpis/tree?cycle=2027            → goal → strategy → company KPI → team KPI
GET  /api/entries?unit=INJ&period=2027-05 → grid rows with target, last value, RAG
PUT  /api/entries                         → [{ kpiId, periodId, value, comment }]
GET  /api/kpis/split?cycle=2027&unit=INJ  → { baseWeight, goalWeight, count, range, warning }
```

### API contract (`Standard/docs/02-api-contract.md`)
- Envelope `{ success, message, data, pagination? }`. `message` is shown to staff verbatim, in the user's language (`Accept-Language: th|en`).
- Paths are lower-kebab plural; query and JSON are camelCase.
- Lists take `page`, `pageSize` (cap 200), `search` and `sort` (whitelist per endpoint).
- `GET /api/health` is anonymous and reports `database`, `dw` and `sso` (STI Main JWKS reachable).
- Status codes: 400 (field errors in `data`), 401, 403, 404, and **409** for "period is locked" or "KPI changed since you opened it" (optimistic check on `updated_at`).

### Business rules
- **Goal KPI:** approval rejects an orphan (no parent KPI and no strategy). **Base KPI:** needs no parent; an optional `strategy_id` marks it goal-linked.
- **Targets are versioned:** each change adds a `kpi_target` row and never overwrites the original. Changes are approved at a quarterly review (`change_request`).
- **Monthly entry:** due by the 5th working day. A comment is required for amber and red. ERP KPIs are read-only. Locked periods reject writes.
- **Soft warnings (never a block):** Base/Goal weight split outside the range for the level, and more than 8 KPIs in a set.
- **Reviews:** open actions carry forward to the next quarter. At year end, Base KPIs default to `keep`.

### Scoring (`Features/Scoring/ScoringService.cs`)
This class holds the rules. `scoring.ts` mirrors them only for instant feedback while typing, and both are tested against the same table of cases. The server value is the one stored.

| Direction | Achievement |
|---|---|
| up | actual ÷ target; if target = 0, any positive actual = cap |
| down | target ÷ actual; if actual ≤ 0, cap |
| range | 1.0 inside [target_low, target_high]; outside, distance-based (rule still to agree with HR) |
| pass | pass = 1.0, fail = 0 |

- Defaults: green ≥ 100%, amber ≥ 90%, cap 120%, bands 110/100/90/80 → score 5/4/3/2/1 (`scoring_rule`, per cycle).
- The period value uses the KPI's aggregation: `avg` of months with data, or `last` for cumulative KPIs.
- Team score = Σ(weight × score) ÷ Σ(weight), over approved KPIs with a result, across both layers.
- The final assessment score is the reviewer's, else the self-assessment, else the system score.
- RAG and achievement are **stored at save time**, so a later rule change cannot rewrite history.
- First test cases come from the prototype's `ach`, `scoreOf`, `periodVal` and `teamScore` with its sample data.

### Background jobs
| Job | When | Does |
|---|---|---|
| `ErpImportJob` | 1st working day, 08:00 | Imports the closed month's ERP KPIs (see [erp-integration.md](erp-integration.md)) |
| `ReminderJob` | Around the entry deadline | Late-entry reminders by email (TH + EN); "not updated" flag on the board |
| `PeriodCloseJob` | After each period | Closes and locks periods |

### Build
`npm run build` (`tsc -b` clean), then `dotnet publish -c Release` with 0 errors and 0 warnings. Never build on the server.

## Open items
- [ ] Range-direction rule outside [target_low, target_high] (agree with HR)
- [ ] Final scoring scale and RAG thresholds (business)
- [ ] Map AD roles by group DN or SID in `KpiPolicies.cs` (see [auth-security.md](auth-security.md))

## Log

### 2026-12-29: What to do now, codes from the system, library without pages
- **What:** `GET /api/todo` lists the results and plans waiting for the person. `POST /api/library` gives the code when none is sent. `GET /api/library` takes `type=DIRECTION` and `all=1`. A month's results say which months come before and after.
- **Why:** The first page, library and results screens were reworked to be easier to use.
- **Files:** `src/routes/{todo,library,results}.js`, `src/http.js`, `src/app.js`, `test/app.test.js`
- **Impact:** No database change.

### 2026-12-28: Company board
- **What:** `GET /api/board`: score, levels and failed KPIs of every team in one month, and the average per month of the year. Opens on the last month that is over.
- **Why:** Management had to read results team by team.
- **Files:** `src/routes/results.js`, `test/app.test.js`
- **Impact:** Figures of a month that isn't closed go only to those who follow the team.

### 2026-12-28: Monthly results
- **What:** `/api/results` (all teams in a month), `/api/results/:unit/:year/:month`, enter a figure, submit, take back, return, confirm, reopen; `/api/months/mine` for the teams someone is in. Levels and score are worked out in `src/scoring.js`. `TRY_DATE` lets a developer's computer pretend it is another day. `TRY_FIRST_YEAR` opens an earlier year there for test data.
- **Why:** Step 1.1 of the design; members asked to follow the running month.
- **Files:** `src/scoring.js`, `src/results.js`, `src/routes/{results,lists}.js`, `src/lists.js`, `src/config.js`, `test/app.test.js`
- **Impact:** A closed month keeps its levels and score, also when the rules change later.

### 2026-12-28: Weights total 100, started months are fixed
- **What:** A list is refused unless each planned month totals exactly 100. `PUT /api/lists/:unit/:year/weights` sets all weights of a month. Once a month has started its approved list can’t change, and a version that would change it can’t be approved any more.
- **Why:** Decision of 28 December.
- **Files:** `src/lists.js`, `src/routes/lists.js`, `src/revisions.js`, `test/app.test.js`
- **Impact:** Before, a KPI could still be added in the running month.

### 2026-12-28: Monthly lists
- **What:** `/api/lists` (all teams), `/api/lists/:unit/:year`, choices, put a KPI on months, take off, copy, restore. Submitting and approving use `/api/revisions` with kind `list`. Import loads starting lists as drafts.
- **Why:** Step 0.3 of the design.
- **Files:** `src/lists.js`, `src/routes/lists.js`, `src/revisions.js`, `src/routes/revisions.js`, `scripts/import-library.js`, `test/app.test.js`
- **Impact:** Limits per KPI, comments on single KPIs, and the All KPIs page are not built yet.

### 2026-12-28: Versions and approval of library entries and JDs
- **What:** `/api/revisions` (what is open), `/api/revisions/:action` with revise, submit, take-back, return, approve, discard, for one or several, all or nothing. Lists, map and JD show the version in force; `?revision=1` gives the one being prepared.
- **Why:** Decision of 28 December: teams' management keeps them, Management approves before a revision is live.
- **Files:** `src/revisions.js`, `src/routes/revisions.js`, `src/library.js`, `src/jd.js`, `test/app.test.js`
- **Impact:** Retiring a KPI is not built yet.

### 2026-12-28: Four strategies, key actions as text
- **What:** A strategy belongs to a Goal and nothing but KPIs hang below it.
- **Why:** STI has four strategies; key actions are not strategies.
- **Files:** `src/library.js`, `src/routes/library.js`, `scripts/import-library.js`, `test/app.test.js`
- **Impact:** KPIs link to a strategy, never to a key action.

### 2026-12-28: Team JD
- **What:** `/api/jds`, `/api/jds/:unitId` (read, save the whole draft); the import loads JDs with the same rule as the library: only drafts nobody changed.
- **Why:** The KPI app is the master of the team JDs from now on.
- **Files:** `src/jd.js`, `src/routes/jd.js`, `src/routes/library.js`, `scripts/import-library.js`, `test/app.test.js`
- **Impact:** Approval follows with that of the library.

### 2026-12-28: Vision, mission and core values
- **What:** The import loads them from the local file and replaces what is there; `/api/strategy-map` returns them.
- **Why:** The user asked to capture them as the approved document has them.
- **Files:** `scripts/import-library.js`, `src/routes/library.js`, `test/app.test.js`
- **Impact:** The approved text stays out of the repository.

### 2026-12-28: KPI library, strategy map and import
- **What:** `/api/library`, `/api/library/lists`, `/api/strategy-map`; rules in `src/library.js`, shared with `npm run import:library`. The import writes drafts only and leaves anything a person changed alone.
- **Why:** Step 0.2 of the design.
- **Files:** `src/library.js`, `src/routes/library.js`, `scripts/import-library.js`, `test/app.test.js`, `test/library-sample.json`
- **Impact:** Real KPIs come from a local file in `.local/`, never from the repository.

### 2026-12-28: Head of a unit in the org chart data
- **What:** `GET /api/org-people` returns `isHead`; `load:people` reads `head`.
- **Why:** The first version was hard to read as a chart.
- **Files:** `src/routes/teams.js`, `scripts/load-people.js`
- **Impact:** Display only. Names give no rights.

### 2026-12-28: Primary approver and delegates
- **What:** `PUT /api/approvers/:id/members` takes `primary` (a member's id, or null). `GET /api/approvers` returns `isPrimary`.
- **Why:** Requested by the business: each management group has a primary and a delegate.
- **Files:** `src/routes/approvers.js`, `test/app.test.js`
- **Impact:** Both may approve; an incomplete group is flagged, not blocked. Sending lists to the primary first comes with approvals in step 0.2.

### 2026-12-28: Names on the org chart
- **What:** `GET /api/org-people` for everyone signed in; the check notes go to administrators only. `npm run load:people -- <file>` replaces the names from a local file.
- **Why:** Requested by the business: check the org chart built from existing data.
- **Files:** `src/routes/teams.js`, `scripts/load-people.js`, `test/app.test.js`
- **Impact:** Brought forward from step 1.2, read-only. Not in the TDD yet.

### 2026-12-28: Server for step 0.1
- **What:** Express app with users, teams (profile, order, close, members), approver groups and feedback. 27 tests.
- **Why:** Step 0.1 of the plan.
- **Files:** `src/`, `scripts/`, `test/app.test.js`, `package.json`
- **Impact:** None
- **Ref:** [frontend.md](frontend.md), TDD section 9

### 2026-11-12: Design baseline recorded from TDD v0.5
- **What:** Recorded the backend design: stack, layout, modules and API, contract, business rules, scoring, jobs.
- **Why:** Starting point for change tracking before Phase 1 (MVP, Jan–Mar 2027).
- **Files:** `changes/backend.md`
- **Impact:** None; no code yet.
- **Ref:** TDD v0.5 sections 2–4; [design-docs.md](design-docs.md)
