# Database (sti_kpi) · Change log

**Covers:** MySQL 8 schema `sti_kpi`, numbered migrations, seed and reference data, backup.
**TDD reference:** section 3 (Data model).

Newest log entry first. Rule and entry format: [`../CLAUDE.md`](../CLAUDE.md). The baseline below is TDD v0.5 (`Doc/STI_KPI_App_TDD.html`); keep it current as changes land.

## Design baseline (TDD v0.5)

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
- [x] (closed 2026-12-24: MySQL 8 on 192.168.90.219) Confirm the target MySQL version: the MySQL server 192.168.0.250 (which hosts schema `pps2`) is **5.7.25**, the TDD assumes 8 (draft migrations are written for 5.7)
- [ ] Decide where STI Main's token lives for the userinfo check (`auth_session` has no column for it)
- [x] Test the draft migrations on a real MySQL 5.7 (throwaway schema) before the first run on the server — done 2026-11-13 in a local Docker `mysql:5.7.44` container (see log); still not run on the MySQL server 192.168.0.250
- [ ] Which 2026 base KPIs are kept for 2027 (drives the `base_kpi` seed)
- [ ] Base/Goal weight range for division and team sets (`layer_split_json`)
- [ ] Fiscal year, number of teams and owners (drives the `cycle`, `period` and `org_unit` seed)

## Log

### 2026-12-24: Script for migration 009 and the app account on the new server
- **What:** Added `setup/kpi2.sh`, run after `kpi.sh`. It applies `009_entry_submission.sql` in the MySQL container and creates account `sti_kpi_app`, which may connect from 192.168.90.220 only and has rights on `sti_kpi` only. The password is typed on the server and is not stored in any file. Running it again can change the password.
- **Why:** The app needs migration 009 and must not use the root account.
- **Files:** `src/STI.Kpi.Api/Database/setup/kpi2.sh`
- **Impact:** The user ran it on 192.168.90.219 (MySQL 8.4.13) on 2026-12-24. Their screenshot shows 23 tables and the account ready. The connection from 192.168.90.220 is not tested yet.
- **Ref:** Migration 009 entry below

### 2026-12-24: Migration 009 and a private development database
- **What:** `009_entry_submission.sql` adds table `entry_submission` (which unit has sent which month) and column `base_kpi.detail_json`. `tools/dev.mjs` runs a private MySQL 8.4 on port 3307, reachable from the same computer only, with `sti_kpi_dev` and the throw-away `sti_kpi_test`.
- **Why:** A sent month has to be recorded per unit; the base-KPI screen needs the full 2026 detail.
- **Files:** `src/STI.Kpi.Api/Database/`, `tools/dev.mjs`
- **Impact:** The new server's database had 001-008 only; 009 was applied the same day (entry above).
- **Ref:** TDD v0.5 section 3

### 2026-12-24: Schema `sti_kpi` created on 192.168.90.219 (MySQL 8 in Docker)
- **What:** The user ran `setup/kpi.sh` (new; runs `install_mysql8.sql` inside the MySQL container) on 192.168.90.219. Result from the user's screenshot: 22 tables. Data is on the host at `/home/mysql8/data` (bind mount to `/var/lib/mysql`), so it survives removal of the container.
- **Why:** New home for the KPI database on MySQL 8, as the TDD assumes.
- **Files:** `src/STI.Kpi.Api/Database/setup/kpi.sh`, `src/STI.Kpi.Api/Database/setup/install_mysql8.sql`
- **Impact:** Still to do: (1) create `sti_kpi_app` once the KPI API host is known; (2) port 3306 was not reachable from the dev machine; (3) nightly backup is not set up; (4) decide what to do with the old `sti_kpi` on 192.168.0.250 (seed rows only).
- **Ref:** entry below

### 2026-12-24: Single install file for MySQL 8, tested locally (not yet run on 192.168.90.219)
- **What:** Added `setup/install_mysql8.sql`: creates schema `sti_kpi` and runs migrations `001`, `003`–`008` (joined unchanged). Tested twice in a row on a throwaway local MySQL 8.4.6: no errors, 22 tables, 24 foreign keys, all `utf8mb4_unicode_ci`, seed present, Thai text stored correctly. Only warnings: `TINYINT(1)` display width is deprecated (harmless).
- **Why:** The KPI database is to be created on a new MySQL 8 server, 192.168.90.219.
- **Files:** `src/STI.Kpi.Api/Database/setup/install_mysql8.sql`
- **Impact:** **Not yet run on 192.168.90.219** (only SSH is reachable from the dev machine; port 3306 is not). `sti_kpi` on 192.168.0.250 still exists and holds seed rows only, so there is no data to move. The file creates no accounts. `pps2` stays on 192.168.0.250, so `sti_kpi_erp` must be created there, not on the new server. The file is generated: edit the migrations, then rebuild it.
- **Ref:** entries below

### 2026-11-13: Schema `sti_kpi` created on 192.168.0.250 and migrations applied
- **What:** The schema `sti_kpi` was created by the user (utf8mb4 / `utf8mb4_unicode_ci`, set after creation). Then `001`, `003`–`008` were applied to the empty schema: 22 tables, 24 foreign keys, all `utf8mb4_unicode_ci`; `schema_migration` lists 001, 003–008; seed has cycle 2027 (`setting`) and its default scoring rule (JSON valid). Only schema `sti_kpi` was written; `pps2` was not touched.
- **Why:** Prepare the database side ahead of the app, as requested.
- **Files:** none in the repo (applied with a throwaway runner outside the repo)
- **Impact:** (1) **The accounts `sti_kpi_app` and `sti_kpi_erp` are NOT created yet**: the KPI API host IP is not known. (2) `001_core.sql` is still our placeholder; if the template's real file differs, the three tables (`schema_migration`, `local_user`, `audit_log`) are empty and can be rebuilt. (3) The TDD deviations in the entry below are applied as drafted; they are cheap to change while the tables are empty. (4) Nothing in the app reads or writes `sti_kpi` yet.
- **Ref:** entries below; TDD section 3

### 2026-11-13: Draft migrations tested on MySQL 5.7.44 (local throwaway container)
- **What:** Ran `setup/00_create_schema_and_users.sql` (placeholders substituted) and migrations `001`, `003`–`008` on a throwaway Docker `mysql:5.7.44` (server charset utf8, default sql_mode incl. STRICT and ONLY_FULL_GROUP_BY), twice in a row. Result: no errors; 22 tables, 24 foreign keys (including the deferred `fk_kpi_target_cr`), all `utf8mb4_unicode_ci`; the second run changed nothing (idempotent; the FK guard in 006 prints `1` by design). `008` seeded cycle 2027 + scoring rule with valid JSON. Grants: `sti_kpi_app` ALL on `sti_kpi.*`, `sti_kpi_erp` SELECT on `pps2.*` only. Spot checks: Thai text round-trips; `kpi_actual` rejects a duplicate (kpi, period); `assessment` holds system + self + reviewer for one KPI/period; a bad `change_request_id` is rejected by the FK.
- **Why:** The drafts were only checked statically; this was the open item before any run on the MySQL server 192.168.0.250.
- **Files:** none changed (test only); container removed afterwards
- **Impact:** Still **not run on the MySQL server 192.168.0.250**. Not covered: the real `001_core.sql` from the template (ours is a placeholder), MySQL 8 behaviour, and the app's own queries.
- **Ref:** entry below; TDD section 3

### 2026-11-13: Draft migrations for MySQL 5.7 (not yet run anywhere)
- **What:** Drafted `src/STI.Kpi.Api/Database/setup/00_create_schema_and_users.sql` and migrations `001`, `003`–`008` (22 tables). Written for **MySQL 5.7.25**, the version on the MySQL server 192.168.0.250 (the same server that hosts schema `pps2`); the TDD says MySQL 8. Explicit utf8mb4 (server default is utf8), `VARCHAR` instead of `ENUM`, JSON columns without defaults, FK added after the fact for `kpi_target.change_request_id`.
- **Why:** Review before creating schema `sti_kpi` on the MySQL server 192.168.0.250. Checked only statically (FK order, no 8.0-only syntax); **not run against MySQL 5.7**: no local MySQL and Docker was not running.
- **Files:** `src/STI.Kpi.Api/Database/setup/00_create_schema_and_users.sql`, `src/STI.Kpi.Api/Database/Migrations/001_core.sql`, `003_kpi_org.sql`, `004_kpi_register.sql`, `005_kpi_results.sql`, `006_kpi_review.sql`, `007_kpi_platform.sql`, `008_seed_reference.sql`
- **Impact:** Deviations from TDD v0.5 to confirm (also fold into TDD v0.6): (1) `kpi` gets `name`/`name_th`, missing from the TDD table; (2) `assessment` unique key is `(kpi_id, period_id, kind)`, because the TDD's `(kpi_id, period_id)` cannot hold system + self + reviewer rows; (3) `erp_import_run.rows` renamed `rows_imported` (ROWS is reserved in MySQL 8); (4) `001_core.sql` is a placeholder: the template file is not in this repo; (5) `person_kpi`/`person_assessment` (2028) not drafted. Open questions: where STI Main's token is stored for the 15-minute userinfo check (no column in `auth_session`), and which MySQL version KPI really targets.
- **Ref:** [auth-security.md](auth-security.md), [deployment-ops.md](deployment-ops.md); TDD section 3

### 2026-11-12: Design baseline recorded from TDD v0.5
- **What:** Recorded the data model: conventions, all tables, seed data, volume and backup.
- **Why:** Starting point for change tracking before the first migration.
- **Files:** `changes/database.md`
- **Impact:** None; no migrations yet.
- **Ref:** TDD v0.5 section 3; [design-docs.md](design-docs.md)
