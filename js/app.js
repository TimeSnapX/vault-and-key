import * as E from './vault-engine.js';
import * as C from './consumer.js';
const { esc } = C;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* ---------- icons ---------- */
const ICONS = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  card: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  key: '<circle cx="8" cy="15" r="5"/><path d="M21 2l-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  phone: '<rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
};
const ic = (n, cls = '') => '<svg class="ic ' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[n] || '') + '</svg>';

/* ---------- storage ---------- */
let state = load();
function load() {
  try { const s = JSON.parse(localStorage.getItem(C.STATE_KEY) || 'null'); if (s && s.v === 2) return Object.assign(C.newState(), s); } catch { /* fall through */ }
  return C.newState();
}
const save = () => { try { localStorage.setItem(C.STATE_KEY, JSON.stringify(state)); } catch { toast('Your phone is out of space for saving. Free some up and try again.'); } };
const flag = (k) => localStorage.getItem('vk_' + k);
const setFlag = (k, v) => localStorage.setItem('vk_' + k, v);

const DB = 'vk_files';
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('blobs');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction('blobs', mode); const req = fn(t.objectStore('blobs')); t.oncomplete = () => { d.close(); res(req && req.result); }; t.onerror = () => rej(t.error); });
}
const putBlob = (id, bytes) => idb('readwrite', (s) => s.put(bytes, id));
const getBlob = (id) => idb('readonly', (s) => s.get(id));
const delBlob = (id) => idb('readwrite', (s) => s.delete(id));

function vaultKey(create) {
  let hex = localStorage.getItem(C.DEVICE_KEY);
  if (!hex && create) { hex = E.bytesToHex(E.generateVaultKey()); localStorage.setItem(C.DEVICE_KEY, hex); }
  return hex ? E.hexToBytes(hex) : null;
}
async function ensureKey() {
  const key = vaultKey(true);
  if (!state.keyFingerprint) { state.keyFingerprint = await E.keyFingerprint(key); save(); }
  return key;
}

/* ---------- core actions (real crypto) ---------- */
async function lockDocument({ title, cat, name, mime, bytes }) {
  const key = await ensureKey();
  const digest = await E.sha256Hex(bytes);
  const enc = await E.encryptBytesAesGcm(bytes, key);
  const id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await putBlob(id, enc.ciphertext);
  state.docs.unshift({ id, title, cat, name, mime, size: bytes.length, at: new Date().toISOString(), iv: enc.ivHex, digest });
  save();
  return id;
}
async function openDocument(id) {
  const d = state.docs.find((x) => x.id === id);
  const key = vaultKey(false);
  const ct = await getBlob(id);
  if (!d || !key || !ct) throw new Error('missing');
  const plain = await E.decryptBytesAesGcm(ct, d.iv, key);
  if ((await E.sha256Hex(plain)) !== d.digest) throw new Error('changed');
  return { d, plain };
}
async function makeShares() {
  const people = C.namedPeople(state);
  if (people.length < 2) throw new Error('people');
  const k = C.effectiveK(state);
  const key = await ensureKey();
  const shares = E.splitSecret(key, k, people.length);
  const back = E.combineShares(shares.slice(0, k));
  if (E.bytesToHex(back) !== E.bytesToHex(key)) throw new Error('selfcheck');
  return { people, k, key, shares };
}
function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function saveRecoverySheet() {
  let g;
  try { g = await makeShares(); } catch (e) { toast(e.message === 'people' ? 'Add at least 2 trusted people first.' : 'Something went wrong. Please try again.'); return false; }
  const date = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
  const sheetId = state.keyFingerprint.slice(0, 6).toUpperCase() + '-' + Date.now().toString(36).slice(-4).toUpperCase();
  const html = C.buildRecoverySheetHtml({ owner: state.ownerName, people: g.people.map((p, i) => ({ name: p.name.trim(), role: p.role, code: E.encodeShare(g.shares[i], g.k) })), k: g.k, date, sheetId });
  download('Vault-and-Key-Family-Recovery-Sheet.html', html, 'text/html');
  // Encrypted backup travels with the sheet so a new phone can restore.
  const docs = [];
  for (const d of state.docs) { const ct = await getBlob(d.id); if (ct) docs.push({ id: d.id, title: d.title, name: d.name, mime: d.mime, iv_hex: d.iv, ciphertext_b64: E.bytesToBase64(ct), digest_sha256: d.digest }); }
  const kit = { schema: 'vault-and-key.backup.v1', product: 'Vault & Key', created: new Date().toISOString(), vault_key_fingerprint: state.keyFingerprint, needed: g.k, documents: docs };
  setTimeout(() => download('Vault-and-Key-Encrypted-Backup.json', JSON.stringify(kit), 'application/json'), 400);
  state.sheetAt = new Date().toISOString(); state.sheetSig = C.peopleSig(state); save();
  return true;
}

/* ---------- UI state ---------- */
let tab = 'home', filter = 'all', query = '', modal = null, deferredPrompt = null, selectedPlan = 'family', viewUrl = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if (isStandalone() && !state.installed) { state.installed = true; save(); }

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 3200);
}
function currentTheme() { return C.normaliseTheme(flag('theme')); }
function applyTheme() {
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  $('meta[name=theme-color]').setAttribute('content', C.THEMES[t].themeColor);
  $$('[data-theme-pick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themePick === t)));
}
const schemePills = () => Object.entries(C.THEMES).map(([id, t]) => '<button class="pill" data-theme-pick="' + id + '" aria-pressed="false">' + t.label + '</button>').join('');

/* ---------- views ---------- */
function docRow(d, withActions) {
  const cat = C.categoryOf(d.cat);
  return '<li class="doc"><span class="doc-ic">' + ic(cat.icon) + '</span><div class="doc-main"><strong>' + esc(d.title) + '</strong><span class="muted">' + esc(cat.short || cat.label) + ' · Locked ' + C.formatDate(d.at) + ' · ' + C.formatSize(d.size) + '</span></div>' +
    (withActions ? '<div class="doc-actions"><button class="btn small primary" data-a="open-doc" data-id="' + d.id + '">Open</button><button class="btn small ghost" data-a="remove-doc" data-id="' + d.id + '" aria-label="Remove ' + esc(d.title) + '">' + ic('trash') + '<span>Remove</span></button></div>'
      : '<button class="btn small ghost" data-a="open-doc" data-id="' + d.id + '">Open</button>') + '</li>';
}
function welcome() {
  if (flag('welcome_dismissed')) return '';
  const cards = [['lock', 'Lock life’s important papers on your device'], ['users', 'Choose 2–3 trusted people so your family is never locked out'], ['card', 'Pay simply in AUD — no crypto or tech skills needed']];
  return '<section class="welcome card" aria-label="Welcome"><h2>Welcome to Vault &amp; Key</h2><ol class="w-list">' +
    cards.map((c, i) => '<li><span class="w-n">' + (i + 1) + '</span><span class="w-ic">' + ic(c[0]) + '</span><span>' + c[1] + '</span></li>').join('') +
    '</ol><button class="btn primary block" data-a="dismiss-welcome">Got it</button></section>';
}
function homeView() {
  const s = state, r = C.readiness(s), docs = s.docs.length, ppl = C.namedPeople(s).length;
  const protectedNow = docs > 0;
  return welcome() +
    '<section class="card status ' + (protectedNow ? 'ok' : '') + '"><span class="status-ic">' + ic('shield') + '</span><div><h2>' + (protectedNow ? 'Your Family Vault is Protected' : 'Your Family Vault is Ready') + '</h2>' +
    '<p class="muted">' + (protectedNow ? 'Everything you lock stays private on your device.' : 'Lock your first document to start protecting it.') + '</p>' +
    '<div class="badges"><span class="badge">' + ic('lock') + docs + ' locked document' + (docs === 1 ? '' : 's') + '</span><span class="badge">' + ic('users') + ppl + ' trusted ' + (ppl === 1 ? 'person' : 'people') + '</span></div></div></section>' +
    '<button class="btn primary big block" data-a="open-lock">' + ic('plus') + ' Lock a Document</button>' +
    '<section class="card"><div class="row"><h2>Family readiness</h2><span class="muted">' + r.done + ' of ' + r.total + '</span></div><div class="bar"><i style="width:' + (r.done / r.total * 100) + '%"></i></div><ul class="checks">' +
    r.items.map((i) => '<li class="' + (i.done ? 'done' : '') + '"><span class="tick">' + (i.done ? ic('check') : '') + '</span><span class="grow">' + i.label + '</span>' + (i.done ? '' : '<button class="btn small" data-a="' + i.action + '">' + i.cta + '</button>') + '</li>').join('') + '</ul></section>' +
    '<section class="card"><div class="row"><h2>Recently locked</h2>' + (docs ? '<button class="link" data-a="tab" data-t="vault">See all</button>' : '') + '</div>' +
    (docs ? '<ul class="docs">' + s.docs.slice(0, 3).map((d) => docRow(d, false)).join('') + '</ul>' : '<p class="empty">Nothing locked yet. Tap <strong>Lock a Document</strong> above — you can even try a sample.</p>') + '</section>';
}
function vaultView() {
  const list = C.filterDocs(state.docs, filter, query);
  return '<h1 class="title">Your Vault</h1><label class="search">' + ic('search') + '<input id="q" type="search" placeholder="Search your documents" value="' + esc(query) + '" aria-label="Search your documents" autocomplete="off"></label>' +
    '<div class="pills" role="tablist">' + C.FILTERS.map((f) => '<button class="pill ' + (filter === f.id ? 'on' : '') + '" data-a="filter" data-f="' + f.id + '">' + f.label + '</button>').join('') + '</div>' +
    '<div id="doc-list">' + docListHtml(list) + '</div><button class="btn primary big block" data-a="open-lock">' + ic('plus') + ' Lock a Document</button>';
}
function docListHtml(list) {
  if (list.length) return '<ul class="docs card">' + list.map((d) => docRow(d, true)).join('') + '</ul>';
  return '<div class="card empty">' + (state.docs.length ? 'No documents match. Try another word or category.' : 'Your vault is empty. Lock your first document to see it here.') + '</div>';
}
function familyView() {
  const s = state, n = C.namedPeople(s).length, k = C.effectiveK(s), kopts = [];
  for (let i = 2; i <= Math.max(2, n); i++) kopts.push(i);
  const cur = C.sheetIsCurrent(s);
  return '<h1 class="title">Trusted People &amp; Family Backup</h1><p class="lead">Pick people you trust. If you ever lose your phone or pass away, any <strong>' + k + '</strong> of them can unlock your vault together — never just 1 person alone.</p>' +
    '<label class="field"><span>Your name <em class="muted">(shown on the recovery sheet)</em></span><input data-in="owner" value="' + esc(s.ownerName) + '" placeholder="e.g. Margaret Smith" autocomplete="name"></label>' +
    '<ul class="people">' + s.people.map((p) => '<li class="card person ' + (p.name.trim() ? 'set' : '') + '"><span class="avatar">' + (p.name.trim() ? esc(p.name.trim()[0].toUpperCase()) : ic('user')) + '</span><div class="grow"><span class="muted">' + esc(p.role) + '</span><input data-in="person" data-id="' + p.id + '" value="' + esc(p.name) + '" placeholder="Tap to add a name" aria-label="Name for ' + esc(p.role) + '" autocomplete="off"></div>' +
      '<button class="icon-btn" data-a="remove-person" data-id="' + p.id + '" aria-label="Remove ' + esc(p.role) + '">' + ic('x') + '</button></li>').join('') + '</ul>' +
    (s.people.length < 6 ? '<button class="btn block" data-a="add-person">' + ic('plus') + ' Add person</button>' : '') +
    '<section class="card"><h2>How many must agree to unlock?</h2><div class="pills">' + (n >= 2 ? kopts.map((o) => '<button class="pill ' + (o === k ? 'on' : '') + '" data-a="set-k" data-k="' + o + '">' + o + ' of ' + n + '</button>').join('') : '<span class="muted">Name at least 2 trusted people first.</span>') + '</div></section>' +
    '<section class="card"><h2>Family Recovery Sheet</h2><p class="muted">A printable sheet with one page for each trusted person, plus an encrypted backup of your vault.</p>' + (cur ? '<p class="note ok">' + ic('check') + ' Saved ' + C.formatDate(s.sheetAt) + '. Up to date.</p>' : s.sheetAt ? '<p class="note warn">You changed your people since you last saved. Please save a new sheet — old sheets will stop working.</p>' : '') +
    '<button class="btn primary block" data-a="save-sheet">' + ic('download') + ' Save Family Recovery Sheet</button>' +
    '<button class="btn block" data-a="demo-unlock">' + ic('key') + ' Try a Family Unlock</button>' +
    '<button class="link center" data-a="restore">Restore on a new phone</button></section>';
}
function planView() {
  const cur = C.PLANS.find((p) => p.id === state.plan);
  return '<h1 class="title">Simple Family Plans</h1><p class="lead">Pay in Australian dollars. No crypto accounts or tech setup required.</p>' +
    (cur ? '<p class="note ok">' + ic('check') + ' Demo plan chosen: <strong>' + cur.name + '</strong> (no payment was taken)</p>' : '') +
    '<div class="plans" role="radiogroup" aria-label="Plans">' + C.PLANS.map((p) => '<button class="card plan ' + (selectedPlan === p.id ? 'on' : '') + '" role="radio" aria-checked="' + (selectedPlan === p.id) + '" data-a="pick-plan" data-id="' + p.id + '">' +
      (p.popular ? '<span class="tag">Most popular</span>' : '') + '<span class="radio"></span><div class="grow"><strong class="pname">' + p.name + '</strong><span class="muted">' + p.blurb + '</span></div><span class="price">' + C.aud(p.priceAud) + '<small>/month</small></span></button>').join('') + '</div>' +
    '<button class="btn primary big block" data-a="checkout">Try Demo AUD Checkout</button><p class="fine">Demo preview — no real payment taken. Example prices only.</p>' +
    '<section class="card install"><span class="status-ic">' + ic('phone') + '</span><div class="grow"><h2>Install Vault &amp; Key on Phone</h2><p class="muted">Add it to your home screen so it opens like any other app, even offline.</p></div></section>' +
    '<button class="btn block" data-a="install">' + ic('download') + ' Install Vault &amp; Key on Phone</button>' +
    '<p class="fine">Real payments will run through a licensed Australian payment partner, with a 14-day cancellation (cooling-off) window. Vault &amp; Key makes no investment promises.</p>' +
    '<section class="card scheme"><h2>Colour scheme</h2><p class="muted">Choose how Vault &amp; Key looks.</p><div class="pills">' + schemePills() + '</div></section>' +
    '<details class="card tech"><summary>How your vault stays safe (Technical details)</summary><div class="tech-body">' +
    '<p><strong>On your device.</strong> Each document is encrypted with AES-256-GCM using a random 256-bit vault key before it is stored. In this preview the key and the encrypted files live in your browser’s private storage on this device.</p>' +
    '<p><strong>Family recovery.</strong> The vault key is split with GF(256) Shamir threshold sharing into one share per trusted person. Any K shares rebuild the key; fewer than K reveal nothing. Your recovery sheet holds these shares.</p>' +
    '<p><strong>Quantum-safe design.</strong> The Carbyne Vault protocol specifies ML-KEM-1024 (NIST FIPS 203) key wrapping alongside AES-256-GCM, with ML-DSA (FIPS 204) signatures, so vaults stay safe against future quantum computers. This preview runs the AES-256-GCM and threshold-recovery parts for real; ML-KEM wrapping is part of the full protocol, not yet in this preview.</p>' +
    '<p><strong>Nothing stored on-chain.</strong> The protocol never puts raw files on the blockchain — only a short fingerprint (hash) of each sealed document. No blockchain activity happens in this preview.</p></div></details>';
}

/* ---------- modals ---------- */
const sheet = (inner, label) => '<div class="overlay" data-a="close-bg"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(label) + '"><button class="icon-btn close" data-a="close" aria-label="Close">' + ic('x') + '</button>' + inner + '</div></div>';
function lockModal() {
  const m = modal;
  if (m.done) return sheet('<div class="success"><span class="big-check">' + ic('check') + '</span><h2>Locked safely</h2><p class="muted">“' + esc(m.title) + '” is now private on this device. Only your vault can open it.</p><button class="btn primary block" data-a="close">Done</button><button class="btn block" data-a="open-lock">Lock another</button></div>', 'Locked');
  if (m.step === 1) {
    return sheet('<p class="step">Step 1 of 2</p><h2>What are you locking?</h2><div class="cats">' + C.CATEGORIES.map((c) => '<button class="cat ' + (m.cat === c.id ? 'on' : '') + '" data-a="pick-cat" data-id="' + c.id + '">' + ic(c.icon) + '<span>' + c.label + '</span></button>').join('') + '</div>' +
      '<label class="btn primary block filebtn">' + ic('file') + ' Choose a file from this device<input id="file" type="file" hidden></label>' +
      '<button class="btn block" data-a="use-sample">Or try a sample document</button>', 'Lock a document');
  }
  return sheet('<p class="step">Step 2 of 2</p><h2>Give it a friendly name</h2><p class="muted">' + ic('file', 'inl') + ' ' + esc(m.name) + ' · ' + C.formatSize(m.bytes.length) + '</p>' +
    '<label class="field"><span>Name</span><input data-in="lock-title" value="' + esc(m.title) + '" maxlength="60" autocomplete="off"></label>' +
    '<button class="btn primary big block" data-a="do-lock">' + ic('lock') + ' Lock Safely</button><button class="link center" data-a="back">Back</button>', 'Name your document');
}
function viewModal() {
  const m = modal; const kind = /^image\//.test(m.d.mime) ? 'img' : /^text\//.test(m.d.mime) ? 'txt' : 'other';
  const body = kind === 'img' ? '<img class="preview" src="' + viewUrl + '" alt="' + esc(m.d.title) + '">' : kind === 'txt' ? '<pre class="preview">' + esc(new TextDecoder().decode(m.plain)) + '</pre>' : '<p class="muted">Your document is unlocked and ready. Tap Download to save a copy.</p>';
  return sheet('<h2>' + esc(m.d.title) + '</h2><p class="note ok">' + ic('check') + ' Unlocked on your device</p>' + body + '<button class="btn primary block" data-a="download-doc">' + ic('download') + ' Download</button><button class="btn block" data-a="close">Close</button>', m.d.title);
}
function demoModal() {
  const m = modal, ppl = C.namedPeople(state), k = C.effectiveK(state);
  if (ppl.length < 2) return sheet('<h2>Try a Family Unlock</h2><p class="muted">Add at least 2 trusted people on the Family tab first, then come back to try it.</p><button class="btn primary block" data-a="close">OK</button>', 'Try a family unlock');
  return sheet('<h2>Try a Family Unlock</h2><p class="muted">Tap <strong>' + k + '</strong> trusted people to see them unlock the vault together.</p><div class="demo-people">' +
    ppl.map((p, i) => '<button class="card person pick ' + (m.sel.includes(i) ? 'on' : '') + '" data-a="demo-pick" data-i="' + i + '"><span class="avatar">' + esc(p.name.trim()[0].toUpperCase()) + '</span><span class="grow"><strong>' + esc(p.name.trim()) + '</strong><span class="muted">' + esc(p.role) + '</span></span>' + (m.sel.includes(i) ? ic('check') : '') + '</button>').join('') + '</div>' +
    (m.msg ? '<p class="note ' + (m.ok ? 'ok' : 'warn') + '">' + (m.ok ? ic('check') + ' ' : '') + m.msg + '</p>' : '') +
    '<div class="row2"><button class="btn" data-a="demo-reset">Start again</button><button class="btn primary" data-a="close">Done</button></div>', 'Try a family unlock');
}
async function demoPick(i) {
  const m = modal; if (m.ok) return;
  m.sel = m.sel.includes(i) ? m.sel.filter((x) => x !== i) : [...m.sel, i];
  const ppl = C.namedPeople(state), k = C.effectiveK(state);
  m.ok = false;
  if (m.sel.length === 0) m.msg = '';
  else if (m.sel.length < k) {
    let note = m.sel.length + ' of ' + k + ' — not enough yet. One person alone can never unlock the vault.';
    if (m.sel.length >= 2) { // genuinely try combining too few shares
      try { const g = await makeShares(); const wrong = E.combineShares(m.sel.map((x) => g.shares[x])); if (E.bytesToHex(wrong) === E.bytesToHex(g.key)) throw new Error('unexpected'); note += ' (We tried — the vault stayed locked.)'; } catch { /* ignore */ }
    }
    m.msg = note;
  } else {
    try {
      const g = await makeShares();
      const key = E.combineShares(m.sel.map((x) => g.shares[x]));
      if ((await E.keyFingerprint(key)) !== state.keyFingerprint) throw new Error('mismatch');
      let what = 'Vault unlocked.';
      if (state.docs.length) { const doc = state.docs[0]; const ct = await getBlob(doc.id); const plain = await E.decryptBytesAesGcm(ct, doc.iv, key); what = 'Vault unlocked — “' + esc(doc.title) + '” opened (' + C.formatSize(plain.length) + ').'; }
      m.ok = true; m.msg = esc(m.sel.map((x) => ppl[x].name.trim()).join(' and ')) + ' unlocked the vault together. ' + what;
    } catch { m.msg = 'That did not work. Please try again.'; }
  }
  render();
}
function checkoutModal() {
  const p = C.PLANS.find((x) => x.id === selectedPlan);
  if (modal.done) return sheet('<div class="success"><span class="big-check">' + ic('check') + '</span><h2>Demo complete</h2><p class="muted"><strong>' + p.name + '</strong> chosen. This was a demo — nothing was charged and no payment details were collected.</p><button class="btn primary block" data-a="close">Done</button></div>', 'Demo complete');
  return sheet('<h2>Demo checkout</h2><p class="note warn">Demo preview — no real payment taken. Please do not type any card details anywhere in this app.</p><div class="card summary"><strong>' + p.name + '</strong><span class="muted">' + p.blurb + '</span><ul class="plain">' + p.points.map((x) => '<li>' + ic('check', 'inl') + ' ' + x + '</li>').join('') + '</ul><div class="row"><span>Example price</span><strong>' + C.aud(p.priceAud) + ' AUD / month</strong></div></div>' +
    '<p class="fine">Real payments will run through a licensed Australian payment partner, with a 14-day cancellation (cooling-off) window.</p><button class="btn primary big block" data-a="confirm-checkout">Confirm demo checkout</button><button class="link center" data-a="close">Cancel</button>', 'Demo checkout');
}
function installModal() {
  return sheet('<h2>Install Vault &amp; Key</h2><ol class="steps"><li><strong>Android (Chrome):</strong> tap the ⋮ menu, then <em>Install app</em> (or <em>Add to Home screen</em>).</li><li><strong>iPhone (Safari):</strong> tap the Share button, then <em>Add to Home Screen</em>.</li><li><strong>Computer:</strong> click the install icon at the right of the address bar.</li></ol><button class="btn primary block" data-a="close">Got it</button>', 'Install');
}
function restoreModal() {
  const m = modal;
  const out = m.found ? '<ul class="docs card">' + m.found.map((f, i) => '<li class="doc"><span class="doc-ic">' + ic('file') + '</span><div class="doc-main"><strong>' + esc(f.title) + '</strong><span class="muted">' + (f.ok ? 'Unlocked' : 'Opened, but could not be checked') + '</span></div><button class="btn small primary" data-a="restore-dl" data-i="' + i + '">Download</button></li>').join('') + '</ul>' : '';
  return sheet('<h2>Restore on a new phone</h2><p class="muted">Choose the encrypted backup file, then paste the recovery codes from ' + (m.k || 'enough') + ' trusted people (one per line).</p>' +
    '<label class="btn block filebtn">' + ic('file') + ' ' + (m.backup ? 'Backup chosen ✓' : 'Choose backup file') + '<input id="backup" type="file" accept=".json,application/json" hidden></label>' +
    '<label class="field"><span>Recovery codes</span><textarea data-in="codes" rows="4" placeholder="One code per line" spellcheck="false">' + esc(m.codes || '') + '</textarea></label>' +
    (m.err ? '<p class="note warn">' + m.err + '</p>' : '') + out + '<button class="btn primary block" data-a="do-restore">Unlock my documents</button>', 'Restore');
}
function confirmModal() {
  return sheet('<h2>Remove “' + esc(modal.d.title) + '”?</h2><p class="muted">This deletes the locked copy from this device. You can’t undo this.</p><div class="row2"><button class="btn" data-a="close">Keep it</button><button class="btn danger" data-a="do-remove">Remove</button></div>', 'Remove document');
}
const MODALS = { lock: lockModal, view: viewModal, demo: demoModal, checkout: checkoutModal, install: installModal, restore: restoreModal, confirm: confirmModal };

/* ---------- render ---------- */
const VIEWS = { home: homeView, vault: vaultView, family: familyView, plan: planView };
const TABS = [['home', 'Home', 'home'], ['vault', 'Vault', 'lock'], ['family', 'Family', 'users'], ['plan', 'Plan', 'card']];
function render() {
  $('#view').innerHTML = VIEWS[tab]();
  $('#tabs').innerHTML = TABS.map((t) => '<button class="tab ' + (tab === t[0] ? 'on' : '') + '" data-a="tab" data-t="' + t[0] + '" aria-current="' + (tab === t[0]) + '">' + ic(t[2]) + '<span>' + t[1] + '</span></button>').join('');
  $('#modal').innerHTML = modal ? MODALS[modal.type]() : '';
  document.body.classList.toggle('noscroll', !!modal);
  if (modal) $('#toast').classList.add('hidden');
  applyTheme();
}
function closeModal() { if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl = null; } modal = null; render(); }
const openLock = () => { modal = { type: 'lock', step: 1, cat: 'will' }; render(); };
async function install() {
  if (deferredPrompt) { deferredPrompt.prompt(); const r = await deferredPrompt.userChoice.catch(() => null); deferredPrompt = null; if (r && r.outcome === 'accepted') { state.installed = true; save(); render(); } return; }
  if (isStandalone()) { toast('Vault & Key is already installed.'); return; }
  modal = { type: 'install' }; render();
}

const actions = {
  tab: (el) => { tab = el.dataset.t; modal = null; render(); $('#view').scrollTop = 0; },
  'dismiss-welcome': () => { setFlag('welcome_dismissed', '1'); render(); },
  'open-lock': openLock,
  'go-family': () => { tab = 'family'; render(); },
  install,
  filter: (el) => { filter = el.dataset.f; render(); },
  'pick-cat': (el) => { modal.cat = el.dataset.id; render(); },
  'use-sample': () => { const s = C.SAMPLE_DOCS.find((x) => x.cat === modal.cat) || C.SAMPLE_DOCS[0]; modal = { ...modal, step: 2, cat: s.cat, title: s.title, name: s.title + '.txt', mime: 'text/plain', bytes: new TextEncoder().encode(s.text) }; render(); },
  back: () => { modal.step = 1; render(); },
  'do-lock': async (el) => {
    el.disabled = true;
    const title = (modal.title || '').trim() || 'My document';
    try { await lockDocument({ title, cat: modal.cat, name: modal.name, mime: modal.mime, bytes: modal.bytes }); modal = { type: 'lock', done: true, title }; render(); }
    catch { toast('That didn’t work. Please try again.'); el.disabled = false; }
  },
  'open-doc': async (el) => {
    try { const { d, plain } = await openDocument(el.dataset.id); if (viewUrl) URL.revokeObjectURL(viewUrl); viewUrl = URL.createObjectURL(new Blob([plain], { type: d.mime || 'application/octet-stream' })); modal = { type: 'view', d, plain }; render(); }
    catch { toast('This document could not be opened on this device.'); }
  },
  'download-doc': () => download(modal.d.name || modal.d.title, modal.plain, modal.d.mime || 'application/octet-stream'),
  'remove-doc': (el) => { modal = { type: 'confirm', d: state.docs.find((x) => x.id === el.dataset.id) }; render(); },
  'do-remove': async () => { const id = modal.d.id; await delBlob(id).catch(() => {}); state.docs = state.docs.filter((x) => x.id !== id); save(); closeModal(); toast('Removed.'); },
  'add-person': () => { state.people.push({ id: 'p' + Date.now().toString(36), role: 'Family or friend', name: '' }); save(); render(); },
  'remove-person': (el) => { state.people = state.people.filter((p) => p.id !== el.dataset.id); save(); render(); },
  'set-k': (el) => { state.k = Number(el.dataset.k); save(); render(); },
  'save-sheet': async () => { if (await saveRecoverySheet()) { toast('Saved. Keep your sheet and backup somewhere safe.'); render(); } },
  'demo-unlock': () => { modal = { type: 'demo', sel: [], msg: '', ok: false }; render(); },
  'demo-pick': (el) => demoPick(Number(el.dataset.i)),
  'demo-reset': () => { modal.sel = []; modal.msg = ''; modal.ok = false; render(); },
  'pick-plan': (el) => { selectedPlan = el.dataset.id; render(); },
  checkout: () => { modal = { type: 'checkout' }; render(); },
  'confirm-checkout': () => { state.plan = selectedPlan; save(); modal = { type: 'checkout', done: true }; render(); },
  restore: () => { modal = { type: 'restore', codes: '' }; render(); },
  'do-restore': async () => {
    const m = modal; m.err = '';
    try {
      if (!m.backup) throw new Error('Please choose your backup file first.');
      const codes = (m.codes || '').split(/\s+/).map((x) => x.trim()).filter(Boolean);
      if (!codes.length) throw new Error('Please paste the recovery codes.');
      const res = await E.recoverFromKit(m.backup, codes).catch((e) => { throw new Error(/Need/.test(e.message) ? 'You need more codes — ' + e.message.replace('shares', 'codes') + '.' : 'Those codes don’t match this backup.'); });
      m.found = res.map((r) => { const meta = m.backup.documents.find((d) => d.id === r.id) || {}; return { title: r.title, bytes: r.bytes, ok: r.digestOk, name: meta.name || r.title, mime: meta.mime || 'application/octet-stream' }; });
      if (!m.found.length) m.err = 'No documents were in this backup.';
    } catch (e) { m.err = esc(e.message); }
    render();
  },
  'restore-dl': (el) => { const f = modal.found[Number(el.dataset.i)]; download(f.name, f.bytes, f.mime); },
  close: closeModal,
  'close-bg': (el, ev) => { if (ev.target === el) closeModal(); },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el) return;
  if (el.dataset.a === 'close-bg' && ev.target !== el) return;
  const fn = actions[el.dataset.a]; if (fn) fn(el, ev);
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'q') { query = t.value; $('#doc-list').innerHTML = docListHtml(C.filterDocs(state.docs, filter, query)); }
  else if (t.dataset.in === 'lock-title') modal.title = t.value;
  else if (t.dataset.in === 'codes') modal.codes = t.value;
});
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.dataset.in === 'owner') { state.ownerName = t.value.trim(); save(); }
  else if (t.dataset.in === 'person') { const p = state.people.find((x) => x.id === t.dataset.id); if (p) { p.name = t.value.trim(); save(); render(); } }
  else if (t.id === 'file' && t.files[0]) {
    const f = t.files[0];
    if (f.size > 50 * 1024 * 1024) { toast('That file is over 50 MB. Please choose a smaller one.'); return; }
    modal = { ...modal, step: 2, name: f.name, mime: f.type || 'application/octet-stream', title: f.name.replace(/\.[^.]+$/, ''), bytes: new Uint8Array(await f.arrayBuffer()) }; render();
  } else if (t.id === 'backup' && t.files[0]) {
    try { modal.backup = JSON.parse(await t.files[0].text()); if (modal.backup.schema !== 'vault-and-key.backup.v1') throw new Error('x'); modal.k = modal.backup.needed; modal.err = ''; }
    catch { modal.backup = null; modal.err = 'That doesn’t look like a Vault &amp; Key backup file.'; }
    render();
  }
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && modal) closeModal(); });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });
window.addEventListener('appinstalled', () => { state.installed = true; save(); render(); toast('Installed. Find Vault & Key on your home screen.'); });
document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-theme-pick]'); if (b) { setFlag('theme', C.normaliseTheme(b.dataset.themePick)); render(); } });

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
