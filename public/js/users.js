import { say } from './lang.js';
import { api, dialog, esc, onSubmit, pagedList, pageOf, toast } from './lib.js';

function showPassword(username, password) {
  dialog(`<h2>${say('Temporary password', 'รหัสผ่านชั่วคราว')}</h2><p>${say('For', 'สำหรับ')} <b>${esc(username)}</b>. ${say('It is shown only now, and must be changed at the first sign-in.', 'แสดงครั้งเดียว ผู้ใช้ต้องเปลี่ยนเมื่อเข้าสู่ระบบครั้งแรก')}</p><div class="secret">${esc(password)}</div>
    <div class="buttons"><button class="btn primary" data-close>${say('Done', 'เสร็จสิ้น')}</button></div>`);
}

// Invited people come in with their e-mail, so a password that was never set means nothing for them.
const status = (u) => { const [text, kind] = !u.isActive ? [say('Disabled', 'ปิดใช้งาน'), 'off'] : u.isLocked ? [say('Locked', 'ถูกล็อก'), 'warn'] : u.remoteAccess && !u.lastSignInAt ? [say('Invited, not opened yet', 'เชิญแล้ว ยังไม่เข้าใช้'), 'info'] : u.mustChangePassword && !u.remoteAccess ? [say('New password due', 'รอตั้งรหัส'), 'warn'] : [say('Active', 'ใช้งาน'), 'ok']; return `<span class="badge ${kind}">${text}</span>`; };

const rightsOf = (u) => `<div class="names">${[[u.isAdmin, 'Administrator'], [u.goalKpi, 'Goal KPIs', 'info'], [u.baseKpi, 'Base KPIs', 'info'], [u.remoteAccess, 'Remote']].filter(([has]) => has).map(([, text, kind = '']) => `<span class="badge ${kind}">${text}</span>`).join('') || `<span class="badge off">${say('None', 'ไม่มี')}</span>`}</div>`;

export async function usersPage(main, me) {
  const users = await api('/users');
  const reload = () => usersPage(main, me);
  main.innerHTML = `<div class="head"><div><h1>${say('Users', 'ผู้ใช้')}</h1><p class="sub">${say('Who can sign in, and what they can do', 'ผู้ใช้และสิทธิ์')}</p></div>
      <button class="btn primary" id="add"><i class="bi bi-person-plus"></i>${say('Add user', 'เพิ่มผู้ใช้')}</button></div>
    <div id="list"></div>`;

  const edit = (user) => {
    const el = dialog(`<h2>${user ? say('Edit user', 'แก้ไขผู้ใช้') : say('Add user', 'เพิ่มผู้ใช้')}</h2><form class="form">
      <label>${say('User name', 'ชื่อผู้ใช้')}<input name="username" value="${esc(user?.username)}" autocapitalize="none" autocomplete="off" required ${user ? 'disabled' : ''}></label>
      <label>${say('Full name', 'ชื่อ-นามสกุล')}<input name="fullName" value="${esc(user?.fullName)}" autocomplete="off" required></label>
      <label>${say('E-mail', 'อีเมล')}<input name="email" type="email" value="${esc(user?.email)}" autocomplete="off"></label>
      <fieldset><legend>${say('May do', 'สิทธิ์')}</legend>
        <label class="check"><input type="checkbox" name="goalKpi" ${user?.goalKpi ? 'checked' : ''}><span>${say('Goal KPIs', 'KPI ตามเป้าหมาย')}<small>${say('Create and revise', 'สร้างและแก้ไข')}</small></span></label>
        <label class="check"><input type="checkbox" name="baseKpi" ${user?.baseKpi ? 'checked' : ''}><span>${say('Base KPIs', 'KPI พื้นฐาน')}<small>${say('Create and revise, for their own teams', 'สร้างและแก้ไขของทีมตนเอง')}</small></span></label>
        <label class="check"><input type="checkbox" name="isAdmin" ${user?.isAdmin ? 'checked' : ''}><span>${say('Administrator', 'ผู้ดูแลระบบ')}<small>${say('Users, teams and approver groups', 'ผู้ใช้ ทีม และกลุ่มผู้อนุมัติ')}</small></span></label></fieldset>
      <p class="sub">${say('Teams and approver groups are set on their own pages.', 'กำหนดทีมและกลุ่มผู้อนุมัติที่หน้าของแต่ละเรื่อง')}</p>
      <label class="check"><input type="checkbox" name="remoteAccess" ${user?.remoteAccess ? 'checked' : ''}>${say('May sign in from outside STI', 'ใช้งานจากภายนอก STI ได้')}</label>
      ${user ? `<label class="check"><input type="checkbox" name="isActive" ${user.isActive ? 'checked' : ''}>${say('Active', 'เปิดใช้งาน')}</label>` : ''}
      <p class="error" role="alert"></p>
      <div class="buttons">${user ? `<button class="btn left" type="button" id="reset">${say('Reset password', 'ออกรหัสใหม่')}</button>` : ''}
        <button class="btn" type="button" data-close>${say('Cancel', 'ยกเลิก')}</button><button class="btn primary" type="submit">${say('Save', 'บันทึก')}</button></div></form>`);
    onSubmit(el.querySelector('form'), async (f) => {
      const body = { username: f.get('username'), fullName: f.get('fullName'), email: f.get('email'), ...Object.fromEntries(['goalKpi', 'baseKpi', 'isAdmin', 'remoteAccess'].map((k) => [k, f.has(k)])), isActive: !user || f.has('isActive') };
      const result = await api(user ? `/users/${user.id}` : '/users', { method: user ? 'PUT' : 'POST', body });
      el.close(); await reload();
      if (user) toast(say('Saved', 'บันทึกแล้ว')); else if (body.remoteAccess) toast(say('Added. They sign in with their invited e-mail, no password', 'เพิ่มแล้ว เข้าใช้ด้วยอีเมลที่ได้รับเชิญ ไม่ต้องใช้รหัสผ่าน')); else showPassword(body.username, result.temporaryPassword);
    });
    el.querySelector('#reset')?.addEventListener('click', async () => {
      if (!confirm(say(`Give ${user.fullName} a new temporary password and sign them out?`, `ออกรหัสผ่านใหม่และออกจากระบบทุกเครื่อง?`))) return;
      try {
        const { temporaryPassword } = await api(`/users/${user.id}/reset-password`, { method: 'POST' });
        el.close();
        if (user.id !== me.id) await reload();
        showPassword(user.username, temporaryPassword);
      } catch (e) { el.querySelector('.error').textContent = e.message; }
    });
  };
  main.querySelector('#add').onclick = () => edit(null);
  const list = main.querySelector('#list');
  await pagedList(list, { unit: say('users', 'คน'), empty: () => '', fetchPage: async (page) => pageOf(users, page),
    draw: (rows) => `<div class="table"><table><thead><tr><th>${say('Name', 'ชื่อ')}</th><th>${say('May do', 'สิทธิ์')}</th><th>${say('Teams', 'ทีม')}</th><th>${say('Approves as', 'อนุมัติในนาม')}</th><th>${say('Last sign-in', 'เข้าใช้ล่าสุด')}</th><th>${say('Status', 'สถานะ')}</th><th></th></tr></thead><tbody>
    ${rows.map((u) => `<tr><td><b>${esc(u.fullName)}</b><small>${esc(u.username)}${u.email ? ` · ${esc(u.email)}` : ''}</small></td><td>${rightsOf(u)}</td><td>${u.teams.map((g) => `${esc(say(g.nameEn, g.nameTh))}`).join('<br>') || (u.baseKpi ? `<span class="badge warn">${say('No team', 'ยังไม่มีทีม')}</span>` : '–')}</td>
      <td>${u.approverGroups.map((g) => esc(say(g.nameEn, g.nameTh))).join('<br>') || '–'}</td>
      <td>${esc(u.lastSignInAt?.slice(0, 16) ?? say('Never', 'ยังไม่เคย'))}</td>
      <td>${status(u)}</td>
      <td><button class="btn" data-edit="${u.id}" aria-label="Edit ${esc(u.fullName)}"><i class="bi bi-pencil"></i></button></td></tr>`).join('')}
    </tbody></table></div>`,
    ready: () => list.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => edit(users.find((u) => u.id === Number(b.dataset.edit))); }) })();
}
