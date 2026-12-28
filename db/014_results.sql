-- Monthly results. The management of a team enters the figures; another person of the approver group confirms the month.
CREATE TABLE kpi_month (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id INT UNSIGNED NOT NULL,
  year_no SMALLINT UNSIGNED NOT NULL COMMENT 'Calendar year',
  month_no TINYINT UNSIGNED NOT NULL COMMENT '1 to 12',
  list_id INT UNSIGNED NOT NULL COMMENT 'The approved version of the monthly list the results belong to',
  status_code ENUM('OPEN','SUBMITTED','CLOSED') NOT NULL DEFAULT 'OPEN' COMMENT 'Open for figures, waiting to be confirmed, or closed',
  score DECIMAL(6,2) NULL COMMENT 'Points weighed over the KPIs that were due, kept when the month is closed. 100 = every KPI passed',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  submitted_by INT UNSIGNED NULL COMMENT 'Who submitted the results',
  submitted_at DATETIME NULL COMMENT 'When they were submitted',
  decided_by INT UNSIGNED NULL COMMENT 'Who confirmed, returned or reopened the month last',
  decided_at DATETIME NULL COMMENT 'When that was',
  comment VARCHAR(500) NULL COMMENT 'Why it was returned or reopened',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_month (unit_id, year_no, month_no),
  CONSTRAINT ck_month_no CHECK (month_no BETWEEN 1 AND 12),
  CONSTRAINT fk_month_unit FOREIGN KEY (unit_id) REFERENCES org_unit (id),
  CONSTRAINT fk_month_list FOREIGN KEY (list_id) REFERENCES kpi_list (id)
) ENGINE=InnoDB;

-- Rows are only added. The newest row of a KPI counts; the others show how it developed.
CREATE TABLE kpi_result (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  month_id INT UNSIGNED NOT NULL COMMENT 'Team and month',
  library_id INT UNSIGNED NOT NULL COMMENT 'The KPI',
  value DECIMAL(18,4) NULL COMMENT 'The figure reached. For a report: the baseline figure, if there is one',
  is_delivered TINYINT(1) NULL COMMENT 'Report only: 1 = delivered on time, 0 = late or missing',
  comment VARCHAR(1000) NULL COMMENT 'Explanation. Required below Pass',
  evidence VARCHAR(500) NULL COMMENT 'Document number or link',
  entered_by INT UNSIGNED NOT NULL COMMENT 'Who entered it',
  entered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'When it was entered',
  KEY ix_result_month (month_id, library_id, id),
  CONSTRAINT fk_result_month FOREIGN KEY (month_id) REFERENCES kpi_month (id),
  CONSTRAINT fk_result_library FOREIGN KEY (library_id) REFERENCES kpi_library (id),
  CONSTRAINT fk_result_user FOREIGN KEY (entered_by) REFERENCES app_user (id)
) ENGINE=InnoDB;

-- Kept when a month is closed, so a later change of the rules can't rewrite it.
CREATE TABLE kpi_month_score (
  month_id INT UNSIGNED NOT NULL COMMENT 'Team and month',
  library_id INT UNSIGNED NOT NULL COMMENT 'The KPI',
  result_id INT UNSIGNED NOT NULL COMMENT 'The result that counted',
  achievement DECIMAL(12,2) NULL COMMENT 'Result against target in percent. Empty where the KPI has no percentage',
  level_code ENUM('FAIL','PARTIAL','PASS','BEYOND') NOT NULL COMMENT 'One of the four levels',
  points SMALLINT UNSIGNED NOT NULL COMMENT 'Points of the level',
  weight DECIMAL(8,2) NOT NULL COMMENT 'Weight in the approved list',
  PRIMARY KEY (month_id, library_id),
  CONSTRAINT fk_score_month FOREIGN KEY (month_id) REFERENCES kpi_month (id),
  CONSTRAINT fk_score_result FOREIGN KEY (result_id) REFERENCES kpi_result (id)
) ENGINE=InnoDB;
