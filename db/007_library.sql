-- The KPI library: Goals, strategies (with key actions below them), Goal KPIs and Base KPIs, how they are linked, and who is expected to contribute.
CREATE TABLE kpi_library (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL COMMENT 'Never changes',
  type_code ENUM('GOAL','STRATEGY','GOAL_KPI','BASE_KPI') NOT NULL COMMENT 'Never changes, so a KPI is never Base for one team and Goal for another',
  owner_unit_id INT UNSIGNED NULL COMMENT 'The team that keeps a Base KPI. Empty = the Strategy team',
  retired_at DATETIME NULL COMMENT 'Not picked again from this moment. Approved months keep it',
  source_doc VARCHAR(160) NULL COMMENT 'File it was imported from',
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_library_code (code), KEY ix_library_type (type_code, sort_order),
  CONSTRAINT ck_library_owner CHECK ((type_code = 'BASE_KPI') = (owner_unit_id IS NOT NULL)),
  CONSTRAINT fk_library_owner FOREIGN KEY (owner_unit_id) REFERENCES org_unit (id)
) ENGINE=InnoDB;

CREATE TABLE kpi_group (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  name_th VARCHAR(120) NOT NULL,
  strategy_library_id INT UNSIGNED NULL COMMENT 'The Goal or strategy this branch belongs to. Empty = a subject only Base KPIs need',
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_group_code (code),
  CONSTRAINT fk_group_strategy FOREIGN KEY (strategy_library_id) REFERENCES kpi_library (id)
) ENGINE=InnoDB;

-- What an entry says. An approved row never changes; a revision is a new row.
CREATE TABLE kpi_definition (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  library_id INT UNSIGNED NOT NULL,
  version_no SMALLINT UNSIGNED NULL COMMENT 'Given at approval',
  status_code ENUM('DRAFT','SUBMITTED','APPROVED','SUPERSEDED') NOT NULL DEFAULT 'DRAFT',
  name_en VARCHAR(200) NOT NULL,
  name_th VARCHAR(200) NOT NULL,
  kpi_group_id INT UNSIGNED NULL,
  parent_library_id INT UNSIGNED NULL COMMENT 'Strategy: its Goal. Key action: its strategy. KPI: the KPI it supports',
  strategy_library_id INT UNSIGNED NULL COMMENT 'KPIs only: the Goal, strategy or key action it serves. Empty = the one of its parent',
  definition_en TEXT NULL,
  definition_th TEXT NULL,
  formula_en TEXT NULL,
  formula_th TEXT NULL,
  unit VARCHAR(40) NULL COMMENT 'What the result is measured in, such as % or hours',
  direction_code ENUM('HIGHER','LOWER','RANGE') NULL COMMENT 'Which way is better',
  frequency_code ENUM('MONTHLY','QUARTERLY','HALF_YEARLY','YEARLY') NULL,
  goal_figure_code ENUM('COMPANY','TEAM') NULL COMMENT 'Goal KPIs: one company figure, or each team its own',
  data_source_en VARCHAR(500) NULL,
  data_source_th VARCHAR(500) NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  submitted_by INT UNSIGNED NULL,
  submitted_at DATETIME NULL,
  decided_by INT UNSIGNED NULL,
  decided_at DATETIME NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT UNSIGNED NULL COMMENT 'Empty = nobody changed it since the import',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  open_key TINYINT GENERATED ALWAYS AS (IF(status_code IN ('DRAFT','SUBMITTED'), 1, NULL)) STORED COMMENT 'One draft at a time',
  approved_key TINYINT GENERATED ALWAYS AS (IF(status_code = 'APPROVED', 1, NULL)) STORED COMMENT 'One approved version at a time',
  UNIQUE KEY uq_definition_version (library_id, version_no), UNIQUE KEY uq_definition_open (library_id, open_key), UNIQUE KEY uq_definition_approved (library_id, approved_key),
  KEY ix_definition_parent (parent_library_id), KEY ix_definition_strategy (strategy_library_id),
  CONSTRAINT fk_definition_library FOREIGN KEY (library_id) REFERENCES kpi_library (id),
  CONSTRAINT fk_definition_group FOREIGN KEY (kpi_group_id) REFERENCES kpi_group (id),
  CONSTRAINT fk_definition_parent FOREIGN KEY (parent_library_id) REFERENCES kpi_library (id),
  CONSTRAINT fk_definition_strategy FOREIGN KEY (strategy_library_id) REFERENCES kpi_library (id)
) ENGINE=InnoDB;

CREATE TABLE kpi_expected_unit (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  library_id INT UNSIGNED NOT NULL,
  unit_id INT UNSIGNED NOT NULL COMMENT 'Includes the units below it',
  added_by INT UNSIGNED NULL,
  added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_expected (library_id, unit_id), KEY ix_expected_unit (unit_id),
  CONSTRAINT fk_expected_library FOREIGN KEY (library_id) REFERENCES kpi_library (id),
  CONSTRAINT fk_expected_unit FOREIGN KEY (unit_id) REFERENCES org_unit (id)
) ENGINE=InnoDB;
