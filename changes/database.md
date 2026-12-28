# Database (sti_kpi) · Change log

**Covers:** MySQL 8 schema `sti_kpi`, numbered migrations, seed and reference data, backup.
**TDD reference:** section 3 (Data model).

Newest log entry first. Rule and entry format: [`../CLAUDE.md`](../CLAUDE.md). The baseline below is TDD v0.5 (`Doc/STI_KPI_App_TDD.html`); keep it current as changes land.

## Design baseline (TDD v0.5)

> **Superseded (28 Dec 2026).** The baseline below is TDD v0.5 (.NET, React, IIS) and is kept for history. The current design is `Doc/STI_KPI_App_TDD.html` v0.34, on the STI-C stack.

### Conventions (`Standard/docs/04-mysql.md`)
- MySQL 8, schema **`sti_kpi`**, `utf8mb4_unicode_ci`. KPI owns its database. **ERP schemas are never written to.**
- Tables are `snake_case` and singular, use real `DATETIME`, and have `id BIGINT AUTO_INCREMENT`.
- Every business table has `created_at`, `updated_at`, `created_by`, `updated_by` (AD username) and `is_active` (soft delete).
- User-facing names come in pairs: `name` + `name_th`.
- Migrations are numbered SQL files in `Database/Migrations/00N_*.sql`: `001_core.sql` from the template, then `003_kpi_org.sql`, `004_kpi_register.sql`, and so on.
- Usernames (owners, entry staff, reviewers) are AD logins, **not** foreign keys.

### Tables
| Group | Table | Key columns / notes |
|---|---|---|
| Org, time | `org_unit` | `code` UNIQUE (e.g. INJ), `name`, `name_th`, `parent_id`, `level` (company / division / team) |
| | `org_unit_role` | `org_unit_id`, `username`, `role` (owner / reviewer / member) |
| | `cycle` | `year`, `status` (setting / open / closed / locked); one per year |
| | `period` | `cycle_id`, `kind` (month / quarter / year), `seq`, `starts_on`, `entry_due_on` (5th working day), `status`; locked periods reject writes |
| | `strategy` | `code` (G, S1–S4), `name`, `name_th`, `cycle_id` |
| KPI definition | `kpi` | `cycle_id`, `code` (UNIQUE per cycle), `org_unit_id`, `definition`, `formula`, `unit`, `direction` (up / down / range / pass), `aggregation` (avg / last / sum), `frequency`, `source` (manual / erp / excel), `source_ref`, `status`, `layer` (base / goal), `parent_kpi_id`, `strategy_id`, `base_kpi_code` |
| | `kpi_target` | `kpi_id`, `version`, `baseline`, `target`, `target_low`/`target_high`, `weight`, `milestones_json`, `approved_by`, `approved_at`, `change_request_id`. **A new row per change**; the original is never overwritten |
| | `kpi_assignment` | `kpi_id`, `username`, `role` (entry) |
| | `scoring_rule` | `cycle_id`, `green_min`, `amber_min`, `cap`, `bands_json`, `layer_split_json` |
| Results | `kpi_actual` | `kpi_id`, `period_id`, `value` DECIMAL(18,4), `is_pass`, `rag`, `achievement`, `comment`, `source`, `entered_by`, `entered_at`. **UNIQUE (kpi_id, period_id)**. RAG and achievement are stored at save time |
| | `attachment` | `owner_type` (actual / review), `owner_id`, `file_name`, `stored_path`, `content_type`, `size_bytes`, `sha256`. Files live on disk, never in the DB, and the owner link is not enforced by a foreign key |
| | `assessment` | `kpi_id`, `period_id`, `kind` (system / self / reviewer), `score` 1–5, `comment`. UNIQUE (kpi_id, period_id) |
| Review | `review` | `org_unit_id`, `period_id`, `stage` (draft / sent / signed), `highlights`, `issues`, `attendees`, owner/reviewer/exec signatures. One per team per quarter or year |
| | `review_action` | `review_id`, `action`, `owner_name`, `due_on`, `status` (open / done / carried) |
| | `change_request` | `kpi_id`, `from_target`, `to_target`, `reason`, `status`, `decided_in_review_id` |
| | `year_end_decision` | `kpi_id`, `cycle_id`, `decision` (keep / change / retire), `note` |
| | `erp_import_run` | `started_at`, `finished_at`, `period_id`, `rows`, `status`, `message` |
| Platform | `local_user` | From `001_core.sql`; local admin accounts only |
| | `auth_session` | `session_id` (= KPI token `jti`), `username`, `auth_type` (AD / LOCAL), `sti_sid`, `sti_jti`, `issued_at`, `expires_at`, `revoked_at`, `client_ip`. One row per sign-in. `sti_sid` and `sti_jti` hold STI Main's `sid` and `jti` claims |
| | `audit_log` | Every create, update, submit, approve and sign, and every read of `person_*`: who, what, before/after JSON, when |
| | `schema_migration` | From `001_core.sql` |
| Reference | `base_kpi` | One-off import of the 2026 inventory (`code`, `dept`, `name_th`, `rule`, `months_json`, `decision`). Read-only. Kept KPIs are copied into `kpi` as 2027 Base KPIs |
| 2028 | `person_kpi`, `person_assessment` | `username`, `kpi_id` or own definition, `share`, `weight`, scores. Privacy rules are in [auth-security.md](auth-security.md) |

### Seed and reference data
- `scoring_rule` defaults: green ≥ 100, amber ≥ 90, cap 120, bands 110/100/90/80 → 5/4/3/2/1.
- `layer_split_json` starting values (Base / Goal weight): Manager 50–60% / 40–50%, Supervisor ~70% / ~30%, Operator 80–90% / 10–20%. The division and team range is still to agree; until it is set, no warning shows.
- The 2026 base-KPI inventory workbook goes into `base_kpi`, then is seeded as 2027 Base KPIs (`layer = base`, with `base_kpi_code` pointing back).
- Strategies G and S1–S4 per cycle. Org units run company → division → team.

### Volume and backup
- About 300 KPIs × 12 months a year; no caching layer is needed.
- `sti_kpi` is backed up nightly, together with `shared\config` and `shared\data\uploads`.

## Open items
- [ ] Which 2026 base KPIs are kept for 2027 (drives the `base_kpi` seed)
- [ ] Base/Goal weight range for division and team sets (`layer_split_json`)
- [ ] Fiscal year, number of teams and owners (drives the `cycle`, `period` and `org_unit` seed)
- [ ] **(On hold, blocks database work)** Infra/DW: `sti_kpi` was built on an older MySQL version on the production ERP server; design says MySQL 8 and a KPI-owned database. Move it, or record an agreed exception (see 2026-11-13 entry)
- [ ] DW team: hand over the DDL they ran (`001`, `003`–`008`) so it is committed to `Database/Migrations/`; confirm why `002` is skipped
- [ ] Fold the build differences into the TDD (section 3): `assessment` unique key includes `kind`; `erp_import_run.rows` is `rows_imported`; log tables have no audit columns
- [ ] Scoring code: `bands_json` stores 4 bands (110/100/90/80 → 5/4/3/2); achievement below 80 must score 1

## Log

### 2026-12-28: Monthly results
- **What:** `kpi_month` (one row per team and month), `kpi_result` (every figure entered; rows are only added), `kpi_month_score` (level and points kept at closing).
- **Why:** Step 1.1.
- **Files:** `db/014_results.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** New tables only.

### 2026-12-28: Comment of the weight column
- **What:** `db/013_weight_comment.sql`: weight is the share of the month in %, total 100.
- **Why:** Decision of 28 December.
- **Files:** `db/013_weight_comment.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** Comment only.

### 2026-12-28: Monthly lists
- **What:** `db/012_monthly_lists.sql`: kpi_register, kpi_list, kpi_list_item; approval_log takes LIST.
- **Why:** Step 0.3 of the design.
- **Files:** `db/012_monthly_lists.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** New tables; approval_log gets one more value.

### 2026-12-28: Approval log
- **What:** `db/011_approval.sql`: approval_log.
- **Why:** Decision of 28 December: teams' management keeps them, Management approves before a revision is live.
- **Files:** `db/011_approval.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** New table only.

### 2026-12-28: Key actions as text
- **What:** `db/010_key_actions_as_text.sql`: strategy_action.
- **Why:** STI has four strategies; key actions are not strategies.
- **Files:** `db/010_key_actions_as_text.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** The 21 key actions loaded as strategies were removed from the local database.

### 2026-12-28: Team JD tables
- **What:** `db/009_team_jd.sql`: jd, jd_role_item, jd_duty, jd_duty_role, jd_duty_kpi.
- **Why:** The KPI app is the master of the team JDs from now on.
- **Files:** `db/009_team_jd.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** New tables only.

### 2026-12-28: Table for vision, mission and core values
- **What:** `db/008_company_statement.sql`.
- **Why:** The user asked to capture them as the approved document has them.
- **Files:** `db/008_company_statement.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** New table only.

### 2026-12-28: KPI library tables
- **What:** `db/007_library.sql`: kpi_library, kpi_definition, kpi_group, kpi_expected_unit. Unique keys allow one draft and one approved version for each entry.
- **Why:** Step 0.2 of the design.
- **Files:** `db/007_library.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** New tables only.

### 2026-12-28: unit_person.is_head
- **What:** `db/006_unit_head.sql`: marks who is shown in the box of a unit.
- **Why:** The first version was hard to read as a chart.
- **Files:** `db/006_unit_head.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** Display only. Names give no rights.

### 2026-12-28: approver_member.is_primary
- **What:** `db/005_primary_approver.sql`: one primary per group, enforced by a unique key. The other members are delegates.
- **Why:** Requested by the business: each management group has a primary and a delegate.
- **Files:** `db/005_primary_approver.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** Both may approve; an incomplete group is flagged, not blocked. Sending lists to the primary first comes with approvals in step 0.2.

### 2026-12-28: Table unit_person
- **What:** `db/004_unit_person.sql`: who heads or supervises a unit. Display only, no account and no rights. Names are loaded from `.local/`, never kept in git.
- **Why:** Requested by the business: check the org chart built from existing data.
- **Files:** `db/004_unit_person.sql`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** Brought forward from step 1.2, read-only. Not in the TDD yet.

### 2026-12-28: First tables for step 0.1, in a new local database
- **What:** `001` platform (users, sessions, settings, audit, feedback), `002` teams, members and approver groups, `003` first structure: 36 units, 30 of them with a KPI list, and 5 approver groups.
- **Why:** Step 0.1. **The hold of 26 November stays in force for `sti_kpi`** on the ERP server. This build does not use that database or server: it runs in its own MySQL 8.4 container on the developer's computer.
- **Files:** `db/001_platform.sql`, `db/002_teams.sql`, `db/003_first_teams.sql`, `src/migrate.js`, `src/dictionary.js`, `Doc/data-dictionary.md`
- **Impact:** The old `sti_kpi` tables are not reused. The server decision for STI is still open.
- **Ref:** [backend.md](backend.md), TDD sections 5 and 8

### 2026-11-26: Database work on hold until the server decision
- **What:** KPI database work is on hold from the 2026-11-13 check: no new migrations, no seed data and no app code against `sti_kpi` until infra decides where it lives (move it to a MySQL 8 server, or agree an exception for the ERP server).
- **Why:** The build is on an older MySQL version on the production ERP server, not the MySQL 8, KPI-owned database in the design. Work done on it now may have to be redone after a move.
- **Files:** `changes/database.md`, `changes/deployment-ops.md`
- **Impact:** Infra team to make the server decision; the hold lifts when it is recorded here. The DDL handover and TDD section 3 updates can go ahead meanwhile.
- **Ref:** 2026-11-13 entry below; [deployment-ops.md](deployment-ops.md) 2026-11-26 entry

### 2026-11-13: DW team's build of `sti_kpi` checked against TDD v0.5
- **What:** Read-only check of the schema the DW team built. Migrations `001`, `003`–`008` applied 2026-11-13 14:58. 22 tables present; `person_kpi` and `person_assessment` absent (2028 scope, expected). All tables InnoDB, `utf8mb4_unicode_ci` throughout; every `id` is `BIGINT AUTO_INCREMENT`; `updated_at` has `ON UPDATE`; key unique keys present (`kpi_actual (kpi_id, period_id)`, `kpi (cycle_id, code)`, `org_unit.code`, `period (cycle_id, kind, seq)`, `review (org_unit_id, period_id)`, `kpi_target (kpi_id, version)`); all foreign keys RESTRICT; `attachment` has no owner FK, as designed. Seed: `cycle` 2027 (`setting`) and its `scoring_rule` with default values; `org_unit`, `strategy`, `period`, `base_kpi` empty (waiting on open items).
- **Differences from the design:**
  - **Server:** an older MySQL version, the same server as production ERP `pps2`. Design: MySQL 8, KPI owns its database. That version does not enforce `CHECK` constraints; KPI load shares the live ERP server. To raise with the infra team.
  - `assessment` unique key is `(kpi_id, period_id, kind)`, not `(kpi_id, period_id)`. The build is right (one row each for system / self / reviewer); update the TDD.
  - `erp_import_run.rows` is built as `rows_imported` (`ROWS` is reserved in MySQL 8). The build is right; update the TDD.
  - `audit_log`, `auth_session`, `erp_import_run` and `schema_migration` lack the standard audit columns. Acceptable for log tables; record the exception in the TDD.
  - `bands_json` has 4 bands; score 1 (below 80) is implicit.
  - The migration SQL is not in this repository; migration `002` is not recorded.
- **Why:** The DW team reported the build was done; checked before any app code depends on it.
- **Files:** `changes/database.md`
- **Impact:** Infra team to decide the server question before go-live. DW team to hand over the DDL. TDD section 3 to be updated.
- **Ref:** TDD v0.5 section 3; [auth-security.md](auth-security.md) and [deployment-ops.md](deployment-ops.md) 2026-11-13 entries

### 2026-11-12: Design baseline recorded from TDD v0.5
- **What:** Recorded the data model: conventions, all tables, seed data, volume and backup.
- **Why:** Starting point for change tracking before the first migration.
- **Files:** `changes/database.md`
- **Impact:** None; no migrations yet.
- **Ref:** TDD v0.5 section 3; [design-docs.md](design-docs.md)
