// Vault & Key — plain-language layer. Pure helpers (no DOM) so they can be unit-tested.
import { bytesToHex } from './vault-engine.js';

export const STATE_KEY = 'vk_state_v2';
export const DEVICE_KEY = 'vk_device_key';

export const CATEGORIES = Object.freeze([
  { id: 'will', label: 'Will', filter: 'wills', icon: 'file' },
  { id: 'deed', label: 'House Deed', filter: 'property', icon: 'home' },
  { id: 'cert', label: 'Birth or Marriage Certificate', short: 'Certificate', filter: 'family', icon: 'heart' },
  { id: 'insurance', label: 'Insurance', filter: 'insurance', icon: 'shield' },
  { id: 'photo', label: 'Family Photo', filter: 'photos', icon: 'image' },
]);
export const FILTERS = Object.freeze([
  { id: 'all', label: 'All' }, { id: 'wills', label: 'Wills' }, { id: 'property', label: 'Property' },
  { id: 'family', label: 'Family' }, { id: 'insurance', label: 'Insurance' }, { id: 'photos', label: 'Photos' },
]);
export const categoryOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];

export const PLANS = Object.freeze([
  { id: 'essentials', name: 'Essentials', priceAud: 4.99, blurb: 'Up to 50 important documents and 1 family handover plan.', points: ['Up to 50 important documents', '1 family handover plan', 'Trusted people can unlock together'] },
  { id: 'family', name: 'Family Archive', priceAud: 12.99, popular: true, blurb: 'Your documents plus a 250 GB private family photo archive.', points: ['Everything in Essentials', '250 GB private family photo archive', 'Photos stay private to your family'] },
  { id: 'estate', name: 'Estate', priceAud: 29.99, blurb: 'Documents, a 2 TB archive and multi-person family sign-off.', points: ['Everything in Family Archive', '2 TB private archive', 'Multi-person family sign-off'] },
]);
export const aud = (n) => '$' + Number(n).toFixed(2);

export function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}
export function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function newState() {
  return {
    v: 2, ownerName: '', docs: [], keyFingerprint: null,
    people: [{ id: 'p1', role: 'Partner', name: '' }, { id: 'p2', role: 'Sibling', name: '' }, { id: 'p3', role: 'Family Lawyer', name: '' }],
    k: 2, sheetAt: null, sheetSig: null, plan: null, installed: false,
  };
}
export const namedPeople = (s) => s.people.filter((p) => p.name.trim());
export const peopleSig = (s) => namedPeople(s).map((p) => p.id + ':' + p.name.trim()).join('|') + '#' + s.k;
export const effectiveK = (s) => Math.max(2, Math.min(s.k, Math.max(2, namedPeople(s).length)));
export const sheetIsCurrent = (s) => !!s.sheetAt && s.sheetSig === peopleSig(s);

export function readiness(s) {
  const named = namedPeople(s).length;
  const items = [
    { id: 'doc', label: 'Lock your first document', done: s.docs.length > 0, action: 'open-lock', cta: 'Lock one' },
    { id: 'people', label: 'Add at least 2 trusted people', done: named >= 2, action: 'go-family', cta: 'Add people' },
    { id: 'sheet', label: 'Save your Family Recovery Sheet', done: sheetIsCurrent(s), action: 'save-sheet', cta: 'Save sheet' },
    { id: 'install', label: 'Install the app on your phone', done: !!s.installed, action: 'install', cta: 'Install' },
  ];
  return { items, done: items.filter((i) => i.done).length, total: items.length };
}

export function filterDocs(docs, filter, query) {
  const q = String(query || '').trim().toLowerCase();
  return docs.filter((d) => (filter === 'all' || categoryOf(d.cat).filter === filter) && (!q || d.title.toLowerCase().includes(q) || categoryOf(d.cat).label.toLowerCase().includes(q)));
}

export const SAMPLE_DOCS = Object.freeze([
  { cat: 'will', title: 'Sample Will', text: 'SAMPLE DOCUMENT\n\nThis is a practice document so you can try Vault & Key.\nIt was locked on your device and can only be opened with your vault.\n' },
  { cat: 'insurance', title: 'Sample Home Insurance', text: 'SAMPLE DOCUMENT\n\nPolicy number: 000-000-000\nThis is a practice document so you can try Vault & Key.\n' },
]);

/** Printable, plain-English recovery sheet: one page per trusted person. */
export function buildRecoverySheetHtml({ owner, people, k, date, sheetId }) {
  const n = people.length;
  const pages = people.map((p) => '<section><h1>Vault &amp; Key — Family Recovery Sheet</h1>' +
    '<p class="who">For: <strong>' + esc(p.name) + '</strong>' + (p.role ? ' (' + esc(p.role) + ')' : '') + '</p>' +
    '<p>' + esc(owner || 'A family member') + ' has chosen you as one of ' + n + ' trusted people. If they ever lose their phone or can no longer open their vault, <strong>any ' + k + ' of the ' + n + '</strong> trusted people can unlock it together. One person alone cannot.</p>' +
    '<h2>Your recovery code</h2><p class="code">' + esc(p.code) + '</p>' +
    '<h2>What to do</h2><ol><li>Keep this page somewhere safe — print it, or save it in a private place.</li><li>Do not share your code unless you are helping unlock the vault.</li><li>To unlock, open Vault &amp; Key, go to <em>Family</em> and choose <em>Restore on a new phone</em>. You will need the encrypted backup file and ' + k + ' codes.</li></ol>' +
    '<p class="foot">Sheet ' + esc(sheetId) + ' · Created ' + esc(date) + '. Codes from older sheets will not work with this one.</p></section>').join('');
  return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vault &amp; Key — Family Recovery Sheet</title><style>' +
    'body{font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827;margin:0}section{max-width:640px;margin:0 auto;padding:32px 24px;page-break-after:always}' +
    'h1{font-size:22px;color:#0F766E;margin:0 0 12px}h2{font-size:17px;margin:24px 0 6px}.who{font-size:20px}.code{font:15px/1.5 ui-monospace,Menlo,Consolas,monospace;word-break:break-all;background:#ECFDF5;border:1px solid #99F6E4;border-radius:10px;padding:14px}.foot{color:#4B5563;font-size:13px;margin-top:28px}' +
    '</style></head><body>' + pages + '</body></html>';
}

export const shareFingerprint = (share) => bytesToHex(share.data).slice(0, 8);

/** Colour scheme: 'classic' (porcelain light) or 'brand' (dark titanium). Old 'light'/'dark' values map safely. */
export const THEMES = Object.freeze({ classic: { label: 'Classic', themeColor: '#F7F8FA' }, brand: { label: 'Brand', themeColor: '#06090F' } });
export const normaliseTheme = (v) => (v === 'brand' || v === 'dark' ? 'brand' : 'classic');
