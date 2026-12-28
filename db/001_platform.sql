-- Users, sessions, settings, change log, feedback. The account says whether someone may create Goal and Base KPIs.
-- Which teams they work for, and which lists they approve, is in team_member and approver_member (002).
CREATE TABLE app_user (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(60) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NULL,
  is_admin TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Keeps users, teams and members. Gives no right to edit or approve KPIs',
  edit_goal_kpi TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'May create and revise Goal KPIs',
  edit_base_kpi TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'May create and revise Base KPIs, for the teams the person is in',
  password_hash VARCHAR(255) NULL COMMENT 'NULL = signs in through STI Main only',
  sso_username VARCHAR(120) NULL COMMENT 'STI Main user name, when linked',
  must_change_password TINYINT(1) NOT NULL DEFAULT 1,
  remote_access TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'May sign in from outside STI',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  failed_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_sign_in_at DATETIME NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_username (username), UNIQUE KEY uq_user_email (email), UNIQUE KEY uq_user_sso (sso_username)
) ENGINE=InnoDB;

CREATE TABLE user_session (
  token_hash CHAR(64) PRIMARY KEY COMMENT 'SHA-256 of the cookie; the cookie itself is never stored',
  user_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  KEY ix_session_user (user_id), KEY ix_session_expires (expires_at),
  CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES app_user (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE app_setting (
  setting_key VARCHAR(60) PRIMARY KEY,
  setting_value VARCHAR(500) NOT NULL,
  description VARCHAR(255) NOT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_id INT UNSIGNED NULL,
  action VARCHAR(40) NOT NULL,
  entity VARCHAR(40) NOT NULL,
  entity_id VARCHAR(40) NULL,
  detail JSON NULL,
  ip VARCHAR(45) NULL,
  KEY ix_audit_entity (entity, entity_id), KEY ix_audit_at (at)
) ENGINE=InnoDB;

CREATE TABLE feedback (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL, kind_code ENUM('PROBLEM','DATA','IDEA') NOT NULL,
  message TEXT NOT NULL, page VARCHAR(200) NULL COMMENT 'Address inside the app, such as #teams', app_version VARCHAR(20) NULL,
  done_at DATETIME NULL COMMENT 'Set when dealt with', done_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_feedback_open (done_at),
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES app_user (id),
  CONSTRAINT fk_feedback_done FOREIGN KEY (done_by) REFERENCES app_user (id)
) ENGINE=InnoDB;
