// Writes Doc/data-dictionary.md from the database, so the document can't drift from the tables.
const TABLES = {
  org_revision: 'Revisions of the team tree. One is approved at a time.', org_unit: 'Company, departments, sections and teams. The lasting identity of a unit.', org_placement: 'Where a unit stands in a revision of the tree.',
  unit_person: 'Who heads or supervises a unit on the org chart. Gives no account and no rights.',
  team_member: 'Who is, and was, in a team.', approver_group: 'Groups that approve KPI lists. The profile of each team names one.', approver_member: 'Who is, and was, in an approver group.',
  kpi_library: 'Goals, strategies, Goal KPIs and Base KPIs. The lasting identity of an entry.', kpi_definition: 'What an entry says, one row for each version.', kpi_group: 'Branches and subjects KPIs are grouped by.', kpi_expected_unit: 'Units expected to work on a KPI. Only for suggestions.',
  jd: 'The job description of a team, one row for each version.', jd_role_item: 'The role of a team in points, R1 to R4.', jd_duty: 'The work points of a team. They are the reason for its Base KPIs.', jd_duty_role: 'Which role items a work point belongs to.', jd_duty_kpi: 'Which KPIs measure a work point.',
  kpi_register: 'A team and a year: the lasting record of its monthly list.', kpi_list: 'Versions of a monthly list. One approved and at most one open version per team and year.', kpi_list_item: 'A KPI on one month of a list, with its target and weight. The weights of a month total 100 before the list can be submitted.',
  kpi_month: 'The results of a team in one month: open, submitted or closed.', kpi_result: 'Every figure entered for a KPI. The newest counts.', kpi_month_score: 'Level and points of each KPI, kept when the month is closed.',
  approval_log: 'Every submit, take back, return and approval of a version.',
  strategy_action: 'Key actions of a strategy, as text from the approved document.',
  company_statement: 'Vision, mission and core values, word for word from the approved document.',
  app_user: 'People who can sign in.', user_session: 'Open sign-ins.', app_setting: 'Settings changed in the app.', audit_log: 'Who changed what, and when.', feedback: 'Comments from the Feedback button.', schema_migration: 'Database scripts already applied.',
};
const COMMON = {
  id: 'Key', user_id: 'User', unit_id: 'Unit', name_en: 'Name in English', name_th: 'Name in Thai', created_by: 'User who added it', created_at: 'When it was added', updated_by: 'User who last changed it', updated_at: 'When it was last changed', email: 'E-mail', note: 'Free text', version: 'Counts changes; stops two people overwriting each other', ip: 'Network address', sort_order: 'Order among its neighbours',
};
const COLUMNS = {
  'org_revision.revision_no': 'Number', 'org_revision.source_doc': 'Document it follows', 'org_revision.effective_from': 'In force from', 'org_revision.status_code': 'Draft, approved or superseded', 'org_revision.approved_by': 'Who approved it', 'org_revision.approved_at': 'When it was approved',
  'org_unit.code': 'Short code', 'unit_person.full_name': 'Name', 'unit_person.is_head': 'Shown in the box on the org chart',  'org_placement.revision_id': 'Revision', 'org_placement.parent_unit_id': 'Unit above', 'org_placement.kind_code': 'Level',  'org_placement.head_title': 'Who heads it', 'org_placement.headcount': 'People',
  'approver_group.archived_at': 'When it was removed. Empty = in use', 'approver_member.group_id': 'Approver group', 'team_member.added_by': 'Administrator who added the person', 'team_member.added_at': 'From', 'team_member.removed_by': 'Administrator who removed the person', 'team_member.removed_at': 'Until', 'approver_member.is_primary': 'Primary approver or delegate', 'approver_member.added_by': 'Administrator who added the person', 'approver_member.added_at': 'From', 'approver_member.removed_by': 'Administrator who removed the person', 'approver_member.removed_at': 'Until',
  'kpi_library.code': 'Short code', 'kpi_library.type_code': 'Goal, strategy, Goal KPI or Base KPI', 'kpi_group.code': 'Short code', 'kpi_expected_unit.library_id': 'KPI', 'kpi_expected_unit.added_by': 'Who named the unit. Empty = the import', 'kpi_expected_unit.added_at': 'When it was named',
  'kpi_definition.library_id': 'Entry it describes', 'kpi_definition.version_no': 'Version number', 'kpi_definition.status_code': 'Draft, submitted, approved or superseded', 'kpi_definition.kpi_group_id': 'KPI group', 'kpi_definition.definition_en': 'What it means, in English', 'kpi_definition.definition_th': 'What it means, in Thai', 'kpi_definition.formula_en': 'How it is calculated, in English', 'kpi_definition.formula_th': 'How it is calculated, in Thai', 'kpi_definition.frequency_code': 'How often it is measured', 'kpi_definition.data_source_en': 'Where the figures come from, in English', 'kpi_definition.data_source_th': 'Where the figures come from, in Thai', 'kpi_definition.submitted_by': 'Who submitted it', 'kpi_definition.submitted_at': 'When it was submitted', 'kpi_definition.decided_by': 'Who approved it', 'kpi_definition.decided_at': 'When it was approved',
  'jd.status_code': 'Draft, submitted, approved or superseded', 'jd.submitted_by': 'Who submitted it', 'jd.submitted_at': 'When it was submitted', 'jd.decided_by': 'Who approved it', 'jd.decided_at': 'When it was approved', 'jd_role_item.jd_id': 'JD it belongs to', 'jd_role_item.text_en': 'The role item in English', 'jd_role_item.text_th': 'The role item in Thai', 'jd_duty.jd_id': 'JD it belongs to', 'jd_duty_role.duty_id': 'Work point', 'jd_duty_role.role_item_id': 'Role item', 'jd_duty_kpi.duty_id': 'Work point', 'jd_duty_kpi.library_id': 'KPI that measures it',
  'strategy_action.text_en': 'The key action in English', 'strategy_action.text_th': 'The key action in Thai',
  'approval_log.kind_code': 'Library entry, team JD or monthly list', 'approval_log.action_code': 'What was done', 'approval_log.at': 'When',
  'app_user.username': 'Sign-in name', 'app_user.full_name': 'Name shown', 'app_user.is_admin': '1 = administrator', 'app_user.must_change_password': '1 = must choose a new password', 'app_user.is_active': '0 = can’t sign in', 'app_user.failed_count': 'Wrong passwords in a row', 'app_user.locked_until': 'Locked until', 'app_user.last_sign_in_at': 'Last sign-in',
  'feedback.kind_code': 'Problem, wrong data or idea', 'feedback.message': 'The comment', 'feedback.app_version': 'Version it was sent from', 'feedback.done_by': 'Administrator who dealt with it',
  'user_session.expires_at': 'End of the session', 'user_session.user_agent': 'Browser', 'app_setting.setting_key': 'Name', 'app_setting.setting_value': 'Value', 'app_setting.description': 'What it does',
  'audit_log.at': 'When', 'audit_log.action': 'What was done', 'audit_log.entity': 'Kind of record', 'audit_log.entity_id': 'Key of the record', 'audit_log.detail': 'Old and new values',
};

export async function dictionary(pool) {
  const [columns] = await pool.query(`SELECT table_name AS t, column_name AS c, column_type AS type, is_nullable AS n, column_key AS k, column_comment AS comment FROM information_schema.columns WHERE table_schema = DATABASE() ORDER BY table_name, ordinal_position`);
  const [refs] = await pool.query('SELECT table_name AS t, column_name AS c, referenced_table_name AS r FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND referenced_table_name IS NOT NULL');
  const byTable = Map.groupBy(columns, (x) => x.t), missing = [];
  const names = [...Object.keys(TABLES).filter((t) => byTable.has(t)), ...[...byTable.keys()].filter((t) => !TABLES[t])];
  const parts = names.map((t) => {
    if (!TABLES[t]) missing.push(t);
    const rows = byTable.get(t).map((x) => {
      const ref = refs.find((r) => r.t === t && r.c === x.c), meaning = COLUMNS[`${t}.${x.c}`] ?? COMMON[x.c];
      if (!meaning && !x.comment && t !== 'schema_migration') missing.push(`${t}.${x.c}`);
      const key = [x.k === 'PRI' && 'primary', x.k === 'UNI' && 'unique', ref && `→ ${ref.r}`].filter(Boolean).join(', ');
      return `| \`${x.c}\` | ${x.type.replaceAll("'", '').replaceAll(',', ', ')} | ${x.n === 'YES' ? '' : 'yes'} | ${key} | ${[meaning, x.comment].filter(Boolean).join('. ')} |`;
    });
    return `## ${t}\n\n${TABLES[t] ?? ''}\n\n| Column | Type | Required | Key | Meaning |\n|---|---|---|---|---|\n${rows.join('\n')}\n`;
  });
  return { missing, markdown: `# Data dictionary\n\nGenerated from the database by \`npm run docs:dictionary\`. Don't edit: change \`db/\` or \`src/dictionary.js\`.\n\n${names.map((t) => `- [${t}](#${t}): ${TABLES[t] ?? ''}`).join('\n')}\n\n${parts.join('\n')}` };
}
