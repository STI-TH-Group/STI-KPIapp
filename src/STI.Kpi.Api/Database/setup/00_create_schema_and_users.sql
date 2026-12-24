-- =====================================================================
-- 00_create_schema_and_users.sql    (DRAFT for review, NOT yet run anywhere)
--
-- One-off setup, run by a DBA with CREATE/GRANT rights. It is NOT a
-- numbered migration: the app never runs it and it holds no real secrets.
--
-- Target: MySQL 5.7.25 on server 192.168.0.250 (the same server that hosts schema pps2).
-- Effect: creates the NEW schema `sti_kpi` and two NEW accounts.
--         It does not touch pps2 or any other existing schema.
--
-- BEFORE RUNNING: replace the three placeholders below.
--   <KPI_APP_HOST>   host/IP the KPI API connects from (the KPI IIS server).
--                    Avoid '%' in production.
--   <APP_PASSWORD>   password for sti_kpi_app   (store in shared\config only)
--   <ERP_PASSWORD>   password for sti_kpi_erp   (store in shared\config only)
-- =====================================================================

-- Charset is explicit because the server default is utf8 (utf8mb3).
CREATE DATABASE IF NOT EXISTS `sti_kpi`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

-- 1) The app account: full rights on sti_kpi only (it runs the migrations).
--    Never use root for the app.
CREATE USER IF NOT EXISTS 'sti_kpi_app'@'<KPI_APP_HOST>' IDENTIFIED BY '<APP_PASSWORD>';
GRANT ALL PRIVILEGES ON `sti_kpi`.* TO 'sti_kpi_app'@'<KPI_APP_HOST>';

-- 2) The ERP feed account: SELECT only, on pps2 only (fallback source for
--    ErpImportJob until the Resin DW is live). It can never write to pps2.
CREATE USER IF NOT EXISTS 'sti_kpi_erp'@'<KPI_APP_HOST>' IDENTIFIED BY '<ERP_PASSWORD>';
GRANT SELECT ON `pps2`.* TO 'sti_kpi_erp'@'<KPI_APP_HOST>';

FLUSH PRIVILEGES;
