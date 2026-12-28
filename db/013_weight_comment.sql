-- The weights of a month now total 100 (decision of 28 December 2026).
ALTER TABLE kpi_list_item MODIFY weight DECIMAL(8,2) NULL COMMENT 'Share of the month, in %. All KPIs of a month total 100';
