# STI KPI App (STI K)

KPI application for STI Precision Co., Ltd. Same stack as the sales CRM (STI-C): Node.js, Express, MySQL 8.4, plain
HTML/CSS/JavaScript, no build step.

Status: **step 0.1** (users, team profiles, approver groups, members). Design: `Doc/STI_KPI_App_TDD.html` (EN-TH).

## Run it on your computer

Needs Node 22 or later and Docker.

```bash
npm ci
npm run db:local        # MySQL 8.4 in a container on 127.0.0.1:3316, databases, logins, and .env
npm run db:migrate
npm run create-admin -- admin "Administrator"    # prints a temporary password once
npm run dev             # http://localhost:3080
```

## Check it

```bash
npm test                # rules, rights and API, on the database sti_kpi_test
npm run test:ui         # every screen in Chrome, both themes, desktop and phone, on sti_kpi_ui_test
npm run docs:dictionary # rewrites Doc/data-dictionary.md after a change in db/
```

The two test databases are cleared on every run. Database scripts already applied are never edited; add a new number.

Server addresses, logins and installation steps are kept outside this repository.
