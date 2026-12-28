import { dialog } from './lib.js';

// Installing as an app. Chrome and Edge hand over a prompt; iPhone and iPad have none, so the steps are shown instead.
let prompt = null;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canInstall = () => !installed() && (Boolean(prompt) || isIOS);

export async function install() {
  if (prompt) { const p = prompt; prompt = null; await p.prompt(); return; } // a prompt works only once
  dialog(`<h2>Install app · ติดตั้งแอป</h2><ol class="steps">
    <li>Press Share in the browser <i class="bi bi-box-arrow-up"></i><small>กดปุ่มแชร์ในเบราว์เซอร์</small></li>
    <li>Choose “Add to Home Screen” <i class="bi bi-plus-square"></i><small>เลือก “เพิ่มไปยังหน้าจอโฮม”</small></li>
    <li>Press Add, then open STI K from the home screen and sign in<small>กดเพิ่ม แล้วเปิด STI K จากหน้าจอโฮมและเข้าสู่ระบบ</small></li></ol>
    <div class="buttons"><button class="btn" type="button" data-close>Close · ปิด</button></div>`);
}

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; });
window.addEventListener('appinstalled', () => { prompt = null; });
// Browsers offer service workers only over HTTPS (or on localhost); elsewhere the app is a normal web page.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e.message));
