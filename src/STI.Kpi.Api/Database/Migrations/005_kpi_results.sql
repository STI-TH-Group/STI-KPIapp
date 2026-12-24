-- =====================================================================
-- 005_kpi_results.sql    (DRAFT for review)
-- Results: kpi_actual, attachment, assessment.
-- Depends on 003 and 004.
--
-- DEVIATION from the TDD: assessment is UNIQUE (kpi_id, period_id, kind),
-- not UNIQUE (kpi_id, period_id). The TDD also says final score = reviewer,
-- else self, else system, which needs up to three rows (one per kind) for the
-- same KPI and period. With the TDD's key only one of them could exist.
-- =====================================================================

-- Monthly (or quarterly) result. RAG and achievement are stored at save time
-- so a later rule change cannot rewrite history.
--   achievement is PERCENT, capped by scoring_rule.cap (103.5 = 103.5 %).
--   rag: green | amber | red
--   source: manual | erp | excel
CREATE TABLE IF NOT EXISTS `kpi_actual` (
  `id`          BIGINT        NOT NULL AUTO_INCREMENT,
  `kpi_id`      BIGINT        NOT NULL,
  `period_id`   BIGINT        NOT NULL,
  `value`       DECIMAL(18,4) NULL,                  -- NULL for pass/fail KPIs
  `is_pass`     TINYINT(1)    NULL,                  -- direction = pass
  `rag`         VARCHAR(10)   NULL,
  `achievement` DECIMAL(9,4)  NULL,
  `comment`     TEXT          NULL,                  -- required for amber/red (rule enforced by the API)
  `source`      VARCHAR(10)   NOT NULL DEFAULT 'manual',
  `entered_by`  VARCHAR(100)  NOT NULL,
  `entered_at`  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `is_active`   TINYINT(1)    NOT NULL DEFAULT 1,
  `created_at`  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`  VARCHAR(100)  NOT NULL,
  `updated_at`  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`  VARCHAR(100)  NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_kpi_actual` (`kpi_id`, `period_id`),
  KEY `ix_kpi_actual_period` (`period_id`),
  CONSTRAINT `fk_kpi_actual_kpi`    FOREIGN KEY (`kpi_id`)    REFERENCES `kpi`    (`id`),
  CONSTRAINT `fk_kpi_actual_period` FOREIGN KEY (`period_id`) REFERENCES `period` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Files live on disk under shared\data\uploads, never in the DB.
-- owner_id points to kpi_actual.id or review.id depending on owner_type, so
-- there is deliberately NO foreign key (as in the TDD).
CREATE TABLE IF NOT EXISTS `attachment` (
  `id`           BIGINT       NOT NULL AUTO_INCREMENT,
  `owner_type`   VARCHAR(10)  NOT NULL,              -- actual | review
  `owner_id`     BIGINT       NOT NULL,
  `file_name`    VARCHAR(255) NOT NULL,
  `stored_path`  VARCHAR(500) NOT NULL,
  `content_type` VARCHAR(100) NULL,
  `size_bytes`   BIGINT       NOT NULL,
  `sha256`       CHAR(64)     NOT NULL,
  `is_active`    TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`   VARCHAR(100) NOT NULL,
  `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by`   VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  KEY `ix_attachment_owner` (`owner_type`, `owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- Final score = reviewer, else self, else system.
CREATE TABLE IF NOT EXISTS `assessment` (
  `id`         BIGINT           NOT NULL AUTO_INCREMENT,
  `kpi_id`     BIGINT           NOT NULL,
  `period_id`  BIGINT           NOT NULL,
  `kind`       VARCHAR(10)      NOT NULL,            -- system | self | reviewer
  `score`      TINYINT UNSIGNED NOT NULL,            -- 1-5
  `comment`    TEXT             NULL,
  `is_active`  TINYINT(1)       NOT NULL DEFAULT 1,
  `created_at` DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100)     NOT NULL,
  `updated_at` DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(100)     NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_assessment` (`kpi_id`, `period_id`, `kind`),
  KEY `ix_assessment_period` (`period_id`),
  CONSTRAINT `fk_assessment_kpi`    FOREIGN KEY (`kpi_id`)    REFERENCES `kpi`    (`id`),
  CONSTRAINT `fk_assessment_period` FOREIGN KEY (`period_id`) REFERENCES `period` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('005', 'kpi_results');
