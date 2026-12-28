-- Every approver group names one primary approver. The other members are delegates: they approve when the primary can't.
ALTER TABLE approver_member
  ADD COLUMN is_primary TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = primary approver, 0 = delegate. Both may approve' AFTER user_id,
  ADD COLUMN primary_key TINYINT GENERATED ALWAYS AS (IF(is_primary = 1 AND removed_at IS NULL, 1, NULL)) STORED COMMENT 'Makes a second primary in a group impossible' AFTER member_key,
  ADD UNIQUE KEY uq_approver_primary (group_id, primary_key);
