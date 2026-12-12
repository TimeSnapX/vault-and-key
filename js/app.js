// Vault & Key — UI. Real crypto from vault-engine.js; chain and payments are simulated.
import * as E from './vault-engine.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const g2 = (n) => Number(n).toFixed(2);
const g4 = (n) => Number(n).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0');
const aud = (n) => 'A$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let state = load();
let tab = 'start';
let proMode = false;
let walletOpen = false;
let selectedPass = state.passId || 'document';
let sessionShares = [];          // shown once after issue; never persisted
const unlocked = new Map();      // docId -> { bytes, mime } (session only)
const photos = [];               // { name, url, bytes } (session only)
const ui = { owner: state.ownerLabel || '', category: E.DOC_CATEGORIES[0], policy: '12-month heir timelock', gLabel: '', gRole: 'Family', claimShares: '', kitShares: '', k: String(state.threshold.k), kitEncrypted: true, manifestDoc: '' };
let kitFileText = '';
let recovered = [];
let pendingFiles = [];
let pendingPhotos = [];
let manifestShown = false;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(E.STORAGE_KEY) || 'null');
    if (s && s.version === 1) return Object.assign(E.newState(), s);
  } catch (e) { /* fall through */ }
  return E.newState();
}
function save() { localStorage.setItem(E.STORAGE_KEY, JSON.stringify(state)); }
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (err ? ' err' : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), 4200);
}
function download(name, data, mime) {
  const url = URL.createObjectURL(new Blob([data], { type: mime || 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const tier = () => E.getVaultTier(state.stakedCarb, state.accountClass);
const devKey = () => (state.deviceKeyHex ? E.hexToBytes(state.deviceKeyHex) : null);
const blockLabel = () => 'Block #' + (1000 + state.ledger.length + 1);
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message || String(e), true); } render(); };

/* ---------- actions ---------- */
async function issueShares(key, k, roster) {
  const raw = E.splitSecret(key, k, roster.length);
  state.threshold = { k, n: roster.length };
  state.guardians = [];
  sessionShares = [];
  for (let i = 0; i < roster.length; i++) {
    const enc = E.encodeShare(raw[i], k);
    state.guardians.push({ label: roster[i].label, role: roster[i].role, x: raw[i].x, fingerprint: (await E.sha256Hex(raw[i].data)).slice(0, 12) });
    sessionShares.push({ label: roster[i].label, role: roster[i].role, enc });
  }
  state.keyFingerprint = await E.keyFingerprint(key);
}
const DEFAULT_ROSTER = [{ label: 'Spouse / Family', role: 'Family' }, { label: 'Family Solicitor', role: 'Solicitor' }, { label: 'Hardware Guardian', role: 'Hardware' }];

async function createVault() {
  if (!tier().eligible) throw new Error('Choose a Vault Pass first (minimum 10 CARB stake).');
  if (state.vaultCreated) return;
  E.chargeTx(state, 'VaultCreateTx', 'Vault created');
  const key = E.generateVaultKey();
  state.deviceKeyHex = E.bytesToHex(key);
  await issueShares(key, 2, DEFAULT_ROSTER);
  state.vaultCreated = true;
  save();
}
const checkout = guard(async () => {
  const q = E.applyAudCheckout(state, selectedPass);
  await createVault();
  save();
  toast('Paid ' + aud(q.totalAud) + ' (simulated). ' + state.stakedCarb + ' CARB staked, vault created.');
  tab = 'docs';
});
const directStake = guard(async () => { E.applyDirectStake(state, selectedPass); save(); toast(state.stakedCarb + ' CARB staked (simulated). GRAPH starts after the 48 h warmup.'); });
const warmup = guard(async () => { const d = E.simulateWarmupClaim(state); save(); toast('Warmup done. First daily drop: +' + d + ' GRAPH (Era-0 model estimate, not a promise).'); });
const makeVault = guard(async () => { await createVault(); toast('Vault created (-0.10 GRAPH).'); });

const sealDocs = guard(async () => {
  if (!state.vaultCreated) throw new Error('Create your vault first (Get Started).');
  if (!pendingFiles.length) throw new Error('Choose a file to seal.');
  const limit = tier().id === 'document' ? 50 : Infinity;
  for (const f of pendingFiles) {
    if (state.docs.length >= limit) throw new Error('Document Vault Pass holds up to 50 documents.');
    if (f.size > 1_500_000) throw new Error(f.name + ' is over the 1.5 MB prototype limit.');
    const plain = new Uint8Array(await f.arrayBuffer());
    E.chargeTx(state, 'VaultSealTx', f.name);
    const enc = await E.encryptBytesAesGcm(plain, devKey());
    state.docs.push({ id: 'doc-' + (state.docs.length + 1) + '-' + Date.now().toString(36), title: f.name, category: ui.category, policy: ui.policy, mime: f.type || 'application/octet-stream', sizeBytes: plain.length, digest: await E.sha256Hex(plain), ivHex: enc.ivHex, ciphertextB64: E.bytesToBase64(enc.ciphertext), sealedAt: blockLabel() });
  }
  pendingFiles = [];
  save();
  toast('Sealed with AES-256-GCM (-0.05 GRAPH each).');
});
const unlockDoc = guard(async (id) => {
  const d = state.docs.find((x) => x.id === id);
  E.chargeTx(state, 'VaultUnlockTx', d.title);
  const bytes = await E.decryptBytesAesGcm(E.base64ToBytes(d.ciphertextB64), d.ivHex, devKey());
  if ((await E.sha256Hex(bytes)) !== d.digest) throw new Error('Digest mismatch — document was altered.');
  unlocked.set(id, { bytes, mime: d.mime });
  save();
  toast('Unlocked (-0.10 GRAPH). Digest verified.');
});
const relock = (id) => { unlocked.delete(id); toast('Re-locked on this device (0 GRAPH).'); render(); };
const heartbeat = guard(async () => { E.chargeTx(state, 'VaultHeartbeatTx', 'Heir timelock reset'); state.heartbeatAt = new Date().toISOString(); save(); toast('Heartbeat sent (-0.01 GRAPH). Heir timelock reset.'); });

const rotate = guard(async (roster, why) => {
  if (!state.vaultCreated) throw new Error('Create your vault first.');
  const k = Math.min(Number(ui.k) || 2, roster.length);
  if (roster.length > tier().maxGuardians) throw new Error(tier().name + ' allows up to ' + tier().maxGuardians + ' guardians.');
  if (roster.length < 2) throw new Error('Need at least 2 guardians.');
  E.chargeTx(state, 'VaultKeyRotateTx', why);
  const old = devKey();
  const fresh = E.generateVaultKey();
  for (const d of state.docs) {   // re-encrypt everything under the new key
    const plain = await E.decryptBytesAesGcm(E.base64ToBytes(d.ciphertextB64), d.ivHex, old);
    const enc = await E.encryptBytesAesGcm(plain, fresh);
    d.ivHex = enc.ivHex; d.ciphertextB64 = E.bytesToBase64(enc.ciphertext);
  }
  unlocked.clear();
  state.deviceKeyHex = E.bytesToHex(fresh);
  await issueShares(fresh, k, roster);
  save();
  toast('New key + ' + k + '-of-' + roster.length + ' shares issued (-0.50 GRAPH). Old shares no longer work.');
});
const addGuardian = () => {
  if (!ui.gLabel.trim()) return toast('Name the guardian first.', true);
  rotate(state.guardians.map((g) => ({ label: g.label, role: g.role })).concat([{ label: ui.gLabel.trim(), role: ui.gRole }]), 'Guardian added: ' + ui.gLabel.trim());
  ui.gLabel = '';
};
const removeGuardian = (i) => rotate(state.guardians.filter((_, j) => j !== i).map((g) => ({ label: g.label, role: g.role })), 'Guardian removed');
const lines = (t) => t.split(/\s+/).filter(Boolean);
const heirClaim = guard(async () => {
  const key = await E.recoverVaultKey(lines(ui.claimShares), state.keyFingerprint);
  E.chargeTx(state, 'VaultHeirClaimTx', 'Heir claim with ' + lines(ui.claimShares).length + ' shares');
  for (const d of state.docs) {
    const bytes = await E.decryptBytesAesGcm(E.base64ToBytes(d.ciphertextB64), d.ivHex, key);
    unlocked.set(d.id, { bytes, mime: d.mime });
  }
  save();
  toast('Heir claim accepted (-0.50 GRAPH). ' + state.docs.length + ' document(s) opened in the Documents tab.');
});
const loseDevice = () => { state.deviceKeyHex = null; unlocked.clear(); save(); toast('Device key wiped (simulated lost phone). Restore with your guardians’ shares.'); render(); };
const restoreDevice = guard(async () => {
  const key = await E.recoverVaultKey(lines(ui.claimShares), state.keyFingerprint);
  E.chargeTx(state, 'VaultRestoreTx', 'Device restore');
  state.deviceKeyHex = E.bytesToHex(key);
  save();
  toast('Device restored (-0.50 GRAPH). Vault is usable again.');
});
const downloadKit = guard(async () => {
  if (!state.vaultCreated) throw new Error('Create your vault first.');
  const kit = E.buildRecoveryKit({ ownerLabel: ui.owner, stakedCarb: state.stakedCarb, threshold: state.threshold, guardians: state.guardians, keyFingerprintHex: state.keyFingerprint, docs: state.docs, includeEncrypted: ui.kitEncrypted });
  download('vault-and-key-recovery-kit.json', JSON.stringify(kit, null, 2), 'application/json');
  toast('Recovery kit downloaded. It contains no keys or shares — store it offline.');
});
const recoverKit = guard(async () => {
  if (!kitFileText) throw new Error('Choose your recovery kit file first.');
  recovered = await E.recoverFromKit(JSON.parse(kitFileText), lines(ui.kitShares));
  if (!recovered.length) throw new Error('This kit has no embedded documents. Re-download it with encrypted documents included.');
  toast('Recovered ' + recovered.length + ' document(s) offline. No GRAPH used.');
});
const sealPhotos = guard(async () => {
  if (!tier().photoEnabled) throw new Error('Photo Cold Drive needs a Family Archive Pass (50 CARB) or Estate Vault Pass (250 CARB).');
  if (!pendingPhotos.length) throw new Error('Choose photos first.');
  if (pendingPhotos.length > E.PHOTO_BATCH_MAX) throw new Error('A batch holds up to 1,000 photos.');
  E.chargeTx(state, 'PhotoBatchSealTx', pendingPhotos.length + ' photo(s)');
  const leaves = []; let total = 0;
  for (const f of pendingPhotos) {
    const plain = new Uint8Array(await f.arrayBuffer());
    const enc = await E.encryptBytesAesGcm(plain, devKey());
    leaves.push(await E.sha256Hex(enc.ciphertext));
    total += plain.length;
    photos.push({ name: f.name, url: URL.createObjectURL(f) });
  }
  state.photoBatches.push({ count: pendingPhotos.length, bytes: total, root: await E.merkleRoot(leaves), sealedAt: blockLabel() });
  pendingPhotos = [];
  save();
  toast('Batch sealed (-0.25 GRAPH). Merkle root anchored (simulated). Browsing stays free.');
});
const faucet = () => { state.graph = E.fromAtomic(E.toAtomic(state.graph) + E.toAtomic(5)); save(); toast('Added 5.00 demo GRAPH (prototype only — real GRAPH comes from the starter bundle and staking).'); render(); };
const resetAll = () => { if (confirm('Erase all prototype data on this device?')) { localStorage.removeItem(E.STORAGE_KEY); state = E.newState(); sessionShares = []; unlocked.clear(); photos.length = 0; selectedPass = 'document'; tab = 'start'; render(); } };

/* ---------- views ---------- */
function metrics() {
  const t = tier();
  const items = [
    ['Vault Pass', state.passId ? t.name : 'None yet', state.stakedCarb + ' CARB staked'],
    ['GRAPH fuel', g2(state.graph), state.starterGraphGranted ? 'incl. ' + g2(state.starterGraphGranted) + ' starter' : 'pay-per-action fuel'],
    ['Documents sealed', String(state.docs.length), t.id === 'document' ? 'of 50' : 'unlimited'],
    ['Key shares', state.guardians.length ? state.threshold.k + '-of-' + state.threshold.n : '—', state.vaultCreated ? 'fingerprint ' + state.keyFingerprint.slice(0, 8) : 'created with your vault'],
  ];
  $('#status').innerHTML = items.map((m) => '<div class="card metric"><div class="l">' + esc(m[0]) + '</div><div class="v">' + esc(m[1]) + '</div><div class="s">' + esc(m[2]) + '</div></div>').join('');
}
const TABS = [['start', 'Get Started'], ['docs', 'Documents'], ['keys', 'Keys & Recovery'], ['photos', 'Photo Cold Drive'], ['ledger', 'Audit & Burn Ledger']];
function tabs() {
  $('#tabs').innerHTML = TABS.map((t) => '<button class="tab' + (t[0] === tab ? ' active' : '') + '" data-a="tab" data-v="' + t[0] + '" type="button">' + t[1] + '</button>').join('');
}
function viewStart() {
  const passes = Object.values(E.PASSES).map((p) => {
    const q = E.quoteAudVaultPass(p.carb);
    const blurb = p.id === 'document' ? 'Up to 50 critical documents, heir timelock, offline recovery kit.' : p.id === 'family' ? '250 GB Photo Cold Drive + up to 5 guardians.' : '2 TB Photo Cold Drive + up to 7 guardians (M-of-N).';
    return '<button class="card pass' + (selectedPass === p.id ? ' sel' : '') + '" data-a="pass" data-v="' + p.id + '" type="button"><b>' + p.name + '</b><div class="price">' + (state.mode === 'family' ? aud(q.totalAud) : p.carb + ' CARB') + '</div><div class="muted" style="font-size:.8rem">' + p.carb + ' CARB staked' + (p.photoQuotaGb ? ' · ' + (p.photoQuotaGb >= 1024 ? '2 TB' : p.photoQuotaGb + ' GB') + ' photos' : '') + '</div><div style="font-size:.84rem;margin-top:6px">' + blurb + '</div></button>';
  }).join('');
  const p = E.PASSES[selectedPass];
  const q = E.quoteAudVaultPass(p.carb);
  const family = state.mode === 'family';
  const founder = state.accountClass === 'FounderNonStakeable';
  let checkoutHtml;
  if (family) {
    checkoutHtml = '<h3>Your quote (' + p.name + ')</h3><div class="tablewrap"><table><tr><td>' + p.carb + ' CARB (staked for you)</td><td>' + aud(q.carbAud) + '</td></tr><tr><td>1.00 GRAPH Day-0 starter fuel</td><td>' + aud(q.starterGraphAud) + '</td></tr><tr><td>Licensed on-ramp fee (2.5%)</td><td>' + aud(q.onRampFeeAud) + '</td></tr><tr><td><b>Total</b></td><td><b>' + aud(q.totalAud) + '</b></td></tr></table></div>' +
      '<p class="muted" style="font-size:.8rem">Illustrative rates (A$5.00 / CARB, A$0.50 / GRAPH). The 1.00 GRAPH bridges the 48 h staking warm-up so you can create your vault, seal ten documents and test an unlock on minute one.</p>' +
      '<div class="row"><button class="btn primary" data-a="checkout" type="button"' + (founder ? ' disabled' : '') + '>' + (state.passId ? 'Pay again / upgrade (simulated)' : 'Pay ' + aud(q.totalAud) + ' with card or bank transfer (simulated)') + '</button></div>' +
      '<div class="note">One click, simulated. In production a licensed third-party on-ramp collects payment and ID checks on its own page — Vault & Key never sees your card, bank or ID details.</div>';
  } else {
    checkoutHtml = '<h3>Direct CARB mode</h3><p class="muted" style="font-size:.88rem">You already hold CARB. Stake ' + p.carb + ' CARB from your own wallet. Direct mode has no starter fuel: GRAPH starts after the 48 h warm-up.</p><div class="row"><button class="btn primary" data-a="stake" type="button"' + (founder ? ' disabled' : '') + '>Stake ' + p.carb + ' CARB (simulated)</button>' +
      '<button class="btn" data-a="warmup" type="button"' + (state.stakedCarb ? '' : ' disabled') + '>Fast-forward 48 h warm-up + first claim</button>' +
      '<button class="btn" data-a="mkvault" type="button"' + (state.stakedCarb && !state.vaultCreated ? '' : ' disabled') + '>Create vault (-0.10 GRAPH)</button></div>';
  }
  const wallet = walletOpen ? '<pre>' + esc(JSON.stringify({ wallet: 'carb1… non-custodial embedded wallet (you hold the keys)', custody: 'self — passkey + Offline Family Recovery Kit', staked_carb: state.stakedCarb, graph_balance: state.graph, key_fingerprint: state.keyFingerprint, exit: 'Export any time; standard ' + E.UNBONDING_DAYS + '-day unbonding applies to staked CARB' }, null, 2)) + '</pre>' : '';
  return '<div class="card"><h2>Protect what matters most</h2><p class="muted">Seal wills, deeds and certificates with encryption that stays safe even against future quantum computers — and split the key between people you trust, so your family is never locked out.</p>' +
    '<div class="row"><label>Mode<select data-a="mode"><option value="family"' + (family ? ' selected' : '') + '>Family Mode (pay in AUD)</option><option value="direct"' + (!family ? ' selected' : '') + '>Direct CARB Mode (Pro)</option></select></label>' +
    '<label>Your name (for the recovery kit)<input type="text" data-a="owner" value="' + esc(ui.owner) + '" placeholder="e.g. The Kenny Family"></label></div></div>' +
    '<div class="grid c3">' + passes + '</div><div class="card">' + checkoutHtml +
    '<div class="row"><label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-a="pro"' + (proMode ? ' checked' : '') + '> Pro options (account class)</label>' +
    (proMode ? '<label>Account class (invariant I7)<select data-a="class"><option value="Public"' + (!founder ? ' selected' : '') + '>Public</option><option value="FounderNonStakeable"' + (founder ? ' selected' : '') + '>Founder allocation (non-stakeable)</option></select></label>' : '') + '</div>' +
    (founder ? '<div class="note warn">Founder allocation is non-stakeable (I7), so it cannot buy or hold a Vault Pass.</div>' : '') + '</div>' +
    '<div class="card"><h3 style="margin-top:0">Before you start — plain English</h3><ul class="plain"><li>Vault & Key holds no money and no keys for you. Zero team custody of fiat or keys.</li><li>Leaving: export your wallet any time. Staked CARB takes the standard ' + E.UNBONDING_DAYS + '-day unbonding period to release.</li><li>No promises about yield or price. CARB and GRAPH can go up or down; GRAPH is fuel, not an investment.</li><li>Prototype: payments and blockchain actions here are simulated. Not financial or legal advice — get a solicitor for your will.</li></ul>' +
    '<div class="row"><label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-a="wallet"' + (walletOpen ? ' checked' : '') + '> View / Export Underlying Carbyne Wallet</label></div>' + wallet + '<div class="row"><button class="btn small" data-a="faucet" type="button">Add 5.00 demo GRAPH (prototype only)</button><button class="btn small" data-a="reset" type="button">Reset prototype data</button></div></div>';
}
function viewDocs() {
  const rows = state.docs.map((d) => {
    const u = unlocked.get(d.id);
    let body = '';
    if (u) {
      const isText = /^text\//.test(d.mime) || /\.(txt|md|json|csv)$/i.test(d.title);
      body = (isText ? '<pre>' + esc(new TextDecoder().decode(u.bytes).slice(0, 1500)) + '</pre>' : '') + '<div class="row"><button class="btn small" data-a="save" data-v="' + d.id + '" type="button">Download decrypted</button><button class="btn small" data-a="relock" data-v="' + d.id + '" type="button">Re-lock (0 GRAPH)</button></div>';
    }
    return '<div class="card"><div class="row" style="margin:0;justify-content:space-between"><div><b>' + esc(d.title) + '</b><div class="muted" style="font-size:.8rem">' + esc(d.category) + ' · ' + d.sizeBytes + ' B · ' + esc(d.policy) + '</div><div class="muted" style="font-size:.72rem">sha256 ' + d.digest.slice(0, 16) + '… · ' + d.sealedAt + '</div></div><span class="pill ' + (u ? 'open' : 'sealed') + '">' + (u ? 'Unlocked' : 'Sealed') + '</span></div>' +
      '<div class="row">' + (u ? '' : '<button class="btn small" data-a="unlock" data-v="' + d.id + '" type="button">Unlock (-0.10 GRAPH)</button>') + '<button class="btn small" data-a="manifest" data-v="' + d.id + '" type="button">Manifest</button></div>' + body + '</div>';
  }).join('');
  const sel = state.docs.find((d) => d.id === ui.manifestDoc);
  const man = sel ? '<div class="card"><h3 style="margin-top:0">On-chain manifest — ~204 B CARBYNE-VAULT-V1</h3><pre>' + esc(JSON.stringify(E.buildVaultManifest({ id: sel.id, title: sel.title, category: sel.category, digestHex: sel.digest, sizeBytes: sel.sizeBytes, policy: sel.policy }), null, 2)) + '</pre><p class="muted" style="font-size:.8rem">Only this small record goes on-chain. Your file never does.</p></div>' : '';
  return '<div class="card"><h2>Document Vault</h2><p class="muted">Pick a file, choose what it is, and seal it. It is encrypted on this device with AES-256-GCM before anything else happens. Sealing costs 0.05 GRAPH; unlocking 0.10; re-locking on this device is free.</p>' +
    '<div class="grid c2"><label>Document type<select data-a="category">' + E.DOC_CATEGORIES.map((c) => '<option' + (c === ui.category ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
    '<label>Heir policy<select data-a="policy">' + ['12-month heir timelock', '6-month heir timelock', '24-month heir timelock', 'Guardian threshold only'].map((c) => '<option' + (c === ui.policy ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label></div>' +
    '<label style="margin-top:10px">File (max 1.5 MB in this prototype)<input type="file" data-a="files"></label>' +
    '<div class="row"><button class="btn primary" data-a="seal" type="button">Seal document (-0.05 GRAPH)</button><button class="btn" data-a="beat" type="button">Send Heir Heartbeat (-0.01 GRAPH)</button></div>' +
    (state.heartbeatAt ? '<p class="muted" style="font-size:.8rem">Last heartbeat: ' + new Date(state.heartbeatAt).toLocaleString('en-AU') + '</p>' : '') +
    '<div class="note">Your files never leave this device in this prototype. Documents are sealed with a key held by your device, and that key is split among your guardians (Keys & Recovery).</div></div>' + (rows || '<div class="card muted">No documents sealed yet.</div>') + man;
}
function viewKeys() {
  const t = tier();
  const roster = state.guardians.map((g, i) => '<tr><td>' + esc(g.label) + '</td><td>' + esc(g.role) + '</td><td>#' + g.x + '</td><td>' + g.fingerprint + '</td><td><button class="btn small" data-a="rmg" data-v="' + i + '" type="button">Remove</button></td></tr>').join('');
  const shares = sessionShares.length ? '<div class="note warn">Save each share with the person it belongs to <b>now</b>. They are shown only once and are never stored by this app.</div>' + sessionShares.map((s) => '<div class="card"><b>' + esc(s.label) + '</b> <span class="muted">(' + esc(s.role) + ')</span><div class="share">' + s.enc + '</div><div class="row"><button class="btn small" data-a="copy" data-v="' + s.enc + '" type="button">Copy</button><button class="btn small" data-a="saveshare" data-v="' + esc(s.label) + '|' + s.enc + '" type="button">Download</button></div></div>').join('') : '';
  const kOpts = [2, 3, 4, 5, 6, 7].filter((k) => k <= Math.max(2, state.guardians.length)).map((k) => '<option' + (String(k) === ui.k ? ' selected' : '') + '>' + k + '</option>').join('');
  return '<div class="card"><h2>Key Storage — Guardian Key-Shares</h2><p class="muted">Your vault key is split into shares using GF(256) Shamir secret sharing. Any ' + state.threshold.k + ' of your ' + state.threshold.n + ' guardians can open the vault together; fewer than ' + state.threshold.k + ' learn nothing.</p>' +
    (state.vaultCreated ? '<div class="tablewrap"><table><tr><th>Guardian</th><th>Role</th><th>Share</th><th>Fingerprint</th><th></th></tr>' + roster + '</table></div>' +
    '<h3>Add or rotate guardians (VaultKeyRotateTx, -0.50 GRAPH)</h3><div class="grid c3"><label>Name<input type="text" data-a="glabel" value="' + esc(ui.gLabel) + '" placeholder="e.g. Aunt Sam"></label><label>Role<select data-a="grole">' + ['Family', 'Solicitor', 'Hardware', 'Friend'].map((r) => '<option' + (r === ui.gRole ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></label><label>Shares needed (K)<select data-a="k">' + kOpts + '</select></label></div>' +
    '<div class="row"><button class="btn" data-a="addg" type="button">Add guardian + re-issue shares</button><button class="btn" data-a="rotate" type="button">Rotate key + re-issue shares</button></div><p class="muted" style="font-size:.78rem">' + esc(t.name) + ' allows up to ' + t.maxGuardians + ' guardians. Rotation makes a brand-new key and re-encrypts your documents; every old share stops working.</p>' : '<div class="note">Create your vault first (Get Started) to issue guardian shares.</div>') + '</div>' + shares +
    (state.vaultCreated ? '<div class="card"><h2>Heir Claim & Device Restore</h2><p class="muted">Paste ' + state.threshold.k + ' guardian shares (one per line). The app checks them against your vault fingerprint.</p><label>Key shares<textarea data-a="claim" placeholder="VKS1-2-01-…">' + esc(ui.claimShares) + '</textarea></label>' +
    '<div class="row"><button class="btn primary" data-a="heir" type="button">Heir Claim (-0.50 GRAPH)</button><button class="btn" data-a="restore" type="button"' + (state.deviceKeyHex ? ' disabled' : '') + '>Device Restore (-0.50 GRAPH)</button><button class="btn small" data-a="lose" type="button"' + (state.deviceKeyHex ? '' : ' disabled') + '>Simulate lost phone</button></div></div>' +
    '<div class="card"><h2>Offline Family Recovery Kit</h2><p class="muted">A file your spouse or heir can use without understanding crypto. It never contains a key or a share.</p>' +
    '<label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-a="kitenc"' + (ui.kitEncrypted ? ' checked' : '') + '> Include my encrypted documents (works fully offline)</label>' +
    '<div class="row"><button class="btn primary" data-a="kit" type="button">Download recovery kit (0 GRAPH)</button></div><pre>' + esc(JSON.stringify(E.buildRecoveryKit({ ownerLabel: ui.owner, stakedCarb: state.stakedCarb, threshold: state.threshold, guardians: state.guardians, keyFingerprintHex: state.keyFingerprint, docs: state.docs, includeEncrypted: false }), null, 2).slice(0, 1400)) + '</pre>' +
    '<h3>Recover from kit (offline, free)</h3><label>Recovery kit file<input type="file" accept=".json,application/json" data-a="kitfile"></label><label style="margin-top:8px">Key shares<textarea data-a="kitshares" placeholder="VKS1-2-01-…">' + esc(ui.kitShares) + '</textarea></label><div class="row"><button class="btn" data-a="recover" type="button">Recover documents</button></div>' +
    recovered.map((r, i) => '<div class="row"><span>' + esc(r.title) + ' <span class="' + (r.digestOk ? 'ok' : 'bad') + '">' + (r.digestOk ? 'hash verified' : 'hash mismatch') + '</span></span><button class="btn small" data-a="saverec" data-v="' + i + '" type="button">Download</button></div>').join('') + '</div>' : '');
}
function viewPhotos() {
  const t = tier();
  const used = state.photoBatches.reduce((a, b) => a + b.bytes, 0);
  const quota = t.photoQuotaGb * 1e9;
  if (!t.photoEnabled) return '<div class="card"><h2>Photo Cold Drive <span class="pill">Phase 2 preview</span></h2><p class="muted">Encrypted, tamper-evident photo archive. Browsing your own photos on this device costs 0 GRAPH; sealing a batch of up to 1,000 photos costs 0.25 GRAPH and anchors one Merkle root on-chain.</p><div class="note">Included with the Family Archive Pass (50 CARB · 250 GB) and Estate Vault Pass (250 CARB · 2 TB). Your current pass: ' + esc(t.name) + '.</div></div>';
  return '<div class="card"><h2>Photo Cold Drive <span class="pill">Phase 2 preview</span></h2><p class="muted">Quota: ' + (used / 1e6).toFixed(1) + ' MB of ' + (t.photoQuotaGb >= 1024 ? '2 TB' : t.photoQuotaGb + ' GB') + ' (' + t.name + '). Browsing is free (0 GRAPH).</p><label>Choose photos<input type="file" accept="image/*" multiple data-a="photos"></label><div class="row"><button class="btn primary" data-a="sealphotos" type="button">Seal batch (-0.25 GRAPH)</button></div>' +
    (photos.length ? '<div class="thumbs">' + photos.map((p) => '<img alt="' + esc(p.name) + '" src="' + p.url + '">').join('') + '</div>' : '') + '</div>' +
    (state.photoBatches.length ? '<div class="card"><h3 style="margin-top:0">Sealed batches</h3><div class="tablewrap"><table><tr><th>Photos</th><th>Size</th><th>Merkle root</th><th>Anchor</th></tr>' + state.photoBatches.map((b) => '<tr><td>' + b.count + '</td><td>' + (b.bytes / 1e6).toFixed(2) + ' MB</td><td>' + b.root.slice(0, 20) + '…</td><td>' + b.sealedAt + '</td></tr>').join('') + '</table></div></div>' : '');
}
function viewLedger() {
  const tot = E.totalsOf(state.ledger);
  const rows = state.ledger.slice().reverse().map((e) => '<tr><td>' + e.n + '</td><td>' + e.tx + '</td><td>' + g2(e.fee) + '</td><td>' + g4(e.burnedGraph) + '</td><td>' + g4(e.carbVaultGraph) + '</td><td>' + g4(e.validatorGraph) + '</td><td class="muted">' + esc(e.note) + '</td></tr>').join('');
  return '<div class="card"><h2>On-chain audit & 50/30/20 burn ledger</h2><p class="muted">Every vault action pays a GRAPH fee: 50% burned instantly, 30% to the quarterly CARB Burn Vault, 20% to validators and delegators. (Simulated.)</p><div class="grid c3"><div><div class="muted" style="font-size:.75rem">Total fees</div><b>' + g2(E.fromAtomic(tot.fees)) + ' GRAPH</b></div><div><div class="muted" style="font-size:.75rem">Burned now (50%)</div><b class="graph">' + g4(E.fromAtomic(tot.burn)) + '</b></div><div><div class="muted" style="font-size:.75rem">CARB Burn Vault (30%) / Validators (20%)</div><b>' + g4(E.fromAtomic(tot.vault)) + ' / ' + g4(E.fromAtomic(tot.validators)) + '</b></div></div>' +
    (rows ? '<div class="tablewrap"><table><tr><th>#</th><th>Action</th><th>Fee</th><th>Burn 50%</th><th>Vault 30%</th><th>Valid. 20%</th><th>Note</th></tr>' + rows + '</table></div>' : '<div class="note">No actions yet — your first vault action will appear here.</div>') + '</div>' +
    '<div class="card"><h3 style="margin-top:0">Fee schedule (v1.1)</h3><div class="tablewrap"><table>' + Object.entries(E.VAULT_FEES).map(([k, v]) => '<tr><td>' + k + '</td><td>' + g2(v) + ' GRAPH</td></tr>').join('') + '</table></div></div>';
}
function render() {
  metrics(); tabs();
  const views = { start: viewStart, docs: viewDocs, keys: viewKeys, photos: viewPhotos, ledger: viewLedger };
  $('#view').innerHTML = views[tab]();
  const ledgerTail = tab !== 'ledger' && state.ledger.length ? '<div class="card"><b>Latest action:</b> ' + esc(state.ledger[state.ledger.length - 1].tx) + ' — ' + g2(state.ledger[state.ledger.length - 1].fee) + ' GRAPH (50% burned, 30% CARB Burn Vault, 20% validators). <button class="btn small" data-a="tab" data-v="ledger" type="button">Full ledger</button></div>' : '';
  $('#view').insertAdjacentHTML('beforeend', ledgerTail);
}

/* ---------- events ---------- */
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
  const a = el.dataset.a, v = el.dataset.v;
  const map = {
    tab: () => { tab = v; render(); }, pass: () => { selectedPass = v; render(); }, checkout, stake: directStake, warmup, mkvault: makeVault,
    seal: sealDocs, unlock: () => unlockDoc(v), relock: () => relock(v), beat: heartbeat,
    manifest: () => { ui.manifestDoc = v; render(); },
    save: () => { const d = state.docs.find((x) => x.id === v); download(d.title, unlocked.get(v).bytes, d.mime); },
    addg: addGuardian, rmg: () => removeGuardian(Number(v)), rotate: () => rotate(state.guardians.map((g) => ({ label: g.label, role: g.role })), 'Manual key rotation'),
    copy: () => navigator.clipboard.writeText(v).then(() => toast('Share copied.')),
    saveshare: () => { const [l, s] = v.split('|'); download('key-share-' + l.replace(/\W+/g, '-').toLowerCase() + '.txt', s, 'text/plain'); },
    heir: heirClaim, restore: restoreDevice, lose: loseDevice, kit: downloadKit, recover: recoverKit,
    faucet, saverec: () => download(recovered[Number(v)].title, recovered[Number(v)].bytes), sealphotos: sealPhotos, reset: resetAll,
  };
  if (map[a]) map[a]();
});
document.addEventListener('change', async (ev) => {
  const el = ev.target;
  const a = el.dataset && el.dataset.a;
  if (!a) return;
  if (a === 'mode') { state.mode = el.value; save(); render(); }
  else if (a === 'class') { state.accountClass = el.value; save(); render(); }
  else if (a === 'pro') { proMode = el.checked; render(); }
  else if (a === 'wallet') { walletOpen = el.checked; render(); }
  else if (a === 'category') ui.category = el.value;
  else if (a === 'policy') ui.policy = el.value;
  else if (a === 'grole') ui.gRole = el.value;
  else if (a === 'k') ui.k = el.value;
  else if (a === 'kitenc') ui.kitEncrypted = el.checked;
  else if (a === 'files') pendingFiles = Array.from(el.files);
  else if (a === 'photos') pendingPhotos = Array.from(el.files);
  else if (a === 'kitfile' && el.files[0]) kitFileText = await el.files[0].text();
});
document.addEventListener('input', (ev) => {
  const el = ev.target; const a = el.dataset && el.dataset.a;
  if (a === 'owner') { ui.owner = el.value; state.ownerLabel = el.value; save(); }
  else if (a === 'glabel') ui.gLabel = el.value;
  else if (a === 'claim') ui.claimShares = el.value;
  else if (a === 'kitshares') ui.kitShares = el.value;
});

/* ---------- install + service worker ---------- */
let deferredPrompt = null;
const installBtn = $('#install-btn');
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });
window.addEventListener('appinstalled', () => { installBtn.classList.add('hidden'); toast('Vault & Key installed.'); });
installBtn.addEventListener('click', async () => {
  if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; }
  else toast('In Chrome on Android: menu ⋮ → Install app. (Already installed? Open it from your home screen.)');
});
if (window.matchMedia('(display-mode: standalone)').matches) installBtn.classList.add('hidden');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});

render();
