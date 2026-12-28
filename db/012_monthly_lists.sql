-- The KPIs a team uses in each month of a year, with target and weight. A list is written, approved and numbered as a whole.
CREATE TABLE kpi_register (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id INT UNSIGNED NOT NULL COMMENT 'Team or department the list belongs to',
  year_no SMALLINT UNSIGNED NOT NULL COMMENT 'Calendar year of the twelve months',
  created_by INT UNSIGNED NULL COMMENT 'Empty = the import',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_register (unit_id, year_no),
  CONSTRAINT fk_register_unit FOREIGN KEY (unit_id) REFERENCES org_unit (id)
) ENGINE=InnoDB;

-- An approved row never changes; a change is a new row.
CREATE TABLE kpi_list (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  register_id INT UNSIGNED NOT NULL COMMENT 'Team and year',
  version_no SMALLINT UNSIGNED NULL COMMENT 'Given at approval',
  status_code ENUM('DRAFT','SUBMITTED','APPROVED','SUPERSEDED') NOT NULL DEFAULT 'DRAFT' COMMENT 'Draft, submitted, approved or superseded',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  submitted_by INT UNSIGNED NULL COMMENT 'Who submitted it',
  submitted_at DATETIME NULL COMMENT 'When it was submitted',
  decided_by INT UNSIGNED NULL COMMENT 'Who approved it',
  decided_at DATETIME NULL COMMENT 'When it was approved',
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT UNSIGNED NULL COMMENT 'Empty = nobody changed it since the import',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  open_key TINYINT GENERATED ALWAYS AS (IF(status_code IN ('DRAFT','SUBMITTED'), 1, NULL)) STORED COMMENT 'One draft at a time',
  approved_key TINYINT GENERATED ALWAYS AS (IF(status_code = 'APPROVED', 1, NULL)) STORED COMMENT 'One approved version at a time',
  UNIQUE KEY uq_list_version (register_id, version_no), UNIQUE KEY uq_list_open (register_id, open_key), UNIQUE KEY uq_list_approved (register_id, approved_key),
  CONSTRAINT fk_list_register FOREIGN KEY (register_id) REFERENCES kpi_register (id)
) ENGINE=InnoDB;

CREATE TABLE kpi_list_item (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  list_id INT UNSIGNED NOT NULL COMMENT 'Version of the list',
  month_no TINYINT UNSIGNED NOT NULL COMMENT '1 to 12',
  library_id INT UNSIGNED NOT NULL COMMENT 'The KPI',
  definition_id INT UNSIGNED NULL COMMENT 'The approved version of the KPI used in this month. Empty = the KPI was not approved yet. A later version changes nothing here',
  needs_check TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = copied with a new unit, formula or direction, so the team confirms the target',
  target_type ENUM('NUMBER','REPORT') NULL COMMENT 'A number, or a report while the baseline is collected',
  target_value DECIMAL(18,4) NULL COMMENT 'The number to reach. For a range, the lowest value',
  target_max DECIMAL(18,4) NULL COMMENT 'Range only: the highest value',
  report_text VARCHAR(300) NULL COMMENT 'Which report the team delivers',
  weight DECIMAL(8,2) NULL COMMENT 'Compared with the other KPIs of the month; the total need not be 100',
  owner_title VARCHAR(200) NULL COMMENT 'Position that answers for the result, not a name',
  baseline VARCHAR(500) NULL COMMENT 'Where the team starts from, and the period',
  note VARCHAR(2000) NULL COMMENT 'Remark, or the wording of the imported file',
  UNIQUE KEY uq_list_item (list_id, month_no, library_id), KEY ix_item_library (library_id),
  CONSTRAINT ck_item_month CHECK (month_no BETWEEN 1 AND 12),
  CONSTRAINT fk_item_list FOREIGN KEY (list_id) REFERENCES kpi_list (id),
  CONSTRAINT fk_item_library FOREIGN KEY (library_id) REFERENCES kpi_library (id),
  CONSTRAINT fk_item_definition FOREIGN KEY (definition_id) REFERENCES kpi_definition (id)
) ENGINE=InnoDB;

ALTER TABLE approval_log MODIFY kind_code ENUM('LIBRARY','JD','LIST') NOT NULL, MODIFY record_id INT UNSIGNED NOT NULL COMMENT 'The version it is about: a row of kpi_definition, jd or kpi_list';
