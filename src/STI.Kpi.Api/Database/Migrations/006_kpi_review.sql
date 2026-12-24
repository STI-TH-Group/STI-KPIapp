-- =====================================================================
-- 006_kpi_review.sql    (DRAFT for review)
-- Reviews: review, review_action, change_request, year_end_decision, and the
-- deferred foreign key kpi_target.change_request_id -> change_request.
-- Depends on 003, 004, 005. Needed from Phase 2 (Apr-Jun 2027); safe to
-- create earlier.
-- =====================================================================

-- One per team per quarter or year.
CREATE TABLE IF NOT EXISTS `review` (
  `id`                 BIGINT       NOT NULL AUTO_INCREMENT,
  `org_unit_id`        BIGINT       NOT NULL,
  `period_id`          BIGINT       NOT NULL,        -- a quarter or year period
  `stage`              VARCHAR(10)  NOT NULL DEFAULT 'draft',   -- draft | sent | signed
  `highlights`         TEXT         NULL,
  `issues`             TEXT         NULL,
  `attendees`          TEXT         NULL,
  `owner_signed_by`    VARCHAR(100) NULL,
  `owner_signed_at`    DATETIME     NULL,
  `reviewer_signed_by` VARCHAR(100) NULL,
  `reviewer_signed_at` DATETIME     NULL,
  `exec_signed_by`     VARCHAR(100) NULL,
  `exec_signed_at`     DATETIME     NULL,
  `is_active`          TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`         VARCHAR(100) NOT NULL,
  `updated_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`         VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_review` (`org_unit_id`, `period_id`),
  KEY `ix_review_period` (`period_id`),
  CONSTRAINT `fk_review_unit`   FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit` (`id`),
  CONSTRAINT `fk_review_period` FOREIGN KEY (`period_id`)   REFERENCES `period`   (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Open actions carry forward to the next quarter (status = carried).
CREATE TABLE IF NOT EXISTS `review_action` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `review_id`  BIGINT       NOT NULL,
  `action`     TEXT         NOT NULL,
  `owner_name` VARCHAR(100) NULL,
  `due_on`     DATE         NULL,
  `status`     VARCHAR(10)  NOT NULL DEFAULT 'open',   -- open | done | carried
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) NOT NULL,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  KEY `ix_review_action_review` (`review_id`),
  CONSTRAINT `fk_review_action_review` FOREIGN KEY (`review_id`) REFERENCES `review` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- A target change, approved at a quarterly review.
CREATE TABLE IF NOT EXISTS `change_request` (
  `id`                   BIGINT        NOT NULL AUTO_INCREMENT,
  `kpi_id`               BIGINT        NOT NULL,
  `from_target`          DECIMAL(18,4) NULL,
  `to_target`            DECIMAL(18,4) NULL,
  `reason`               TEXT          NULL,
  `status`               VARCHAR(10)   NOT NULL DEFAULT 'pending',  -- pending | approved | rejected (to confirm)
  `decided_in_review_id` BIGINT        NULL,
  `is_active`            TINYINT(1)    NOT NULL DEFAULT 1,
  `created_at`           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`           VARCHAR(100)  NOT NULL,
  `updated_at`           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`           VARCHAR(100)  NULL,
  PRIMARY KEY (`id`),
  KEY `ix_change_request_kpi`    (`kpi_id`),
  KEY `ix_change_request_review` (`decided_in_review_id`),
  CONSTRAINT `fk_change_request_kpi`    FOREIGN KEY (`kpi_id`)               REFERENCES `kpi`    (`id`),
  CONSTRAINT `fk_change_request_review` FOREIGN KEY (`decided_in_review_id`) REFERENCES `review` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Carry-forward decision into the next cycle.
-- Base KPIs default to 'keep' (applied by the API, not stored until decided).
CREATE TABLE IF NOT EXISTS `year_end_decision` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `kpi_id`     BIGINT       NOT NULL,
  `cycle_id`   BIGINT       NOT NULL,
  `decision`   VARCHAR(10)  NOT NULL,                -- keep | change | retire
  `note`       TEXT         NULL,
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) NOT NULL,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_year_end_decision` (`kpi_id`, `cycle_id`),
  KEY `ix_year_end_decision_cycle` (`cycle_id`),
  CONSTRAINT `fk_year_end_kpi`   FOREIGN KEY (`kpi_id`)   REFERENCES `kpi`   (`id`),
  CONSTRAINT `fk_year_end_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycle` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Deferred from 004: change_request did not exist yet. MySQL 5.7 has no
-- "ADD CONSTRAINT IF NOT EXISTS", so guard it through information_schema.
SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_target'
    AND CONSTRAINT_NAME = 'fk_kpi_target_cr' AND CONSTRAINT_TYPE = 'FOREIGN KEY');
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE `kpi_target` ADD CONSTRAINT `fk_kpi_target_cr` FOREIGN KEY (`change_request_id`) REFERENCES `change_request` (`id`)',
  'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('006', 'kpi_review');
