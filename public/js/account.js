import { api, dialog, esc, onSubmit, toast } from './lib.js';

const page = (heading, thai, fields, note) => `<div class="signin">
  <p class="motto">PRECISION YOU CAN TRUST<small>ความแม่นยำที่คุณวางใจ</small></p>
  <form class="signin-card form">
      <div class="signin-brand"><img src="/brand/STI-Logo-v2-white.svg" alt="STI Precision"><span class="divider"></span><img src="/brand/K-mark-white.svg" alt="STI K"><span class="tagline"><i>STI K · KPI</i>ระบบติดตาม KPI</span></div>
      <h1>${heading}<small>${thai}</small></h1>
      ${fields}
      <div class="signin-foot"><span class="th">${note}</span></div>
    </form></div>`;

/** From outside STI, when the invited e-mail has no account. */
export function noAccountPage(root, message) {
  document.title = 'STI K';
  root.innerHTML = page('No account yet', 'ยังไม่มีบัญชี', `<p class="error" role="alert">${esc(message)}</p><a class="btn primary" href="/cdn-cgi/access/logout">Use another e-mail · ใช้อีเมลอื่น</a>`, 'STI K is for invited people only.<br>สำหรับผู้ได้รับเชิญเท่านั้น');
}

export function signInPage(root, done) {
  document.title = 'Sign in · STI K';
  root.innerHTML = page('Sign in', 'เข้าสู่ระบบ', `
      <label>User name · ชื่อผู้ใช้<input name="username" autocomplete="username" autocapitalize="none" required autofocus></label>
      <label>Password · รหัสผ่าน<input name="password" type="password" autocomplete="current-password" required></label>
      <p class="error" role="alert"></p>
      <button class="btn primary" type="submit">Sign in · เข้าสู่ระบบ</button>`, 'Forgot your password? Ask your administrator.<br>ลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลระบบ');
  onSubmit(root.querySelector('form'), async (f) => done(await api('/auth/login', { method: 'POST', body: { username: f.get('username'), password: f.get('password') } })));
}

const passwordFields = `
  <label>Current password · รหัสผ่านปัจจุบัน<input name="current" type="password" autocomplete="current-password" required></label>
  <label>New password, 10+ characters · รหัสผ่านใหม่ อย่างน้อย 10 ตัว<input name="next" type="password" autocomplete="new-password" minlength="10" required></label>
  <label>New password again · ยืนยันรหัสผ่านใหม่<input name="again" type="password" autocomplete="new-password" required></label>
  <p class="error" role="alert"></p>`;

async function send(f) {
  if (f.get('next') !== f.get('again')) throw new Error('The two new passwords differ · รหัสผ่านใหม่ไม่ตรงกัน');
  await api('/auth/change-password', { method: 'POST', body: { currentPassword: f.get('current'), newPassword: f.get('next') } });
  toast('Password changed · เปลี่ยนรหัสผ่านแล้ว');
}

export function firstPasswordPage(root, user, done) {
  document.title = 'New password · STI K';
  root.innerHTML = page('New password', 'ตั้งรหัสผ่านใหม่', `${passwordFields}<button class="btn primary" type="submit">Save · บันทึก</button>`,
    `${esc(user.fullName)}: choose your own password before you start.<br>กรุณาตั้งรหัสผ่านใหม่ก่อนเริ่มใช้งาน`);
  onSubmit(root.querySelector('form'), async (f) => { await send(f); done(); });
}

export function passwordDialog() {
  const el = dialog(`<h2>Change password · เปลี่ยนรหัสผ่าน</h2><form class="form">${passwordFields}
    <div class="buttons"><button class="btn" type="button" data-close>Cancel · ยกเลิก</button><button class="btn primary" type="submit">Save · บันทึก</button></div></form>`);
  onSubmit(el.querySelector('form'), async (f) => { await send(f); el.close(); });
}
