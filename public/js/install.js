import { say } from './lang.js';
import { dialog } from './lib.js';

// Installing as an app. Chrome and Edge hand over a prompt; iPhone and iPad have none, so the steps are shown instead.
let prompt = null;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canInstall = () => !installed() && (Boolean(prompt) || isIOS);

export async function install() {
  if (prompt) { const p = prompt; prompt = null; await p.prompt(); return; } // a prompt works only once
  dialog(`<h2>${say('Install app', 'ติดตั้งแอป')}</h2><ol class="steps">
    <li>${say('Press Share in the browser', 'กดปุ่มแชร์ในเบราว์เซอร์')} <i class="bi bi-box-arrow-up"></i></li>
    <li>${say('Choose “Add to Home Screen”', 'เลือก “เพิ่มไปยังหน้าจอโฮม”')} <i class="bi bi-plus-square"></i></li>
    <li>${say('Press Add, then open STI K from the home screen and sign in', 'กดเพิ่ม แล้วเปิด STI K จากหน้าจอโฮมและเข้าสู่ระบบ')}</li></ol>
    <div class="buttons"><button class="btn" type="button" data-close>${say('Close', 'ปิด')}</button></div>`);
}

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; });
window.addEventListener('appinstalled', () => { prompt = null; });
// Browsers offer service workers only over HTTPS (or on localhost); elsewhere the app is a normal web page.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e.message));
