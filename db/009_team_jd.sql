-- Team JDs: why a team exists, its role in up to nine points, its work points, and the KPIs that measure each of them. This is the master of every team's JD.
CREATE TABLE jd (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id INT UNSIGNED NOT NULL,
  version_no SMALLINT UNSIGNED NULL COMMENT 'Given at approval',
  status_code ENUM('DRAFT','SUBMITTED','APPROVED','SUPERSEDED') NOT NULL DEFAULT 'DRAFT',
  role_en TEXT NULL COMMENT 'Why the team exists, in English',
  role_th TEXT NULL COMMENT 'Why the team exists, in Thai',
  customers_en TEXT NULL COMMENT 'Who receives its work, in English',
  customers_th TEXT NULL COMMENT 'Who receives its work, in Thai',
  not_ours_en TEXT NULL COMMENT 'What is not the job of the team, in English',
  not_ours_th TEXT NULL COMMENT 'What is not the job of the team, in Thai',
  source_doc VARCHAR(160) NULL COMMENT 'File it was imported from',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  submitted_by INT UNSIGNED NULL, submitted_at DATETIME NULL, decided_by INT UNSIGNED NULL, decided_at DATETIME NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT UNSIGNED NULL COMMENT 'Empty = nobody changed it since the import',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  open_key TINYINT GENERATED ALWAYS AS (IF(status_code IN ('DRAFT','SUBMITTED'), 1, NULL)) STORED COMMENT 'One draft at a time',
  approved_key TINYINT GENERATED ALWAYS AS (IF(status_code = 'APPROVED', 1, NULL)) STORED COMMENT 'One approved version at a time',
  UNIQUE KEY uq_jd_version (unit_id, version_no), UNIQUE KEY uq_jd_open (unit_id, open_key), UNIQUE KEY uq_jd_approved (unit_id, approved_key),
  CONSTRAINT fk_jd_unit FOREIGN KEY (unit_id) REFERENCES org_unit (id)
) ENGINE=InnoDB;

CREATE TABLE jd_role_item (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jd_id INT UNSIGNED NOT NULL,
  item_no TINYINT UNSIGNED NOT NULL COMMENT '1 = R1',
  text_en TEXT NULL,
  text_th TEXT NULL,
  UNIQUE KEY uq_role_item (jd_id, item_no),
  CONSTRAINT fk_role_item_jd FOREIGN KEY (jd_id) REFERENCES jd (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE jd_duty (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jd_id INT UNSIGNED NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL,
  name_en VARCHAR(300) NULL,
  name_th VARCHAR(300) NULL,
  description_en TEXT NULL COMMENT 'What the work is, in English',
  description_th TEXT NULL COMMENT 'What the work is, in Thai',
  delivers_en TEXT NULL COMMENT 'What is handed over and to whom, in English',
  delivers_th TEXT NULL COMMENT 'What is handed over and to whom, in Thai',
  frequency_en VARCHAR(500) NULL COMMENT 'How often, in English',
  frequency_th VARCHAR(500) NULL COMMENT 'How often, in Thai',
  note_en TEXT NULL COMMENT 'Remarks, such as why no KPI is needed, in English',
  note_th TEXT NULL COMMENT 'Remarks, such as why no KPI is needed, in Thai',
  is_suggested TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = suggested by a reviewer, not confirmed by the team yet',
  UNIQUE KEY uq_duty (jd_id, sort_order),
  CONSTRAINT fk_duty_jd FOREIGN KEY (jd_id) REFERENCES jd (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE jd_duty_role (
  duty_id INT UNSIGNED NOT NULL,
  role_item_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (duty_id, role_item_id),
  CONSTRAINT fk_duty_role_duty FOREIGN KEY (duty_id) REFERENCES jd_duty (id) ON DELETE CASCADE,
  CONSTRAINT fk_duty_role_item FOREIGN KEY (role_item_id) REFERENCES jd_role_item (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE jd_duty_kpi (
  duty_id INT UNSIGNED NOT NULL,
  library_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (duty_id, library_id), KEY ix_duty_kpi_library (library_id),
  CONSTRAINT fk_duty_kpi_duty FOREIGN KEY (duty_id) REFERENCES jd_duty (id) ON DELETE CASCADE,
  CONSTRAINT fk_duty_kpi_library FOREIGN KEY (library_id) REFERENCES kpi_library (id)
) ENGINE=InnoDB;
