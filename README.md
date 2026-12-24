# STI KPI App

KPI application for STI Precision Co., Ltd.

Design: `Doc/STI_KPI_App_TDD.html`. Prototype: `Doc/STI_KPI_App_Prototype.html`. Rules for changes: `CLAUDE.md`.

## Run on a development computer

```
node tools/dev.mjs
```

Open <http://localhost:5330/kpi/> and choose a role. No password is needed; the data are examples and the date is fixed at 9 June 2027. Press Ctrl+C to stop everything.

| Command | Does |
|---|---|
| `node tools/dev.mjs reset` | Loads the sample data again. **Deletes what was entered in the development database.** Stop the app first |
| `node tools/dev.mjs db` | Starts the database only |

## First time on a new computer

1. Install .NET SDK 10 and Node.js 24.
2. Download MySQL 8.4 "Windows (x86, 64-bit), ZIP Archive" from <https://dev.mysql.com/downloads/mysql/8.4.html>. Extract it so that `.dev/mysql/bin/mysqld.exe` exists.
3. Run `node tools/dev.mjs`. The first run creates the database, its accounts and `src/STI.Kpi.Api/appsettings.Local.json`. These and `.dev/` stay out of git.

## Tests

```
dotnet test tests/STI.Kpi.Tests
npm test --prefix src/STI.Kpi.Web
node tools/api-test.mjs
```

The API test needs the database running. It uses its own database, `sti_kpi_test`, not the development data. Stop the app before `dotnet test`, or add `--no-build`.

## Parts

| Folder | What |
|---|---|
| `src/STI.Kpi.Api` | ASP.NET Core API, port 5230; database migrations in `Database/Migrations` |
| `src/STI.Kpi.Web` | React web app, port 5330; `npm run build` writes into the API's `wwwroot` |
| `tests/scoring-cases.json` | One table of scoring cases that both the API and the web app must pass |

Not ready for production: sign-in through STI Main is not built yet. See the open items in `changes/`.
