-- =====================================================================
-- 007_kpi_platform.sql    (DRAFT for review)
-- Platform and reference: auth_session, erp_import_run, base_kpi.
-- Depends on 003 (period). The 2028 tables person_kpi / person_assessment are
-- NOT created here: the TDD gives only a loose column sketch for them.
--
-- DEVIATION: erp_import_run.`rows` is named `rows_imported`. ROWS became a
-- reserved word in MySQL 8.0, so the TDD's name would break a later upgrade.
-- =====================================================================

-- One row per sign-in. session_id = the KPI app token's `jti`.
-- sti_sid / sti_jti hold STI Main's `sid` and `jti` claims.
-- Also gives "last signed in" per username: MAX(issued_at).
CREATE TABLE IF NOT EXISTS `auth_session` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `session_id` VARCHAR(64)  NOT NULL,
  `username`   VARCHAR(100) NOT NULL,
  `auth_type`  VARCHAR(10)  NOT NULL,                -- AD | LOCAL
  `sti_sid`    VARCHAR(100) NULL,
  `sti_jti`    VARCHAR(100) NULL,
  `issued_at`  DATETIME     NOT NULL,
  `expires_at` DATETIME     NOT NULL,
  `revoked_at` DATETIME     NULL,
  `client_ip`  VARCHAR(45)  NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_auth_session_id` (`session_id`),
  KEY `ix_auth_session_user`    (`username`, `issued_at`),
  KEY `ix_auth_session_sti_sid` (`sti_sid`),
  KEY `ix_auth_session_sti_jti` (`sti_jti`),
  KEY `ix_auth_session_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- One row per ErpImportJob run, shown in Admin.
CREATE TABLE IF NOT EXISTS `erp_import_run` (
  `id`            BIGINT      NOT NULL AUTO_INCREMENT,
  `period_id`     BIGINT      NOT NULL,
  `started_at`    DATETIME    NOT NULL,
  `finished_at`   DATETIME    NULL,
  `rows_imported` INT         NOT NULL DEFAULT 0,
  `status`        VARCHAR(10) NOT NULL,              -- running | ok | failed (to confirm)
  `message`       TEXT        NULL,
  PRIMARY KEY (`id`),
  KEY `ix_erp_import_run_period` (`period_id`),
  CONSTRAINT `fk_erp_import_run_period` FOREIGN KEY (`period_id`) REFERENCES `period` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- One-off import of the 2026 base-KPI inventory (read-only afterwards).
-- Kept KPIs are copied into `kpi` as 2027 Base KPIs (kpi.layer = 'base',
-- kpi.base_kpi_code = base_kpi.code).
CREATE TABLE IF NOT EXISTS `base_kpi` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT,
  `code`        VARCHAR(50)  NOT NULL,
  `dept`        VARCHAR(100) NULL,
  `name_th`     VARCHAR(300) NOT NULL,
  `rule`        TEXT         NULL,
  `months_json` JSON         NULL,
  `decision`    VARCHAR(20)  NULL,                   -- e.g. keep (values depend on the workbook)
  `is_active`   TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`  VARCHAR(100) NOT NULL,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`  VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_base_kpi_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('007', 'kpi_platform');
