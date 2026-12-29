// One language at a time. Chosen on this device; without a choice, the language of the browser.
const key = 'sti-k-lang', chosen = localStorage.getItem(key);
export const lang = ['th', 'en'].includes(chosen) ? chosen : navigator.language?.toLowerCase().startsWith('th') ? 'th' : 'en';
document.documentElement.lang = lang;
/** The text of the chosen language; the other one when it is missing. */
export const say = (en, th) => (lang === 'th' ? th || en : en || th) ?? '';
/** Messages of the server come as "English · ไทย". */
export function said(message) {
  const text = String(message ?? ''), at = text.indexOf(' · ');
  if (at < 0 || !/[\u0E00-\u0E7F]/.test(text.slice(at))) return text;
  if (text.indexOf(' · ', at + 3) < 0) return say(text.slice(0, at), text.slice(at + 3));
  return text.replace(/([^·:;()]+) · ([^·:;()]*[\u0E00-\u0E7F][^·:;()]*)/g, (_, en, th) => say(en, th));
}
export const MONTHS = lang === 'th' ? ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** For dates of records: the same calendar years as the KPI months. */
export const LOCALE = lang === 'th' ? 'th-TH-u-ca-gregory' : 'en-GB';
/** Text people wrote in both languages, in either order: the chosen one. Anything else stays as written. */
export function oneOf(text) {
  const parts = String(text ?? '').split(' · '), thai = parts.map((p) => /[\u0E00-\u0E7F]/.test(p));
  return parts.length === 2 && thai[0] !== thai[1] ? parts[thai.indexOf(lang === 'th')] : text ?? '';
}
export function setLang(next) { localStorage.setItem(key, next); location.reload(); }
export const langSwitch = () => `<span class="lang" role="group" aria-label="Language · ภาษา">${[['th', 'TH', 'ภาษาไทย'], ['en', 'EN', 'English']].map(([l, s, name]) => `<button type="button" data-lang="${l}" title="${name}" aria-pressed="${l === lang}">${s}</button>`).join('')}</span>`;
export const bindLang = (el) => el.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { if (b.dataset.lang !== lang) setLang(b.dataset.lang); }; });
