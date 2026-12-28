-- Who heads or supervises a unit on the org chart. Only for display: it gives no account and no rights.
CREATE TABLE unit_person (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id INT UNSIGNED NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  title VARCHAR(120) NULL COMMENT 'Position on the source document',
  source_doc VARCHAR(160) NOT NULL COMMENT 'Where the name comes from',
  check_note VARCHAR(255) NULL COMMENT 'What is still to confirm. Shown to administrators only',
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_unit_person (unit_id, full_name),
  CONSTRAINT fk_person_unit FOREIGN KEY (unit_id) REFERENCES org_unit (id)
) ENGINE=InnoDB;
