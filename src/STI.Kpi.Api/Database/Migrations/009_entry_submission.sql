-- =====================================================================
-- 009_entry_submission.sql
-- 1) entry_submission: which unit has sent which month. The TDD has the
--    "sent / overdue" state on the board but no table for it, and it cannot be
--    derived from kpi_actual (a saved draft looks the same as a sent result).
-- 2) base_kpi.detail_json: the inventory fields the Goal + base page shows
--    (English name, target text, how measured, links, observation).
-- Works on MySQL 5.7 and 8. Idempotent.
-- =====================================================================
CREATE TABLE IF NOT EXISTS `entry_submission` (
  `id`           BIGINT       NOT NULL AUTO_INCREMENT,
  `org_unit_id`  BIGINT       NOT NULL,
  `period_id`    BIGINT       NOT NULL,
  `submitted_by` VARCHAR(100) NOT NULL,
  `submitted_at` DATETIME     NOT NULL,
  `is_active`    TINYINT(1)   NOT NULL DEFAULT 1,      -- 0 = reopened by an admin
  `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`   VARCHAR(100) NOT NULL,
  `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`   VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_entry_submission` (`org_unit_id`, `period_id`),
  KEY `ix_entry_submission_period` (`period_id`),
  CONSTRAINT `fk_entry_submission_unit`   FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit` (`id`),
  CONSTRAINT `fk_entry_submission_period` FOREIGN KEY (`period_id`)   REFERENCES `period`   (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'base_kpi' AND COLUMN_NAME = 'detail_json');
SET @sql := IF(@has = 0, 'ALTER TABLE `base_kpi` ADD COLUMN `detail_json` JSON NULL AFTER `decision`', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('009', 'entry_submission');
