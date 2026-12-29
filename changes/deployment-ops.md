# Deployment & ops · Change log

**Covers:** IIS hosting, App Pool, YARP gateway, ports, server folders, production config, network, TLS, SMTP, logging, backup, roadmap.
**TDD reference:** section 2 (Deployment), section 6 (NFRs) and section 7 (roadmap, open items).

Newest log entry first. Rule and entry format: [`../CLAUDE.md`](../CLAUDE.md). The baseline below is TDD v0.5 (`Doc/STI_KPI_App_TDD.html`); keep it current as changes land.

## Design baseline (TDD v0.5)

> **Superseded (28 Dec 2026).** The baseline below is TDD v0.5 (.NET, React, IIS) and is kept for history. The current design is `Doc/STI_KPI_App_TDD.html` v0.35, on the STI-C stack.

### Identity
- **STI KPI** (product mark STI K), code name `STI.Kpi.*`. A **Tier 1 (Core)** standalone intranet app at `http://sti-apps:8080/kpi`.
- Governed by **STI-STD-2026-001**, STI Application Development Standard (27 Aug 2026). Where the TDD and the standard disagree, the standard wins.
- STI Main links to `/kpi`; it does not host it.

### Hosting
| Item | Value |
|---|---|
| Ports | API **5230**, Vite dev **5330**, recorded in `Standard/docs/06-deploy.md` |
| Gateway (YARP :8080) | Routes `kpi-bare` (`/kpi`) and `kpi-all` (`/kpi/{**catch-all}`) to cluster `kpi` → `http://localhost:5230/` |
| Path base | `App:PathBase = /kpi`; `base: '/kpi/'` in Vite; router `basename="/kpi"` |
| App Pool | `STI.Kpi`: No Managed Code, AlwaysRunning, recycles at **04:30** (after the DW ETL) |
| Server folders | `D:\STI\apps\kpi\{releases, current, shared\{config, logs, data\uploads}}` |
| One site | The backend serves the frontend from `wwwroot`: one IIS site, no CORS, a single deploy |

### Configuration (never in the repository)
- **KPI side**, `shared\config\appsettings.Production.json`: `Auth:Mode = sso`, `Auth:Sso:Issuer` (STI Main's `SSO_ISSUER`), `Auth:Sso:BaseUrl`, `Auth:Sso:ClientId`, `Auth:Sso:ClientSecret`, and KPI's own `Auth:Jwt:Key`.
- **STI Main side**, one entry in `config/sso-clients.json` on STI Main's backend config volume, then restart STI Main:
  ```jsonc
  { "clientId": "sti-kpi", "name": "STI KPI", "secret": "<≥ 32 chars, out of band>",
    "redirectUris": ["https://sti-apps:8080/kpi/sso/callback"],
    "signoutUrl": "https://sti-apps:8080/kpi/api/auth/signed-out",
    "redirectUriOptional": false }
  ```
  Both URLs must be **absolute** and match KPI exactly; the host shown is a placeholder until the production hostname is confirmed. STI Main endpoints sit under `/api/` (see [auth-security.md](auth-security.md)).

### Network
- KPI (IIS) calls STI Main (Linux Docker host) over HTTPS for the code exchange, JWKS and userinfo. STI Main calls KPI's sign-out URL. Both hops cross hosts, so check the firewall and certificate trust.
- **TLS on the gateway is required before go-live.**

### Build and release
- `npm run build` (`tsc -b` clean), copy into `wwwroot`, then `dotnet publish -c Release` with 0 errors and 0 warnings. **Never build on the server.**

### Non-functional requirements
| Area | Requirement |
|---|---|
| Users | About 20 active KPI owners and Council members; all staff can read the board |
| Volume | About 300 KPIs × 12 months a year; no caching layer |
| Response | Board and entry grid < 1 s on the intranet |
| Offline intranet | No CDN at runtime: fonts, icons and charts bundled |
| Email reminders | SMTP relay (to confirm with IT); TH + EN text |
| Logging | Serilog, 30-day files under `shared\logs`; never log tokens or secrets |
| Backup | `sti_kpi` nightly, plus `shared\config` and `shared\data\uploads` |
| Health | `GET /api/health` (anonymous): `database`, `dw`, `sso` |

### Roadmap
| Phase | When | Scope |
|---|---|---|
| 0 · Define | Nov–Dec 2026 | Roles, scoring and review forms agreed; standard KPI Excel template as fallback |
| 1 · MVP | Jan–Mar 2027 | M1, M2, M3, M7, basic M8. All team KPIs in the app by end of Q1 |
| 2 · Reviews | Apr–Jun 2027 | M4 assessment, M5 quarterly review. Q2 review in the app |
| 3 · Year end | Jul–Dec 2027 | M6, change requests, reminders, ERP feed, exports |
| 4 · Individuals | 2028 | M9, privacy, HR calibration. Pilot one division in H1, all staff in H2 |

## Open items
- [ ] IT: register `sti-kpi` in STI Main and share `SSO_ISSUER` and the production hostname
- [ ] IT: open HTTPS both ways between the KPI server and STI Main; confirm certificate trust
- [ ] IT: enable TLS on the gateway (blocks go-live)
- [ ] IT: provide an SMTP relay for reminders
- [ ] Decision requested: confirm Tier 1 and a standalone app at `/kpi`
- [ ] Decision requested: adopt the standard's stack in place of the plan's technology section
- [ ] Decision requested: allocate ports 5230 / 5330 and the `/kpi` gateway route
- [ ] Business: who builds it, and who owns the process
- [ ] **(On hold, blocks database work)** Infra: decide where `sti_kpi` lives. It is on the ERP server with production ERP `pps2`; design says MySQL 8. Either move it to a MySQL 8 server or record an agreed exception (nightly backup, load isolation, upgrade plan)

## Log

### 2026-12-28: Installation package for a server
- **What:** `deploy/`: guide (EN-TH), `install.sh` (install and upgrade, backup first, switch-back if not healthy), `backup.sh`, `restore.sh`, `database.sql`. Compose files for a database container and for HTTPS. The database and logins on a server are named `sti_k`, because another program uses `sti_kpi`. `migrate` refuses a database with tables of another program. Version 0.3.0.
- **Why:** Whoever clones the repository can install it at STI.
- **Files:** `deploy/`, `compose.yaml`, `compose.db.yaml`, `compose.https.yaml`, `src/migrate.js`, `.gitignore`, `README.md`
- **Impact:** Installation steps are now in Git; addresses, passwords and data still are not.

### 2026-12-28: HOST setting
- **What:** `HOST=127.0.0.1` limits the app to the computer it runs on. Leave it empty in a container.
- **Why:** Decision of 28 December.
- **Files:** `src/config.js`, `src/server.js`, `.env.example`
- **Impact:** Before, a development computer also answered on its local network.

### 2026-12-28: Docker image and local database
- **What:** Dockerfile and compose file as STI-C; `npm run db:local` starts MySQL 8.4 on the developer's computer only.
- **Why:** KPI runs beside STI-C in its own container. Not installed on any server yet.
- **Files:** `Dockerfile`, `compose.yaml`, `.env.example`, `scripts/local-db.js`
- **Impact:** `STIK_PORT` must be set when it is installed. The hold of 26 November concerned the ERP server and is not affected.
- **Ref:** [database.md](database.md), TDD section 3

### 2026-11-26: KPI app on hold pending the database server decision
- **What:** Work that depends on `sti_kpi` is on hold from the 2026-11-13 check until infra decides whether it moves off the ERP server to a MySQL 8 server or stays under an agreed exception.
- **Why:** The design expects MySQL 8 and a KPI-owned database; the build shares the end-of-life server with production ERP `pps2`.
- **Files:** `changes/deployment-ops.md`, `changes/database.md`
- **Impact:** Infra team to decide; record the decision here to lift the hold.
- **Ref:** [database.md](database.md) 2026-11-26 entry; 2026-11-13 entry below

### 2026-11-13: `sti_kpi` found on the production ERP server
- **What:** The DW team built `sti_kpi` on the ERP server, an older MySQL version, the same server as production ERP `pps2` and `pps2_data_wh`. Server default charset is `utf8` / `utf8_general_ci` (the schema overrides it with `utf8mb4_unicode_ci`); time zone is the system zone (SE Asia Standard Time).
- **Why:** Design (TDD v0.5) expects MySQL 8 and a KPI-owned database. MySQL 5.7 is end-of-life, and KPI load and maintenance would share the live ERP server.
- **Files:** `changes/deployment-ops.md`
- **Impact:** Raise with the infra team before go-live. If it stays, confirm `sti_kpi` is in the nightly backup and the `/api/health` `database` check targets this host.
- **Ref:** [database.md](database.md) and [auth-security.md](auth-security.md) 2026-11-13 entries; TDD v0.5 section 3

### 2026-11-12: Design baseline recorded from TDD v0.5
- **What:** Recorded the deployment design: hosting, gateway, config on both sides, network, build, NFRs, roadmap.
- **Why:** Starting point for change tracking before Phase 1.
- **Files:** `changes/deployment-ops.md`
- **Impact:** None yet. TLS and the STI Main registration must be done before go-live.
- **Ref:** TDD v0.5 sections 2, 6, 7; [auth-security.md](auth-security.md)
