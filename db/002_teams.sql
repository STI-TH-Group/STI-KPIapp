-- Teams (departments, sections, sub-sections) with the unit above them and their members, and the groups that approve their KPI lists.
CREATE TABLE org_revision (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  revision_no SMALLINT UNSIGNED NOT NULL,
  source_doc VARCHAR(120) NULL,
  effective_from DATE NOT NULL,
  status_code ENUM('DRAFT','APPROVED','SUPERSEDED') NOT NULL,
  approved_by INT UNSIGNED NULL,
  approved_at DATETIME NULL,
  approved_key TINYINT GENERATED ALWAYS AS (IF(status_code = 'APPROVED', 1, NULL)) STORED COMMENT 'Makes a second approved revision impossible',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_revision_no (revision_no), UNIQUE KEY uq_revision_approved (approved_key),
  CONSTRAINT fk_revision_approver FOREIGN KEY (approved_by) REFERENCES app_user (id)
) ENGINE=InnoDB;

CREATE TABLE org_unit (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL COMMENT 'Never changes, also when the unit is renamed or moved',
  name_en VARCHAR(120) NOT NULL,
  name_th VARCHAR(120) NOT NULL,
  has_register TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = keeps its own KPI list and has members',
  closed_on DATE NULL COMMENT 'Closed from this date. Units are never deleted',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_unit_code (code)
) ENGINE=InnoDB;

CREATE TABLE approver_group (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name_en VARCHAR(120) NOT NULL,
  name_th VARCHAR(120) NOT NULL,
  is_management TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = also approves the Goal KPIs. One group only',
  archived_at DATETIME NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  management_key TINYINT GENERATED ALWAYS AS (IF(is_management = 1, 1, NULL)) STORED COMMENT 'Makes a second Management group impossible',
  name_key VARCHAR(120) GENERATED ALWAYS AS (IF(archived_at IS NULL, name_en, NULL)) STORED COMMENT 'A name can be used again after its group was removed',
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_approver_management (management_key), UNIQUE KEY uq_approver_name (name_key)
) ENGINE=InnoDB;

CREATE TABLE org_placement (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  revision_id INT UNSIGNED NOT NULL,
  unit_id INT UNSIGNED NOT NULL,
  parent_unit_id INT UNSIGNED NULL COMMENT 'Empty only for the company',
  kind_code ENUM('COMPANY','DEPARTMENT','SECTION','SUB_SECTION','WORK_GROUP') NOT NULL COMMENT 'A label; the depth is free',
  approver_group_id INT UNSIGNED NULL COMMENT 'Approves the KPI list. Empty only for a unit without a list',
  is_staff TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Staff function, drawn to the side',
  head_title VARCHAR(120) NULL COMMENT 'A job title, never a name',
  headcount DECIMAL(5,1) NULL COMMENT 'Halves are allowed: one person can be shared',
  note VARCHAR(255) NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_placement_unit (revision_id, unit_id), KEY ix_placement_parent (revision_id, parent_unit_id),
  CONSTRAINT fk_placement_revision FOREIGN KEY (revision_id) REFERENCES org_revision (id),
  CONSTRAINT fk_placement_unit FOREIGN KEY (unit_id) REFERENCES org_unit (id),
  CONSTRAINT fk_placement_parent FOREIGN KEY (parent_unit_id) REFERENCES org_unit (id),
  CONSTRAINT fk_placement_approver FOREIGN KEY (approver_group_id) REFERENCES approver_group (id)
) ENGINE=InnoDB;

CREATE TABLE team_member (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  added_by INT UNSIGNED NULL,
  added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  removed_by INT UNSIGNED NULL,
  removed_at DATETIME NULL COMMENT 'Empty = member now. Rows are kept, for history',
  member_key TINYINT GENERATED ALWAYS AS (IF(removed_at IS NULL, 1, NULL)) STORED COMMENT 'A person is in a team once at a time',
  UNIQUE KEY uq_member_now (unit_id, user_id, member_key), KEY ix_member_user (user_id, member_key),
  CONSTRAINT fk_member_unit FOREIGN KEY (unit_id) REFERENCES org_unit (id),
  CONSTRAINT fk_member_user FOREIGN KEY (user_id) REFERENCES app_user (id)
) ENGINE=InnoDB;

CREATE TABLE approver_member (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  added_by INT UNSIGNED NULL,
  added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  removed_by INT UNSIGNED NULL,
  removed_at DATETIME NULL COMMENT 'Empty = member now. Rows are kept, for history',
  member_key TINYINT GENERATED ALWAYS AS (IF(removed_at IS NULL, 1, NULL)) STORED COMMENT 'A person is in a group once at a time',
  UNIQUE KEY uq_member_now (group_id, user_id, member_key), KEY ix_member_user (user_id, member_key),
  CONSTRAINT fk_approver_member_group FOREIGN KEY (group_id) REFERENCES approver_group (id),
  CONSTRAINT fk_approver_member_user FOREIGN KEY (user_id) REFERENCES app_user (id)
) ENGINE=InnoDB;
