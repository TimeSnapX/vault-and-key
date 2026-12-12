// Vault & Key — vault engine (pure ES module, no dependencies).
// Powered by Carbyne & Graphene. Prototype: all chain activity is simulated; all cryptography here is real WebCrypto + GF(256) Shamir.
export const VAULT_DOMAIN = 'CARBYNE-VAULT-V1';
export const STORAGE_KEY = 'vault_and_key_v1';
export const ATOMIC = 100_000_000; // 8 decimals

export const VAULT_FEES = Object.freeze({
  VaultCreateTx: 0.10,
  VaultSealTx: 0.05,
  VaultUnlockTx: 0.10,
  VaultHeartbeatTx: 0.01,
  PhotoBatchSealTx: 0.25,
  VaultKeyRotateTx: 0.50,
  VaultRestoreTx: 0.50,
  VaultHeirClaimTx: 0.50,
  LocalRelock: 0,
  LocalPhotoBrowse: 0,
});

export const FEE_SPLIT = Object.freeze({ instantBurn: 0.5, carbBurnVault: 0.3, validators: 0.2 });
export const MIN_STAKE_CARB = 10;
export const DAY0_STARTER_GRAPH = 1.0;
export const UNBONDING_DAYS = 14;
export const WARMUP_HOURS = 48;
export const ERA0_ANNUAL_GRAPH_POOL = 32_000_000;
export const ASSUMED_PUBLIC_STAKE_CARB = 4_500_000;
export const PHOTO_BATCH_MAX = 1000;

export const PASSES = Object.freeze({
  document: { id: 'document', name: 'Document Vault Pass', carb: 10, photoQuotaGb: 0, maxGuardians: 3 },
  family: { id: 'family', name: 'Family Archive Pass', carb: 50, photoQuotaGb: 250, maxGuardians: 5 },
  estate: { id: 'estate', name: 'Estate Vault Pass', carb: 250, photoQuotaGb: 2048, maxGuardians: 7 },
});

export const DOC_CATEGORIES = Object.freeze([
  'Will & Testament', 'Property Deed', 'Marriage Certificate', 'Divorce Decree', 'Estate Trust',
]);

/* ---------- units & fees ---------- */
export const toAtomic = (graph) => Math.round((Number(graph) || 0) * ATOMIC);
export const fromAtomic = (atomic) => Number((atomic / ATOMIC).toFixed(8));

/** 50/30/20 split in integer atomic units; validators take the rounding remainder so the sum is exact. */
export function computeFeeSplit(feeGraph) {
  const fee = toAtomic(feeGraph);
  const burn = Math.floor(fee * FEE_SPLIT.instantBurn);
  const vault = Math.floor(fee * FEE_SPLIT.carbBurnVault);
  const validators = fee - burn - vault;
  return {
    fee: fromAtomic(fee),
    burnedGraph: fromAtomic(burn),
    carbVaultGraph: fromAtomic(vault),
    validatorGraph: fromAtomic(validators),
    atomic: { fee, burn, vault, validators },
  };
}

/* ---------- tiers & eligibility (I7) ---------- */
export function getVaultTier(stakedCarb, accountClass = 'Public') {
  if (accountClass === 'FounderNonStakeable') {
    return { id: 'founder-excluded', name: 'Founder Non-Stakeable (I7 excluded)', eligible: false, photoEnabled: false, photoQuotaGb: 0, maxGuardians: 0 };
  }
  const s = Number(stakedCarb) || 0;
  if (s >= 250) return { ...PASSES.estate, eligible: true, photoEnabled: true };
  if (s >= 50) return { ...PASSES.family, eligible: true, photoEnabled: true };
  if (s >= MIN_STAKE_CARB) return { ...PASSES.document, eligible: true, photoEnabled: false };
  return { id: 'locked', name: 'Below MIN_STAKE (10 CARB)', eligible: false, photoEnabled: false, photoQuotaGb: 0, maxGuardians: 0 };
}

export function estimateAnnualGraphYield(stakedCarb, network = ASSUMED_PUBLIC_STAKE_CARB) {
  const s = Number(stakedCarb) || 0;
  if (s < MIN_STAKE_CARB || network <= 0) return 0;
  return (s / network) * ERA0_ANNUAL_GRAPH_POOL;
}

/* ---------- AUD quote (Family Mode) ---------- */
export function quoteAudVaultPass(carbRequired, audPerCarb = 5.0, onRampFeeRate = 0.025, audPerGraph = 0.5) {
  const carb = Number(carbRequired) || 0;
  const rate = Number(audPerCarb) > 0 ? Number(audPerCarb) : 5.0;
  const starterGraphAud = Number((DAY0_STARTER_GRAPH * audPerGraph).toFixed(2));
  const carbAud = Number((carb * rate).toFixed(2));
  const subtotalAud = Number((carbAud + starterGraphAud).toFixed(2));
  const onRampFeeAud = Number((subtotalAud * onRampFeeRate).toFixed(2));
  const totalAud = Number((subtotalAud + onRampFeeAud).toFixed(2));
  return { carbRequired: carb, carbAud, starterGraph: DAY0_STARTER_GRAPH, starterGraphAud, audPerCarb: rate, subtotalAud, onRampFeeAud, totalAud };
}

/* ---------- bytes helpers ---------- */
export const bytesToHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 || /[^0-9a-f]/i.test(hex)) throw new Error('Invalid hex');
  return new Uint8Array(hex.match(/.{2}/g)?.map((h) => parseInt(h, 16)) ?? []);
}
export function bytesToBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function base64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/* ---------- WebCrypto: SHA-256 + AES-256-GCM ---------- */
export async function sha256Bytes(buffer) {
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', buffer));
}
export async function sha256Hex(buffer) {
  return bytesToHex(await sha256Bytes(buffer));
}
export function generateVaultKey() {
  return globalThis.crypto.getRandomValues(new Uint8Array(32));
}
export async function keyFingerprint(keyBytes) {
  return (await sha256Hex(keyBytes)).slice(0, 16);
}
export async function encryptBytesAesGcm(plainBytes, keyBytes) {
  if (keyBytes.length !== 32) throw new Error('AES-256-GCM needs a 32-byte key');
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await globalThis.crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  return { ivHex: bytesToHex(iv), ciphertext: new Uint8Array(ct) };
}
export async function decryptBytesAesGcm(ciphertext, ivHex, keyBytes) {
  const key = await globalThis.crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const pt = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: hexToBytes(ivHex) }, key, ciphertext);
  return new Uint8Array(pt);
}

/* ---------- GF(256) Shamir K-of-N (AES field, poly 0x11b, generator 3) ---------- */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    let x2 = x << 1;
    if (x2 & 0x100) x2 ^= 0x11b;
    x = x2 ^ x; // multiply by generator 3
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
export const gfAdd = (a, b) => a ^ b;
export const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);
export function gfInv(a) {
  if (a === 0) throw new Error('No inverse of 0 in GF(256)');
  return EXP[255 - LOG[a]];
}
export const gfDiv = (a, b) => gfMul(a, gfInv(b));

/** Split secret bytes into n shares; any k reconstruct it, k-1 reveal nothing. Returns [{x, data}] with x in 1..n. */
export function splitSecret(secret, k, n) {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 2 || n < k || n > 255) throw new Error('Need 2 <= K <= N <= 255');
  const shares = Array.from({ length: n }, (_, i) => ({ x: i + 1, data: new Uint8Array(secret.length) }));
  const coeffs = new Uint8Array(k - 1);
  for (let b = 0; b < secret.length; b++) {
    globalThis.crypto.getRandomValues(coeffs);
    for (const sh of shares) {
      // Horner evaluation: secret + c1*x + c2*x^2 + ...
      let y = 0;
      for (let j = k - 2; j >= 0; j--) y = gfMul(y, sh.x) ^ coeffs[j];
      sh.data[b] = gfMul(y, sh.x) ^ secret[b];
    }
  }
  return shares;
}

/** Lagrange interpolation at x=0. Caller must supply at least K distinct shares. */
export function combineShares(shares) {
  if (!shares || shares.length < 2) throw new Error('Need at least 2 shares');
  const xs = shares.map((s) => s.x);
  if (new Set(xs).size !== xs.length) throw new Error('Duplicate share');
  const len = shares[0].data.length;
  if (shares.some((s) => s.data.length !== len)) throw new Error('Share length mismatch');
  const out = new Uint8Array(len);
  for (let i = 0; i < shares.length; i++) {
    let basis = 1;
    for (let j = 0; j < shares.length; j++) {
      if (i === j) continue;
      basis = gfMul(basis, gfDiv(shares[j].x, shares[i].x ^ shares[j].x));
    }
    for (let b = 0; b < len; b++) out[b] ^= gfMul(shares[i].data[b], basis);
  }
  return out;
}

export const encodeShare = (share, k) => 'VKS1-' + k + '-' + share.x.toString(16).padStart(2, '0') + '-' + bytesToHex(share.data);
export function decodeShare(text) {
  const m = /^VKS1-(\d+)-([0-9a-f]{2})-([0-9a-f]+)$/i.exec(String(text).trim());
  if (!m) throw new Error('Not a valid key-share string');
  const x = parseInt(m[2], 16);
  if (x === 0) throw new Error('Invalid share index');
  return { k: Number(m[1]), share: { x, data: hexToBytes(m[3]) } };
}

/** Recover and verify the vault key from encoded shares. Throws if fewer than K or fingerprint mismatch. */
export async function recoverVaultKey(encodedShares, expectedFingerprint) {
  const parsed = encodedShares.map(decodeShare);
  const k = parsed[0]?.k ?? 0;
  if (parsed.length < k) throw new Error('Need ' + k + ' shares, got ' + parsed.length);
  const key = combineShares(parsed.map((p) => p.share));
  if (key.length !== 32) throw new Error('Recovered key has the wrong length');
  if (expectedFingerprint && (await keyFingerprint(key)) !== expectedFingerprint) throw new Error('Shares do not match this vault');
  return key;
}

/* ---------- Merkle root for photo batches ---------- */
export async function merkleRoot(leafHexes) {
  if (!leafHexes.length) throw new Error('No leaves');
  let level = leafHexes.map(hexToBytes);
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i];
      const b = level[i + 1] ?? level[i];
      const joined = new Uint8Array(a.length + b.length);
      joined.set(a, 0);
      joined.set(b, a.length);
      next.push(await sha256Bytes(joined));
    }
    level = next;
  }
  return bytesToHex(level[0]);
}

/* ---------- manifest & recovery kit ---------- */
export function buildVaultManifest({ id, title, category, digestHex, sizeBytes, policy }) {
  return {
    schema: 'carbyne.vault.manifest.v1',
    domain: VAULT_DOMAIN,
    doc_id: id,
    title,
    category,
    cipher: 'ML-KEM-1024 + AES-256-GCM',
    sig_scheme: 'ML-DSA-87 (NIST FIPS 204)',
    hash: 'BLAKE3 (on-chain) / SHA-256 (local digest)',
    threshold_release: 'GF(256) Shamir K-of-N guardian shares',
    digest_sha256: '0x' + digestHex,
    size_bytes: sizeBytes,
    offchain_blob: 'vault://shards/' + digestHex.slice(0, 12) + '.enc',
    access_policy: policy,
    layer2_gate: 'GRAPH VaultUnlockTx (0.10 GRAPH, 50/30/20)',
    manifest_bytes: 204,
  };
}

export function buildRecoveryKit({ ownerLabel, stakedCarb, threshold, guardians, keyFingerprintHex, docs, includeEncrypted = false, generatedAt = new Date().toISOString() }) {
  return {
    schema: 'carbyne.family-recovery-kit.v1',
    product: 'Vault & Key',
    domain: VAULT_DOMAIN,
    generated_at: generatedAt,
    owner_label: ownerLabel || 'Family Vault Owner',
    staked_carb_snapshot: Number(stakedCarb) || 0,
    threshold: { k: threshold.k, n: threshold.n, scheme: 'GF(256) Shamir' },
    vault_key_fingerprint: keyFingerprintHex,
    guardians: guardians.map((g) => ({ label: g.label, role: g.role, share_index: g.x, share_fingerprint: g.fingerprint })),
    instructions: [
      'Keep this kit offline (printed, or on an encrypted USB). It contains NO key material — no share and no key.',
      'To open the vault, gather ' + threshold.k + ' of your ' + threshold.n + ' guardians’ key-share strings, then use Recover from Kit in the app (no crypto knowledge needed).',
      includeEncrypted
        ? 'This kit also contains your encrypted documents, so recovery works fully offline with no network.'
        : 'This kit lists document hashes only. Keep the encrypted vault backup alongside it.',
      'On-chain release costs 0.10 GRAPH (VaultUnlockTx) or 0.50 GRAPH (VaultHeirClaimTx); the Day-0 starter fuel covers it.',
    ],
    documents: docs.map((d) => {
      const base = { id: d.id, title: d.title, category: d.category, policy: d.policy, digest_sha256: d.digest, sealed_at: d.sealedAt };
      return includeEncrypted && d.ivHex && d.ciphertextB64 ? { ...base, iv_hex: d.ivHex, ciphertext_b64: d.ciphertextB64 } : base;
    }),
  };
}

/** Offline recovery: decrypt every embedded document using K encoded shares. */
export async function recoverFromKit(kit, encodedShares) {
  const key = await recoverVaultKey(encodedShares, kit.vault_key_fingerprint);
  const out = [];
  for (const d of kit.documents) {
    if (!d.ciphertext_b64) continue;
    const plain = await decryptBytesAesGcm(base64ToBytes(d.ciphertext_b64), d.iv_hex, key);
    const digest = await sha256Hex(plain);
    out.push({ id: d.id, title: d.title, bytes: plain, digestOk: '0x' + digest === d.digest_sha256 || digest === d.digest_sha256 });
  }
  return out;
}

/* ---------- simulated account state & ledger ---------- */
export function newState() {
  return {
    version: 1,
    mode: 'family',
    accountClass: 'Public',
    ownerLabel: '',
    passId: null,
    stakedCarb: 0,
    graph: 0,
    starterGraphGranted: 0,
    paid: null,
    vaultCreated: false,
    keyFingerprint: null,
    deviceKeyHex: null, // simulated passkey-enclave key (prototype only)
    threshold: { k: 2, n: 3 },
    guardians: [],
    docs: [],
    photoBatches: [],
    ledger: [],
    heartbeatAt: null,
  };
}

export function totalsOf(ledger) {
  return ledger.reduce((t, e) => ({
    fees: t.fees + e.atomic.fee, burn: t.burn + e.atomic.burn, vault: t.vault + e.atomic.vault, validators: t.validators + e.atomic.validators,
  }), { fees: 0, burn: 0, vault: 0, validators: 0 });
}

/** Charge a Tx fee from the GRAPH balance and append a 50/30/20 ledger entry. Mutates and returns the state. */
export function chargeTx(state, tx, note = '') {
  if (!(tx in VAULT_FEES)) throw new Error('Unknown transaction: ' + tx);
  const fee = VAULT_FEES[tx];
  if (state.accountClass === 'FounderNonStakeable') throw new Error('Founder allocation is non-stakeable (I7): vault actions are unavailable.');
  if (toAtomic(fee) > toAtomic(state.graph)) throw new Error('Not enough GRAPH for ' + tx + ' (needs ' + fee.toFixed(2) + ', have ' + state.graph.toFixed(2) + ').');
  const split = computeFeeSplit(fee);
  state.graph = fromAtomic(toAtomic(state.graph) - split.atomic.fee);
  const entry = { n: state.ledger.length + 1, tx, note, at: new Date().toISOString(), ...split };
  state.ledger.push(entry);
  return entry;
}

export function applyAudCheckout(state, passId, rates = {}) {
  const pass = PASSES[passId];
  if (!pass) throw new Error('Unknown pass');
  if (state.accountClass === 'FounderNonStakeable') throw new Error('Founder allocation is non-stakeable (I7).');
  const q = quoteAudVaultPass(pass.carb, rates.audPerCarb, rates.fee, rates.audPerGraph);
  state.mode = 'family';
  state.passId = passId;
  state.stakedCarb = pass.carb;
  if (state.starterGraphGranted === 0) { // Day-0 starter fuel is a one-time bundle; upgrades buy CARB only
    state.graph = fromAtomic(toAtomic(state.graph) + toAtomic(DAY0_STARTER_GRAPH));
    state.starterGraphGranted = DAY0_STARTER_GRAPH;
  }
  state.paid = { totalAud: q.totalAud, at: new Date().toISOString(), provider: 'Licensed third-party on-ramp (simulated)' };
  return q;
}

export function applyDirectStake(state, passId) {
  const pass = PASSES[passId];
  if (!pass) throw new Error('Unknown pass');
  if (state.accountClass === 'FounderNonStakeable') throw new Error('Founder allocation is non-stakeable (I7).');
  state.mode = 'direct';
  state.passId = passId;
  state.stakedCarb = pass.carb;
  return pass;
}

/** Direct mode: after the 48 h warmup the first daily GRAPH drop settles. Era-0 model estimate, not a promise. */
export function simulateWarmupClaim(state) {
  const perDay = estimateAnnualGraphYield(state.stakedCarb) / 365;
  state.graph = fromAtomic(toAtomic(state.graph) + toAtomic(perDay));
  return Number(perDay.toFixed(4));
}
