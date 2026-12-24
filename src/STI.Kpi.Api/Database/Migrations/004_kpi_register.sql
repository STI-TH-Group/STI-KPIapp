-- =====================================================================
-- 004_kpi_register.sql    (DRAFT for review)
-- KPI definition: scoring_rule, kpi, kpi_target, kpi_assignment.
-- Depends on 003_kpi_org.sql.
--
-- kpi_target.change_request_id gets its foreign key in 006 (change_request
-- does not exist yet here).
--
-- DEVIATION from the TDD column list: `kpi` also gets `name` + `name_th`.
-- The TDD table omits them, but its own convention says user-facing names
-- come in pairs, and the prototype shows a name on every KPI.
-- =====================================================================

-- One rule set per cycle.
--   green_min / amber_min / cap are PERCENT of achievement (100 = on target).
--   bands_json example: [{"minAchievement":110,"score":5}, ... ]
--     (below the lowest band the score is 1). JSON columns cannot have a
--     DEFAULT in MySQL 5.7, so the INSERT supplies them (see 008).
--   layer_split_json: Base-weight range per level (soft warning only).
CREATE TABLE IF NOT EXISTS `scoring_rule` (
  `id`               BIGINT       NOT NULL AUTO_INCREMENT,
  `cycle_id`         BIGINT       NOT NULL,
  `green_min`        DECIMAL(6,2) NOT NULL DEFAULT 100.00,
  `amber_min`        DECIMAL(6,2) NOT NULL DEFAULT 90.00,
  `cap`              DECIMAL(6,2) NOT NULL DEFAULT 120.00,
  `bands_json`       JSON         NOT NULL,
  `layer_split_json` JSON         NULL,
  `is_active`        TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`       VARCHAR(100) NOT NULL,
  `updated_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`       VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_scoring_rule_cycle` (`cycle_id`),
  CONSTRAINT `fk_scoring_rule_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycle` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

CREATE TABLE IF NOT EXISTS `kpi` (
  `id`            BIGINT       NOT NULL AUTO_INCREMENT,
  `cycle_id`      BIGINT       NOT NULL,
  `code`          VARCHAR(50)  NOT NULL,             -- UNIQUE per cycle
  `name`          VARCHAR(300) NOT NULL,
  `name_th`       VARCHAR(300) NOT NULL,
  `org_unit_id`   BIGINT       NOT NULL,
  `definition`    TEXT         NULL,
  `formula`       TEXT         NULL,
  `unit`          VARCHAR(30)  NULL,                 -- %, pcs, THB ...
  `direction`     VARCHAR(10)  NOT NULL,             -- up | down | range | pass
  `aggregation`   VARCHAR(10)  NOT NULL DEFAULT 'avg',      -- avg | last | sum
  `frequency`     VARCHAR(20)  NOT NULL DEFAULT 'monthly',  -- values to confirm (TDD gives none)
  `source`        VARCHAR(10)  NOT NULL DEFAULT 'manual',   -- manual | erp | excel
  `source_ref`    VARCHAR(100) NULL,                 -- names the query in ErpKpiQueries.cs
  `status`        VARCHAR(20)  NOT NULL DEFAULT 'draft',    -- draft | submitted | approved | returned | retired (to confirm)
  `layer`         VARCHAR(10)  NOT NULL,             -- base | goal
  `parent_kpi_id` BIGINT       NULL,                 -- Goal KPI: required with/instead of strategy (rule enforced by the API)
  `strategy_id`   BIGINT       NULL,                 -- Base KPI: optional = goal-linked
  `base_kpi_code` VARCHAR(50)  NULL,                 -- points back to base_kpi.code (no FK: base_kpi is a read-only import)
  `is_active`     TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`    VARCHAR(100) NOT NULL,
  `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`    VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_kpi_code` (`cycle_id`, `code`),
  KEY `ix_kpi_unit`     (`org_unit_id`),
  KEY `ix_kpi_strategy` (`strategy_id`),
  KEY `ix_kpi_parent`   (`parent_kpi_id`),
  KEY `ix_kpi_list`     (`cycle_id`, `layer`, `status`),
  CONSTRAINT `fk_kpi_cycle`    FOREIGN KEY (`cycle_id`)      REFERENCES `cycle`    (`id`),
  CONSTRAINT `fk_kpi_unit`     FOREIGN KEY (`org_unit_id`)   REFERENCES `org_unit` (`id`),
  CONSTRAINT `fk_kpi_strategy` FOREIGN KEY (`strategy_id`)   REFERENCES `strategy` (`id`),
  CONSTRAINT `fk_kpi_parent`   FOREIGN KEY (`parent_kpi_id`) REFERENCES `kpi`      (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- A new row per change; the original target is never overwritten.
-- Current target = highest `version` that has approved_at set.
-- weight is PERCENT of the unit's KPI set (e.g. 12.50).
CREATE TABLE IF NOT EXISTS `kpi_target` (
  `id`                BIGINT        NOT NULL AUTO_INCREMENT,
  `kpi_id`            BIGINT        NOT NULL,
  `version`           INT           NOT NULL,
  `baseline`          DECIMAL(18,4) NULL,
  `target`            DECIMAL(18,4) NULL,
  `target_low`        DECIMAL(18,4) NULL,            -- direction = range
  `target_high`       DECIMAL(18,4) NULL,
  `weight`            DECIMAL(6,2)  NULL,
  `milestones_json`   JSON          NULL,
  `approved_by`       VARCHAR(100)  NULL,
  `approved_at`       DATETIME      NULL,
  `change_request_id` BIGINT        NULL,              -- FK added in 006
  `is_active`         TINYINT(1)    NOT NULL DEFAULT 1,
  `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`        VARCHAR(100)  NOT NULL,
  `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`        VARCHAR(100)  NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_kpi_target_version` (`kpi_id`, `version`),
  KEY `ix_kpi_target_cr` (`change_request_id`),
  CONSTRAINT `fk_kpi_target_kpi` FOREIGN KEY (`kpi_id`) REFERENCES `kpi` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Data-entry people for a KPI (AD login, not a FK).
CREATE TABLE IF NOT EXISTS `kpi_assignment` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `kpi_id`     BIGINT       NOT NULL,
  `username`   VARCHAR(100) NOT NULL,
  `role`       VARCHAR(10)  NOT NULL DEFAULT 'entry',
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) NOT NULL,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_kpi_assignment` (`kpi_id`, `username`),
  KEY `ix_kpi_assignment_user` (`username`),
  CONSTRAINT `fk_kpi_assignment_kpi` FOREIGN KEY (`kpi_id`) REFERENCES `kpi` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('004', 'kpi_register');
