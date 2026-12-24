-- =====================================================================
-- 001_core.sql    (DRAFT for review)
-- Platform tables: schema_migration, local_user, audit_log.
--
-- NOTE: the TDD says 001_core.sql comes from the STI template
-- `templates/tier1-core-dotnet`. That template is not in this repo, so this
-- file is a PLACEHOLDER written from the TDD description. Replace it with the
-- template's real file if it differs (keep the table names).
--
-- Target: MySQL 5.7. No CTEs, no window functions, no DEFAULT (expression),
-- no DEFAULT on JSON columns, CHECK constraints would be ignored.
-- =====================================================================

CREATE TABLE IF NOT EXISTS `schema_migration` (
  `version`    VARCHAR(20)  NOT NULL,
  `name`       VARCHAR(200) NOT NULL,
  `applied_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Local admin accounts only (never AD users). At most two accounts.
-- password_hash holds the encoded PBKDF2-SHA256 value (210,000 iterations,
-- per-user salt), e.g. "pbkdf2-sha256$210000$<salt>$<hash>".
CREATE TABLE IF NOT EXISTS `local_user` (
  `id`              BIGINT       NOT NULL AUTO_INCREMENT,
  `username`        VARCHAR(100) NOT NULL,
  `display_name`    VARCHAR(200) NULL,
  `password_hash`   VARCHAR(255) NOT NULL,
  `last_login_at`   DATETIME     NULL,
  `is_active`       TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`      VARCHAR(100) NOT NULL,
  `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`      VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_local_user_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Every create/update/submit/approve/sign, every sign-in attempt, and every
-- read of person_* data. Append-only: the app never updates or deletes rows.
CREATE TABLE IF NOT EXISTS `audit_log` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT,
  `occurred_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `username`    VARCHAR(100) NULL,           -- NULL for failed sign-ins of unknown users
  `auth_type`   VARCHAR(10)  NULL,           -- AD / LOCAL
  `action`      VARCHAR(50)  NOT NULL,       -- create, update, submit, approve, sign, read, login_ok, login_fail ...
  `entity_type` VARCHAR(50)  NULL,           -- kpi, kpi_actual, review, person_kpi ...
  `entity_id`   VARCHAR(50)  NULL,
  `before_json` JSON         NULL,
  `after_json`  JSON         NULL,
  `client_ip`   VARCHAR(45)  NULL,
  `note`        VARCHAR(500) NULL,
  PRIMARY KEY (`id`),
  KEY `ix_audit_entity`   (`entity_type`, `entity_id`),
  KEY `ix_audit_user`     (`username`, `occurred_at`),
  KEY `ix_audit_occurred` (`occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('001', 'core');
