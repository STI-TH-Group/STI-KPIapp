// Every right in one place. The account says who may create Goal and Base KPIs. Teams say whose lists a person
// keeps, and approver groups say whose lists they approve.
// Everyone who signs in may read what is approved.
import { ApiError } from './http.js';

// Screens get the same answers, so menus and server always agree.
export const PERMS = {
  administer: (u) => Boolean(u.is_admin),
  // New versions of Goals, strategies, KPIs and JDs: Management. For the monthly list of one team: canApproveList.
  approveRevisions: (u) => u.approverGroups.some((g) => g.isManagement),
  editGoalKpi: (u) => Boolean(u.edit_goal_kpi),
  // Base KPIs and JDs are kept by the management of each team. For which teams: canEditBaseKpi.
  editBaseKpi: (u) => u.manages.length > 0,
  revisions: (u) => u.approverGroups.length > 0 || u.teams.length > 0 || PERMS.editGoalKpi(u) || PERMS.editBaseKpi(u),
};
export const can = (user, perm) => PERMS[perm](user);
export const permsOf = (user) => Object.fromEntries(Object.keys(PERMS).map((perm) => [perm, can(user, perm)]));
export const need = (perm) => (req, _res, next) => {
  if (!can(req.user, perm)) throw new ApiError(403, 'You don’t have the right to do this · คุณไม่มีสิทธิ์ทำรายการนี้', 'ROLE');
  next();
};
/** Picking KPIs, weights and submitting the list of one unit: its members and its management. */
export const canEditList = (user, unitId) => user.teams.some((t) => t.id === unitId) || user.manages.some((t) => t.id === unitId);
/** Base KPIs and the JD of one unit: its management. */
export const canEditBaseKpi = (user, unitId) => user.manages.some((t) => t.id === unitId);
/** Entering the results of one unit: its management. Members follow them. */
export const canLogResults = (user, unitId) => user.manages.some((t) => t.id === unitId);
/** Approving the list and confirming the results of one unit: the group named in its team profile. */
export const canApproveList = (user, unit) => user.approverGroups.some((g) => g.id === unit.approverGroupId);

/** Teams and approver groups someone is in now. Read on every request, so removing a member works at once. A closed team gives no rights. */
export async function withRights(db, user) {
  const [teams] = await db.query(
    `SELECT u.id, u.code, u.name_en AS nameEn, u.name_th AS nameTh FROM team_member m JOIN org_unit u ON u.id = m.unit_id
     WHERE m.user_id = ? AND m.removed_at IS NULL AND u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) ORDER BY u.name_en, u.id`, [user.id]);
  const [groups] = await db.query('SELECT g.id, g.name_en AS nameEn, g.name_th AS nameTh, g.is_management AS isManagement FROM approver_member m JOIN approver_group g ON g.id = m.group_id WHERE m.user_id = ? AND m.removed_at IS NULL AND g.archived_at IS NULL ORDER BY g.is_management DESC, g.name_en', [user.id]);
  return { ...user, teams, approverGroups: groups.map((g) => ({ ...g, isManagement: Boolean(g.isManagement) })), manages: await managedBy(db, user, teams, groups) };
}
/** The teams someone manages: those whose profile names their group, with the department above them, and the teams they are in when they have the Base KPI tick.
 * Management itself approves and so keeps nothing by its group. */
async function managedBy(db, user, teams, groups) {
  const found = new Map(user.edit_base_kpi ? teams.map(({ id, nameEn, nameTh }) => [id, { id, nameEn, nameTh }]) : []), mine = new Set(groups.filter((g) => !g.isManagement).map((g) => g.id));
  if (mine.size) {
    const [rows] = await db.query(`SELECT u.id, u.name_en AS nameEn, u.name_th AS nameTh, p.parent_unit_id AS parentId, p.approver_group_id AS groupId, g.is_management AS toManagement, u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) AS isOpen
      FROM org_placement p JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED' JOIN org_unit u ON u.id = p.unit_id LEFT JOIN approver_group g ON g.id = p.approver_group_id`), units = new Map(rows.map((u) => [u.id, u]));
    const add = (u) => { if (u.isOpen) found.set(u.id, { id: u.id, nameEn: u.nameEn, nameTh: u.nameTh }); };
    for (const u of rows.filter((x) => x.isOpen && mine.has(x.groupId))) { add(u); for (let a = units.get(u.parentId); a; a = units.get(a.parentId)) if (a.toManagement) add(a); }
  }
  return [...found.values()].sort((a, b) => a.nameEn.localeCompare(b.nameEn));
}
