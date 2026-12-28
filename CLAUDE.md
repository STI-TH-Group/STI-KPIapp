# CLAUDE.md

Guidance for Claude Code and contributors working in the **STI KPI App** repository.

## What this repository is

The STI KPI App (product mark **STI K**): org units, KPI lists with versions and approval, later results, org chart and
team JD. The design is `Doc/STI_KPI_App_TDD.html` (EN-TH, v0.32; read it before changing anything). The clickable mock-up
`Doc/STI_KPI_App_Prototype.html` is older and only a reference for wording.

- **Stack: the same as STI-C** (repo `STI-CRM`): Node 24, Express 5, `mysql2` with hand-written SQL, MySQL 8.4, plain
  HTML/CSS/JS without a build step. This replaces the .NET/React design of v0.5; STI-STD-2026-001 needs an exception for it.
- `db/` numbered scripts, never edited once applied elsewhere · `src/` server, `src/routes/` one file per area ·
  `public/` screens · `scripts/` · `test/`. How to run it: `README.md`.
- **Rights live only in `src/perm.js`** and are checked on the server. User profile: Goal KPI and Base KPI ticks.
  Team profile: members and the approver group. Approver group: approves
  the monthly lists of the teams that name it, and keeps their JD and Base KPIs. Management approves every new version.
- Every answer is `{ success, message, data, code }`, every message is EN · TH. A stale version gives 409. Records are closed
  or archived, not deleted, and every change is written to `audit_log`.
- Run `npm test` and `npm run test:ui` before saying a change is done.
- Never commit ERP data, passwords, settings files, server addresses or logins.

### STI Main (the main app)

Sign-in through **STI Main** (repo `STI-TH-Group/Mainpage`) comes when KPI is installed at STI. Until then KPI has its own
sign-in, as STI-C has. The contract is in Mainpage's `SSO-Handshake.md` and `changes/auth-security.md`.
Do not change STI Main from this repository.

## Standard rule: always record changes in `changes/`

**Every change goes into the matching `changes/<area>.md` file, in the same commit or PR as
the change.** Commits, PRs and Claude Code sessions all follow this rule. A PR that changes
files but has no change-log entry is not complete.

1. Pick the area or areas the change touches from the table below. A change that spans
   several areas gets an entry in each, and each entry points to the others.
2. Add the entry at the **top** of the file's `## Log` section, so the newest comes first.
3. Use the entry format below. Write in English and add Thai where the readers need it.
4. Record decisions, open items that were closed, and anything that changes the design. When
   the design changes, also update `Doc/STI_KPI_App_TDD.html` and raise its version number.
5. Never log secrets, passwords, connection strings or personal data about named staff.
6. Each area file has three sections: **Design baseline** (the current agreed design for that
   area), **Open items** (a checklist) and **Log**. When a change alters the design, update
   the baseline as well as adding a log entry. Tick or strike open items when they close.

| Area | File | Covers |
|------|------|--------|
| Design & documentation | `changes/design-docs.md` | TDD, prototype, README, this file |
| Backend | `changes/backend.md` | `src/`: routes, business rules, scoring |
| Frontend | `changes/frontend.md` | `public/`: screens, TH/EN text, branding |
| Database | `changes/database.md` | `db/`: tables, numbered scripts, first data |
| Auth & security | `changes/auth-security.md` | Sign-in, rights, privacy, audit, later STI Main SSO |
| ERP integration | `changes/erp-integration.md` | Resin DW and `pps2` read-only feeds, import job |
| Deployment & ops | `changes/deployment-ops.md` | Docker image, compose file, ports, settings, TLS |

Add a new area file (and a row here and in `changes/README.md`) only when a change fits none of
the existing areas.

### Entry format

```markdown
### YYYY-MM-DD: Short title
- **What:** what changed, in one or two lines
- **Why:** the reason, decision or request behind it
- **Files:** `path/one`, `path/two`
- **Impact:** what someone else must do or watch for (or "None")
- **Ref:** PR/commit, related entries in other area files, TDD section
```

## Working notes

- Thai text: write files as UTF-8. Do not use PowerShell to read or write files containing Thai.
  On Windows run Python with `PYTHONUTF8=1 PYTHONIOENCODING=utf-8`.
- Branding follows the STI brand system (Navy `#1B2D5B`, Tech Cyan `#00A3E0`, Precision Green
  `#00A878`, Precision Silver `#8C8C8C`; logo v2 only).
- Work on a branch and merge into `main` through a pull request.
