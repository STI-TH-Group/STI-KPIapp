-- Submit, take back, return and approve, for library entries and JDs. The version in force stays until Management approves the next one.
CREATE TABLE approval_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind_code ENUM('LIBRARY','JD') NOT NULL,
  record_id INT UNSIGNED NOT NULL COMMENT 'The version it is about: a row of kpi_definition or jd',
  action_code ENUM('SUBMIT','TAKE_BACK','RETURN','APPROVE') NOT NULL,
  comment TEXT NULL COMMENT 'Why it was changed, or why it was returned',
  user_id INT UNSIGNED NOT NULL,
  at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_approval_record (kind_code, record_id),
  CONSTRAINT fk_approval_user FOREIGN KEY (user_id) REFERENCES app_user (id)
) ENGINE=InnoDB;
