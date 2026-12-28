-- Database and logins of STI K, MySQL 8.4. Used by install.sh, or by the DBA on an existing server:
-- replace the three CHANGE_ME_... passwords first, and never save them back into Git.
CREATE DATABASE IF NOT EXISTS sti_k CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
-- The app reads and writes rows. Only the installer changes tables. The backup only reads.
CREATE USER IF NOT EXISTS 'sti_k_app'@'%';
ALTER USER 'sti_k_app'@'%' IDENTIFIED BY 'CHANGE_ME_APP' REQUIRE SSL;
GRANT SELECT, INSERT, UPDATE, DELETE ON sti_k.* TO 'sti_k_app'@'%';
CREATE USER IF NOT EXISTS 'sti_k_migrate'@'%';
ALTER USER 'sti_k_migrate'@'%' IDENTIFIED BY 'CHANGE_ME_MIGRATE' REQUIRE SSL;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON sti_k.* TO 'sti_k_migrate'@'%';
CREATE USER IF NOT EXISTS 'sti_k_backup'@'%';
ALTER USER 'sti_k_backup'@'%' IDENTIFIED BY 'CHANGE_ME_BACKUP' REQUIRE SSL;
GRANT SELECT ON sti_k.* TO 'sti_k_backup'@'%';
