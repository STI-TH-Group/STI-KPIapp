-- Vision, mission and core values, word for word from the document management approved. Read only in the app; the import replaces them.
CREATE TABLE company_statement (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind_code ENUM('VISION','MISSION','VALUE') NOT NULL COMMENT 'Vision, mission or core value',
  sort_order SMALLINT UNSIGNED NOT NULL,
  name_en VARCHAR(200) NOT NULL,
  name_th VARCHAR(200) NOT NULL,
  text_en TEXT NULL COMMENT 'The sentence in English. Empty = the approved document has it in Thai only',
  text_th TEXT NOT NULL COMMENT 'The sentence in Thai',
  source_doc VARCHAR(160) NOT NULL COMMENT 'The approved document',
  UNIQUE KEY uq_statement (kind_code, sort_order)
) ENGINE=InnoDB;
