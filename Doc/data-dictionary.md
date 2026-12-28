# Data dictionary

Generated from the database by `npm run docs:dictionary`. Don't edit: change `db/` or `src/dictionary.js`.

- [org_revision](#org_revision): Revisions of the team tree. One is approved at a time.
- [org_unit](#org_unit): Company, departments, sections and teams. The lasting identity of a unit.
- [org_placement](#org_placement): Where a unit stands in a revision of the tree.
- [unit_person](#unit_person): Who heads or supervises a unit on the org chart. Gives no account and no rights.
- [team_member](#team_member): Who is, and was, in a team.
- [approver_group](#approver_group): Groups that approve KPI lists. The profile of each team names one.
- [approver_member](#approver_member): Who is, and was, in an approver group.
- [kpi_library](#kpi_library): Goals, strategies, Goal KPIs and Base KPIs. The lasting identity of an entry.
- [kpi_definition](#kpi_definition): What an entry says, one row for each version.
- [kpi_group](#kpi_group): Branches and subjects KPIs are grouped by.
- [kpi_expected_unit](#kpi_expected_unit): Units expected to work on a KPI. Only for suggestions.
- [jd](#jd): The job description of a team, one row for each version.
- [jd_role_item](#jd_role_item): The role of a team in points, R1 to R4.
- [jd_duty](#jd_duty): The work points of a team. They are the reason for its Base KPIs.
- [jd_duty_role](#jd_duty_role): Which role items a work point belongs to.
- [jd_duty_kpi](#jd_duty_kpi): Which KPIs measure a work point.
- [kpi_register](#kpi_register): A team and a year: the lasting record of its monthly list.
- [kpi_list](#kpi_list): Versions of a monthly list. One approved and at most one open version per team and year.
- [kpi_list_item](#kpi_list_item): A KPI on one month of a list, with its target and weight. The weights of a month total 100 before the list can be submitted.
- [kpi_month](#kpi_month): The results of a team in one month: open, submitted or closed.
- [kpi_result](#kpi_result): Every figure entered for a KPI. The newest counts.
- [kpi_month_score](#kpi_month_score): Level and points of each KPI, kept when the month is closed.
- [approval_log](#approval_log): Every submit, take back, return and approval of a version.
- [strategy_action](#strategy_action): Key actions of a strategy, as text from the approved document.
- [company_statement](#company_statement): Vision, mission and core values, word for word from the approved document.
- [app_user](#app_user): People who can sign in.
- [user_session](#user_session): Open sign-ins.
- [app_setting](#app_setting): Settings changed in the app.
- [audit_log](#audit_log): Who changed what, and when.
- [feedback](#feedback): Comments from the Feedback button.
- [schema_migration](#schema_migration): Database scripts already applied.

## org_revision

Revisions of the team tree. One is approved at a time.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `revision_no` | smallint unsigned | yes | unique | Number |
| `source_doc` | varchar(120) |  |  | Document it follows |
| `effective_from` | date | yes |  | In force from |
| `status_code` | enum(DRAFT, APPROVED, SUPERSEDED) | yes |  | Draft, approved or superseded |
| `approved_by` | int unsigned |  | → app_user | Who approved it |
| `approved_at` | datetime |  |  | When it was approved |
| `approved_key` | tinyint |  | unique | Makes a second approved revision impossible |
| `created_at` | datetime | yes |  | When it was added |

## org_unit

Company, departments, sections and teams. The lasting identity of a unit.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `code` | varchar(20) | yes | unique | Short code. Never changes, also when the unit is renamed or moved |
| `name_en` | varchar(120) | yes |  | Name in English |
| `name_th` | varchar(120) | yes |  | Name in Thai |
| `has_register` | tinyint(1) | yes |  | 1 = keeps its own KPI list and has members |
| `closed_on` | date |  |  | Closed from this date. Units are never deleted |
| `version` | int unsigned | yes |  | Counts changes; stops two people overwriting each other |
| `created_by` | int unsigned |  |  | User who added it |
| `created_at` | datetime | yes |  | When it was added |
| `updated_by` | int unsigned |  |  | User who last changed it |
| `updated_at` | datetime | yes |  | When it was last changed |

## org_placement

Where a unit stands in a revision of the tree.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `revision_id` | int unsigned | yes | → org_revision | Revision |
| `unit_id` | int unsigned | yes | → org_unit | Unit |
| `parent_unit_id` | int unsigned |  | → org_unit | Unit above. Empty only for the company |
| `kind_code` | enum(COMPANY, DEPARTMENT, SECTION, SUB_SECTION, WORK_GROUP) | yes |  | Level. A label; the depth is free |
| `approver_group_id` | int unsigned |  | → approver_group | Approves the KPI list. Empty only for a unit without a list |
| `is_staff` | tinyint(1) | yes |  | Staff function, drawn to the side |
| `head_title` | varchar(120) |  |  | Who heads it. A job title, never a name |
| `headcount` | decimal(5, 1) |  |  | People. Halves are allowed: one person can be shared |
| `note` | varchar(255) |  |  | Free text |
| `sort_order` | smallint unsigned | yes |  | Order among its neighbours |

## unit_person

Who heads or supervises a unit on the org chart. Gives no account and no rights.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `unit_id` | int unsigned | yes | → org_unit | Unit |
| `full_name` | varchar(120) | yes |  | Name |
| `title` | varchar(120) |  |  | Position on the source document |
| `is_head` | tinyint(1) | yes |  | Shown in the box on the org chart. 1 = heads the unit |
| `source_doc` | varchar(160) | yes |  | Where the name comes from |
| `check_note` | varchar(255) |  |  | What is still to confirm. Shown to administrators only |
| `sort_order` | smallint unsigned | yes |  | Order among its neighbours |

## team_member

Who is, and was, in a team.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `unit_id` | int unsigned | yes | → org_unit | Unit |
| `user_id` | int unsigned | yes | → app_user | User |
| `added_by` | int unsigned |  |  | Administrator who added the person |
| `added_at` | datetime | yes |  | From |
| `removed_by` | int unsigned |  |  | Administrator who removed the person |
| `removed_at` | datetime |  |  | Until. Empty = member now. Rows are kept, for history |
| `member_key` | tinyint |  |  | A person is in a team once at a time |

## approver_group

Groups that approve KPI lists. The profile of each team names one.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `name_en` | varchar(120) | yes |  | Name in English |
| `name_th` | varchar(120) | yes |  | Name in Thai |
| `is_management` | tinyint(1) | yes |  | 1 = also approves the Goal KPIs. One group only |
| `archived_at` | datetime |  |  | When it was removed. Empty = in use |
| `version` | int unsigned | yes |  | Counts changes; stops two people overwriting each other |
| `management_key` | tinyint |  | unique | Makes a second Management group impossible |
| `name_key` | varchar(120) |  | unique | A name can be used again after its group was removed |
| `created_by` | int unsigned |  |  | User who added it |
| `created_at` | datetime | yes |  | When it was added |
| `updated_by` | int unsigned |  |  | User who last changed it |
| `updated_at` | datetime | yes |  | When it was last changed |

## approver_member

Who is, and was, in an approver group.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `group_id` | int unsigned | yes | → approver_group | Approver group |
| `user_id` | int unsigned | yes | → app_user | User |
| `is_primary` | tinyint(1) | yes |  | Primary approver or delegate. 1 = primary approver, 0 = delegate. Both may approve |
| `added_by` | int unsigned |  |  | Administrator who added the person |
| `added_at` | datetime | yes |  | From |
| `removed_by` | int unsigned |  |  | Administrator who removed the person |
| `removed_at` | datetime |  |  | Until. Empty = member now. Rows are kept, for history |
| `member_key` | tinyint |  |  | A person is in a group once at a time |
| `primary_key` | tinyint |  |  | Makes a second primary in a group impossible |

## kpi_library

Goals, strategies, Goal KPIs and Base KPIs. The lasting identity of an entry.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `code` | varchar(20) | yes | unique | Short code. Never changes |
| `type_code` | enum(GOAL, STRATEGY, GOAL_KPI, BASE_KPI) | yes |  | Goal, strategy, Goal KPI or Base KPI. Never changes, so a KPI is never Base for one team and Goal for another |
| `owner_unit_id` | int unsigned |  | → org_unit | The team that keeps a Base KPI. Empty = the Strategy team |
| `retired_at` | datetime |  |  | Not picked again from this moment. Approved months keep it |
| `source_doc` | varchar(160) |  |  | File it was imported from |
| `sort_order` | smallint unsigned | yes |  | Order among its neighbours |
| `created_by` | int unsigned |  |  | User who added it |
| `created_at` | datetime | yes |  | When it was added |

## kpi_definition

What an entry says, one row for each version.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `library_id` | int unsigned | yes | → kpi_library | Entry it describes |
| `version_no` | smallint unsigned |  |  | Version number. Given at approval |
| `status_code` | enum(DRAFT, SUBMITTED, APPROVED, SUPERSEDED) | yes |  | Draft, submitted, approved or superseded |
| `name_en` | varchar(200) | yes |  | Name in English |
| `name_th` | varchar(200) | yes |  | Name in Thai |
| `kpi_group_id` | int unsigned |  | → kpi_group | KPI group |
| `parent_library_id` | int unsigned |  | → kpi_library | Strategy: its Goal. KPI: the KPI it supports |
| `strategy_library_id` | int unsigned |  | → kpi_library | KPIs only: the Goal or strategy it serves. Empty = the one of its parent |
| `definition_en` | text |  |  | What it means, in English |
| `definition_th` | text |  |  | What it means, in Thai |
| `formula_en` | text |  |  | How it is calculated, in English |
| `formula_th` | text |  |  | How it is calculated, in Thai |
| `unit` | varchar(40) |  |  | What the result is measured in, such as % or hours |
| `direction_code` | enum(HIGHER, LOWER, RANGE) |  |  | Which way is better |
| `frequency_code` | enum(MONTHLY, QUARTERLY, HALF_YEARLY, YEARLY) |  |  | How often it is measured |
| `goal_figure_code` | enum(COMPANY, TEAM) |  |  | Goal KPIs: one company figure, or each team its own |
| `data_source_en` | varchar(500) |  |  | Where the figures come from, in English |
| `data_source_th` | varchar(500) |  |  | Where the figures come from, in Thai |
| `version` | int unsigned | yes |  | Counts changes; stops two people overwriting each other |
| `submitted_by` | int unsigned |  |  | Who submitted it |
| `submitted_at` | datetime |  |  | When it was submitted |
| `decided_by` | int unsigned |  |  | Who approved it |
| `decided_at` | datetime |  |  | When it was approved |
| `created_by` | int unsigned |  |  | User who added it |
| `created_at` | datetime | yes |  | When it was added |
| `updated_by` | int unsigned |  |  | User who last changed it. Empty = nobody changed it since the import |
| `updated_at` | datetime | yes |  | When it was last changed |
| `open_key` | tinyint |  |  | One draft at a time |
| `approved_key` | tinyint |  |  | One approved version at a time |

## kpi_group

Branches and subjects KPIs are grouped by.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `code` | varchar(20) | yes | unique | Short code |
| `name_en` | varchar(120) | yes |  | Name in English |
| `name_th` | varchar(120) | yes |  | Name in Thai |
| `strategy_library_id` | int unsigned |  | → kpi_library | The Goal or strategy this branch belongs to. Empty = a subject only Base KPIs need |
| `sort_order` | smallint unsigned | yes |  | Order among its neighbours |

## kpi_expected_unit

Units expected to work on a KPI. Only for suggestions.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `library_id` | int unsigned | yes | → kpi_library | KPI |
| `unit_id` | int unsigned | yes | → org_unit | Unit. Includes the units below it |
| `added_by` | int unsigned |  |  | Who named the unit. Empty = the import |
| `added_at` | datetime | yes |  | When it was named |

## jd

The job description of a team, one row for each version.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `unit_id` | int unsigned | yes | → org_unit | Unit |
| `version_no` | smallint unsigned |  |  | Given at approval |
| `status_code` | enum(DRAFT, SUBMITTED, APPROVED, SUPERSEDED) | yes |  | Draft, submitted, approved or superseded |
| `role_en` | text |  |  | Why the team exists, in English |
| `role_th` | text |  |  | Why the team exists, in Thai |
| `customers_en` | text |  |  | Who receives its work, in English |
| `customers_th` | text |  |  | Who receives its work, in Thai |
| `not_ours_en` | text |  |  | What is not the job of the team, in English |
| `not_ours_th` | text |  |  | What is not the job of the team, in Thai |
| `source_doc` | varchar(160) |  |  | File it was imported from |
| `version` | int unsigned | yes |  | Counts changes; stops two people overwriting each other |
| `submitted_by` | int unsigned |  |  | Who submitted it |
| `submitted_at` | datetime |  |  | When it was submitted |
| `decided_by` | int unsigned |  |  | Who approved it |
| `decided_at` | datetime |  |  | When it was approved |
| `created_by` | int unsigned |  |  | User who added it |
| `created_at` | datetime | yes |  | When it was added |
| `updated_by` | int unsigned |  |  | User who last changed it. Empty = nobody changed it since the import |
| `updated_at` | datetime | yes |  | When it was last changed |
| `open_key` | tinyint |  |  | One draft at a time |
| `approved_key` | tinyint |  |  | One approved version at a time |

## jd_role_item

The role of a team in points, R1 to R4.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `jd_id` | int unsigned | yes | → jd | JD it belongs to |
| `item_no` | tinyint unsigned | yes |  | 1 = R1 |
| `text_en` | text |  |  | The role item in English |
| `text_th` | text |  |  | The role item in Thai |

## jd_duty

The work points of a team. They are the reason for its Base KPIs.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `jd_id` | int unsigned | yes | → jd | JD it belongs to |
| `sort_order` | smallint unsigned | yes |  | Order among its neighbours |
| `name_en` | varchar(300) |  |  | Name in English |
| `name_th` | varchar(300) |  |  | Name in Thai |
| `description_en` | text |  |  | What the work is, in English |
| `description_th` | text |  |  | What the work is, in Thai |
| `delivers_en` | text |  |  | What is handed over and to whom, in English |
| `delivers_th` | text |  |  | What is handed over and to whom, in Thai |
| `frequency_en` | varchar(500) |  |  | How often, in English |
| `frequency_th` | varchar(500) |  |  | How often, in Thai |
| `note_en` | text |  |  | Remarks, such as why no KPI is needed, in English |
| `note_th` | text |  |  | Remarks, such as why no KPI is needed, in Thai |
| `is_suggested` | tinyint(1) | yes |  | 1 = suggested by a reviewer, not confirmed by the team yet |

## jd_duty_role

Which role items a work point belongs to.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `duty_id` | int unsigned | yes | primary, → jd_duty | Work point |
| `role_item_id` | int unsigned | yes | primary, → jd_role_item | Role item |

## jd_duty_kpi

Which KPIs measure a work point.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `duty_id` | int unsigned | yes | primary, → jd_duty | Work point |
| `library_id` | int unsigned | yes | primary, → kpi_library | KPI that measures it |

## kpi_register

A team and a year: the lasting record of its monthly list.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `unit_id` | int unsigned | yes | → org_unit | Unit. Team or department the list belongs to |
| `year_no` | smallint unsigned | yes |  | Calendar year of the twelve months |
| `created_by` | int unsigned |  |  | User who added it. Empty = the import |
| `created_at` | datetime | yes |  | When it was added |

## kpi_list

Versions of a monthly list. One approved and at most one open version per team and year.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `register_id` | int unsigned | yes | → kpi_register | Team and year |
| `version_no` | smallint unsigned |  |  | Given at approval |
| `status_code` | enum(DRAFT, SUBMITTED, APPROVED, SUPERSEDED) | yes |  | Draft, submitted, approved or superseded |
| `version` | int unsigned | yes |  | Counts changes; stops two people overwriting each other |
| `submitted_by` | int unsigned |  |  | Who submitted it |
| `submitted_at` | datetime |  |  | When it was submitted |
| `decided_by` | int unsigned |  |  | Who approved it |
| `decided_at` | datetime |  |  | When it was approved |
| `created_by` | int unsigned |  |  | User who added it |
| `created_at` | datetime | yes |  | When it was added |
| `updated_by` | int unsigned |  |  | User who last changed it. Empty = nobody changed it since the import |
| `updated_at` | datetime | yes |  | When it was last changed |
| `open_key` | tinyint |  |  | One draft at a time |
| `approved_key` | tinyint |  |  | One approved version at a time |

## kpi_list_item

A KPI on one month of a list, with its target and weight. The weights of a month total 100 before the list can be submitted.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `list_id` | int unsigned | yes | → kpi_list | Version of the list |
| `month_no` | tinyint unsigned | yes |  | 1 to 12 |
| `library_id` | int unsigned | yes | → kpi_library | The KPI |
| `definition_id` | int unsigned |  | → kpi_definition | The approved version of the KPI used in this month. Empty = the KPI was not approved yet. A later version changes nothing here |
| `needs_check` | tinyint(1) | yes |  | 1 = copied with a new unit, formula or direction, so the team confirms the target |
| `target_type` | enum(NUMBER, REPORT) |  |  | A number, or a report while the baseline is collected |
| `target_value` | decimal(18, 4) |  |  | The number to reach. For a range, the lowest value |
| `target_max` | decimal(18, 4) |  |  | Range only: the highest value |
| `report_text` | varchar(300) |  |  | Which report the team delivers |
| `weight` | decimal(8, 2) |  |  | Share of the month, in %. All KPIs of a month total 100 |
| `owner_title` | varchar(200) |  |  | Position that answers for the result, not a name |
| `baseline` | varchar(500) |  |  | Where the team starts from, and the period |
| `note` | varchar(2000) |  |  | Free text. Remark, or the wording of the imported file |

## kpi_month

The results of a team in one month: open, submitted or closed.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `unit_id` | int unsigned | yes | → org_unit | Unit |
| `year_no` | smallint unsigned | yes |  | Calendar year |
| `month_no` | tinyint unsigned | yes |  | 1 to 12 |
| `list_id` | int unsigned | yes | → kpi_list | The approved version of the monthly list the results belong to |
| `status_code` | enum(OPEN, SUBMITTED, CLOSED) | yes |  | Open for figures, waiting to be confirmed, or closed |
| `score` | decimal(6, 2) |  |  | Points weighed over the KPIs that were due, kept when the month is closed. 100 = every KPI passed |
| `version` | int unsigned | yes |  | Counts changes; stops two people overwriting each other |
| `submitted_by` | int unsigned |  |  | Who submitted the results |
| `submitted_at` | datetime |  |  | When they were submitted |
| `decided_by` | int unsigned |  |  | Who confirmed, returned or reopened the month last |
| `decided_at` | datetime |  |  | When that was |
| `comment` | varchar(500) |  |  | Why it was returned or reopened |
| `created_at` | datetime | yes |  | When it was added |

## kpi_result

Every figure entered for a KPI. The newest counts.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `month_id` | int unsigned | yes | → kpi_month | Team and month |
| `library_id` | int unsigned | yes | → kpi_library | The KPI |
| `value` | decimal(18, 4) |  |  | The figure reached. For a report: the baseline figure, if there is one |
| `is_delivered` | tinyint(1) |  |  | Report only: 1 = delivered on time, 0 = late or missing |
| `comment` | varchar(1000) |  |  | Explanation. Required below Pass |
| `evidence` | varchar(500) |  |  | Document number or link |
| `entered_by` | int unsigned | yes | → app_user | Who entered it |
| `entered_at` | datetime | yes |  | When it was entered |

## kpi_month_score

Level and points of each KPI, kept when the month is closed.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `month_id` | int unsigned | yes | primary, → kpi_month | Team and month |
| `library_id` | int unsigned | yes | primary | The KPI |
| `result_id` | int unsigned | yes | → kpi_result | The result that counted |
| `achievement` | decimal(12, 2) |  |  | Result against target in percent. Empty where the KPI has no percentage |
| `level_code` | enum(FAIL, PARTIAL, PASS, BEYOND) | yes |  | One of the four levels |
| `points` | smallint unsigned | yes |  | Points of the level |
| `weight` | decimal(8, 2) | yes |  | Weight in the approved list |

## approval_log

Every submit, take back, return and approval of a version.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `kind_code` | enum(LIBRARY, JD, LIST) | yes |  | Library entry, team JD or monthly list |
| `record_id` | int unsigned | yes |  | The version it is about: a row of kpi_definition, jd or kpi_list |
| `action_code` | enum(SUBMIT, TAKE_BACK, RETURN, APPROVE) | yes |  | What was done |
| `comment` | text |  |  | Why it was changed, or why it was returned |
| `user_id` | int unsigned | yes | → app_user | User |
| `at` | datetime | yes |  | When |

## strategy_action

Key actions of a strategy, as text from the approved document.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `library_id` | int unsigned | yes | → kpi_library | The strategy it belongs to |
| `sort_order` | smallint unsigned | yes |  | Order among its neighbours |
| `text_en` | text | yes |  | The key action in English |
| `text_th` | text | yes |  | The key action in Thai |
| `tag` | varchar(20) |  |  | GREEN or DIGITAL, as marked in the document |

## company_statement

Vision, mission and core values, word for word from the approved document.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `kind_code` | enum(VISION, MISSION, VALUE) | yes |  | Vision, mission or core value |
| `sort_order` | smallint unsigned | yes |  | Order among its neighbours |
| `name_en` | varchar(200) | yes |  | Name in English |
| `name_th` | varchar(200) | yes |  | Name in Thai |
| `text_en` | text |  |  | The sentence in English. Empty = the approved document has it in Thai only |
| `text_th` | text | yes |  | The sentence in Thai |
| `source_doc` | varchar(160) | yes |  | The approved document |

## app_user

People who can sign in.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `username` | varchar(60) | yes | unique | Sign-in name |
| `full_name` | varchar(120) | yes |  | Name shown |
| `email` | varchar(160) |  | unique | E-mail |
| `is_admin` | tinyint(1) | yes |  | 1 = administrator. Keeps users, teams and members. Gives no right to edit or approve KPIs |
| `edit_goal_kpi` | tinyint(1) | yes |  | May create and revise Goal KPIs |
| `edit_base_kpi` | tinyint(1) | yes |  | May create and revise Base KPIs, for the teams the person is in |
| `password_hash` | varchar(255) |  |  | NULL = signs in through STI Main only |
| `sso_username` | varchar(120) |  | unique | STI Main user name, when linked |
| `must_change_password` | tinyint(1) | yes |  | 1 = must choose a new password |
| `remote_access` | tinyint(1) | yes |  | May sign in from outside STI |
| `is_active` | tinyint(1) | yes |  | 0 = can’t sign in |
| `failed_count` | smallint unsigned | yes |  | Wrong passwords in a row |
| `locked_until` | datetime |  |  | Locked until |
| `last_sign_in_at` | datetime |  |  | Last sign-in |
| `created_by` | int unsigned |  |  | User who added it |
| `created_at` | datetime | yes |  | When it was added |
| `updated_by` | int unsigned |  |  | User who last changed it |
| `updated_at` | datetime | yes |  | When it was last changed |

## user_session

Open sign-ins.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `token_hash` | char(64) | yes | primary | SHA-256 of the cookie; the cookie itself is never stored |
| `user_id` | int unsigned | yes | → app_user | User |
| `created_at` | datetime | yes |  | When it was added |
| `expires_at` | datetime | yes |  | End of the session |
| `ip` | varchar(45) |  |  | Network address |
| `user_agent` | varchar(255) |  |  | Browser |

## app_setting

Settings changed in the app.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `setting_key` | varchar(60) | yes | primary | Name |
| `setting_value` | varchar(500) | yes |  | Value |
| `description` | varchar(255) | yes |  | What it does |
| `updated_by` | int unsigned |  |  | User who last changed it |
| `updated_at` | datetime | yes |  | When it was last changed |

## audit_log

Who changed what, and when.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | bigint unsigned | yes | primary | Key |
| `at` | datetime | yes |  | When |
| `user_id` | int unsigned |  |  | User |
| `action` | varchar(40) | yes |  | What was done |
| `entity` | varchar(40) | yes |  | Kind of record |
| `entity_id` | varchar(40) |  |  | Key of the record |
| `detail` | json |  |  | Old and new values |
| `ip` | varchar(45) |  |  | Network address |

## feedback

Comments from the Feedback button.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `id` | int unsigned | yes | primary | Key |
| `user_id` | int unsigned | yes | → app_user | User |
| `kind_code` | enum(PROBLEM, DATA, IDEA) | yes |  | Problem, wrong data or idea |
| `message` | text | yes |  | The comment |
| `page` | varchar(200) |  |  | Address inside the app, such as #teams |
| `app_version` | varchar(20) |  |  | Version it was sent from |
| `done_at` | datetime |  |  | Set when dealt with |
| `done_by` | int unsigned |  | → app_user | Administrator who dealt with it |
| `created_at` | datetime | yes |  | When it was added |

## schema_migration

Database scripts already applied.

| Column | Type | Required | Key | Meaning |
|---|---|---|---|---|
| `name` | varchar(100) | yes | primary |  |
| `checksum` | char(64) | yes |  |  |
| `applied_at` | datetime | yes |  |  |
