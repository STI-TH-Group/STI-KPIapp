-- Goal > Strategy > KPI, and nothing in between. Key actions are plain text under their strategy, word for word from the approved document: no code, no version, no KPI link.
CREATE TABLE strategy_action (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  library_id INT UNSIGNED NOT NULL COMMENT 'The strategy it belongs to',
  sort_order SMALLINT UNSIGNED NOT NULL,
  text_en TEXT NOT NULL,
  text_th TEXT NOT NULL,
  tag VARCHAR(20) NULL COMMENT 'GREEN or DIGITAL, as marked in the document',
  UNIQUE KEY uq_strategy_action (library_id, sort_order),
  CONSTRAINT fk_strategy_action FOREIGN KEY (library_id) REFERENCES kpi_library (id)
) ENGINE=InnoDB;
ALTER TABLE kpi_definition
  MODIFY parent_library_id INT UNSIGNED NULL COMMENT 'Strategy: its Goal. KPI: the KPI it supports',
  MODIFY strategy_library_id INT UNSIGNED NULL COMMENT 'KPIs only: the Goal or strategy it serves. Empty = the one of its parent';
