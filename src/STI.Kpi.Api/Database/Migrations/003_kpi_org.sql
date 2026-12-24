-- =====================================================================
-- 003_kpi_org.sql    (DRAFT for review)
-- Organisation and time: org_unit, org_unit_role, cycle, period, strategy.
-- (002 is left free: the TDD numbers 001, 003, 004 ... and 002 is assumed
--  to belong to the template. Renumber if it does not.)
--
-- Conventions: utf8mb4_unicode_ci, id BIGINT AUTO_INCREMENT, audit columns,
-- is_active soft delete, usernames are AD logins (never foreign keys).
-- Allowed values of VARCHAR "enum" columns are listed in the comments and
-- enforced by the API (ENUM is avoided: MySQL 5.7 in non-strict sql_mode
-- stores '' for a bad ENUM value, and adding a value needs an ALTER).
-- =====================================================================

CREATE TABLE IF NOT EXISTS `org_unit` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `code`       VARCHAR(30)  NOT NULL,                -- e.g. INJ
  `name`       VARCHAR(200) NOT NULL,
  `name_th`    VARCHAR(200) NOT NULL,
  `parent_id`  BIGINT       NULL,                    -- company -> division -> team
  `level`      VARCHAR(10)  NOT NULL,                -- company | division | team
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) NOT NULL,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_org_unit_code` (`code`),
  KEY `ix_org_unit_parent` (`parent_id`),
  CONSTRAINT `fk_org_unit_parent` FOREIGN KEY (`parent_id`) REFERENCES `org_unit` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

CREATE TABLE IF NOT EXISTS `org_unit_role` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT,
  `org_unit_id` BIGINT       NOT NULL,
  `username`    VARCHAR(100) NOT NULL,               -- AD login, not a FK
  `role`        VARCHAR(10)  NOT NULL,               -- owner | reviewer | member
  `is_active`   TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`  VARCHAR(100) NOT NULL,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`  VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_org_unit_role` (`org_unit_id`, `username`, `role`),
  KEY `ix_org_unit_role_user` (`username`),
  CONSTRAINT `fk_org_unit_role_unit` FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- One per year.
CREATE TABLE IF NOT EXISTS `cycle` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `year`       SMALLINT     NOT NULL,
  `status`     VARCHAR(10)  NOT NULL DEFAULT 'setting',  -- setting | open | closed | locked
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) NOT NULL,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cycle_year` (`year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Month / quarter / year slots of a cycle. A locked period rejects writes.
CREATE TABLE IF NOT EXISTS `period` (
  `id`           BIGINT       NOT NULL AUTO_INCREMENT,
  `cycle_id`     BIGINT       NOT NULL,
  `kind`         VARCHAR(10)  NOT NULL,              -- month | quarter | year
  `seq`          TINYINT UNSIGNED NOT NULL,          -- 1-12 | 1-4 | 1
  `starts_on`    DATE         NOT NULL,
  `entry_due_on` DATE         NULL,                  -- 5th working day after the month closes
  `status`       VARCHAR(10)  NOT NULL DEFAULT 'planned',  -- planned | open | closed | locked
  `is_active`    TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`   VARCHAR(100) NOT NULL,
  `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`   VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_period_slot` (`cycle_id`, `kind`, `seq`),
  CONSTRAINT `fk_period_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycle` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Company goal and strategies per cycle (G, S1-S4).
CREATE TABLE IF NOT EXISTS `strategy` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `cycle_id`   BIGINT       NOT NULL,
  `code`       VARCHAR(10)  NOT NULL,                -- G, S1 .. S4
  `name`       VARCHAR(200) NOT NULL,
  `name_th`    VARCHAR(200) NOT NULL,
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) NOT NULL,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_strategy_code` (`cycle_id`, `code`),
  CONSTRAINT `fk_strategy_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycle` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('003', 'kpi_org');
