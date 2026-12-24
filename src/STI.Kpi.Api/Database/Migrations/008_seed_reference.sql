-- =====================================================================
-- 008_seed_reference.sql    (DRAFT for review)
-- Minimum reference data: cycle 2027 and its default scoring rule.
-- Idempotent: safe to run twice.
--
-- Deliberately NOT seeded (still open in the TDD / not confirmed):
--   * periods: need the fiscal year and the 5th-working-day holiday calendar
--   * strategies G, S1-S4 and org units: the only names available are the
--     prototype's SAMPLE data ("examples only, not STI's real figures")
--   * local_user: passwords are never stored in a migration
--   * base_kpi: one-off import from the 2026 inventory workbook
-- =====================================================================

INSERT INTO `cycle` (`year`, `status`, `created_by`)
SELECT 2027, 'setting', 'migration' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `cycle` WHERE `year` = 2027);

-- Defaults from the TDD: green >= 100, amber >= 90, cap 120,
-- bands 110/100/90/80 -> score 5/4/3/2 (below 80 -> 1).
-- layer_split_json: Base-weight range (%) per level. Supervisor is "~70%" in
-- the framework, stored as 70-70 until the tolerance is agreed. The division
-- and team ranges are not set yet, so they are absent and no warning shows.
INSERT INTO `scoring_rule`
  (`cycle_id`, `green_min`, `amber_min`, `cap`, `bands_json`, `layer_split_json`, `created_by`)
SELECT c.`id`, 100.00, 90.00, 120.00,
  '[{"minAchievement":110,"score":5},{"minAchievement":100,"score":4},{"minAchievement":90,"score":3},{"minAchievement":80,"score":2}]',
  '{"manager":{"baseMin":50,"baseMax":60},"supervisor":{"baseMin":70,"baseMax":70},"operator":{"baseMin":80,"baseMax":90}}',
  'migration'
FROM `cycle` c
WHERE c.`year` = 2027
  AND NOT EXISTS (SELECT 1 FROM `scoring_rule` s WHERE s.`cycle_id` = c.`id`);

INSERT IGNORE INTO `schema_migration` (`version`, `name`) VALUES ('008', 'seed_reference');
