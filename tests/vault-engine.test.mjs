import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/vault-engine.js';

test('v1.1 fee schedule is locked', () => {
  assert.deepEqual(
    { c: E.VAULT_FEES.VaultCreateTx, s: E.VAULT_FEES.VaultSealTx, u: E.VAULT_FEES.VaultUnlockTx, h: E.VAULT_FEES.VaultHeartbeatTx, p: E.VAULT_FEES.PhotoBatchSealTx, r: E.VAULT_FEES.VaultKeyRotateTx, x: E.VAULT_FEES.VaultRestoreTx, e: E.VAULT_FEES.VaultHeirClaimTx },
    { c: 0.10, s: 0.05, u: 0.10, h: 0.01, p: 0.25, r: 0.5, x: 0.5, e: 0.5 },
  );
  assert.equal(E.VAULT_FEES.LocalRelock, 0);
  assert.equal(E.VAULT_FEES.LocalPhotoBrowse, 0);
  assert.throws(() => { 'use strict'; E.VAULT_FEES.VaultSealTx = 9; });
});

test('50/30/20 split is exact in atomic units for every fee', () => {
  for (const [tx, fee] of Object.entries(E.VAULT_FEES)) {
    const s = E.computeFeeSplit(fee);
    assert.equal(s.atomic.burn + s.atomic.vault + s.atomic.validators, s.atomic.fee, tx);
  }
  const s = E.computeFeeSplit(0.10);
  assert.equal(s.burnedGraph, 0.05);
  assert.equal(s.carbVaultGraph, 0.03);
  assert.equal(s.validatorGraph, 0.02);
  const odd = E.computeFeeSplit(0.00000001);
  assert.equal(odd.atomic.burn + odd.atomic.vault + odd.atomic.validators, 1);
});

test('tiers enforce MIN_STAKE and I7 founder exclusion', () => {
  assert.equal(E.getVaultTier(9).eligible, false);
  assert.equal(E.getVaultTier(10).id, 'document');
  assert.equal(E.getVaultTier(10).photoEnabled, false);
  assert.equal(E.getVaultTier(50).photoQuotaGb, 250);
  assert.equal(E.getVaultTier(250).photoQuotaGb, 2048);
  const f = E.getVaultTier(1_000_000, 'FounderNonStakeable');
  assert.equal(f.eligible, false);
  const st = E.newState();
  st.accountClass = 'FounderNonStakeable';
  assert.throws(() => E.applyAudCheckout(st, 'document'), /I7/);
  assert.throws(() => E.applyDirectStake(st, 'document'), /I7/);
  st.graph = 5;
  assert.throws(() => E.chargeTx(st, 'VaultSealTx'), /I7/);
});

test('AUD quote bundles 10 CARB + 1.00 GRAPH Day-0 starter fuel', () => {
  const q = E.quoteAudVaultPass(10, 5.0, 0.025, 0.5);
  assert.equal(q.starterGraph, 1.0);
  assert.equal(q.subtotalAud, 50.5);
  assert.equal(q.onRampFeeAud, 1.26);
  assert.equal(q.totalAud, 51.76);
  assert.equal(E.quoteAudVaultPass(50).totalAud, 256.76);
  assert.equal(E.quoteAudVaultPass(250).totalAud, 1281.76);
});

test('AUD checkout stakes CARB, grants 1.00 GRAPH and funds the first vault actions', () => {
  const st = E.newState();
  E.applyAudCheckout(st, 'document');
  assert.equal(st.stakedCarb, 10);
  assert.equal(st.graph, 1);
  E.chargeTx(st, 'VaultCreateTx');
  for (let i = 0; i < 10; i++) E.chargeTx(st, 'VaultSealTx');
  E.chargeTx(st, 'VaultUnlockTx');
  assert.equal(st.graph, 0.3);
  assert.equal(st.ledger.length, 12);
  const t = E.totalsOf(st.ledger);
  assert.equal(t.burn + t.vault + t.validators, t.fees);
  assert.equal(E.fromAtomic(t.fees), 0.7);
});

test('chargeTx refuses when GRAPH is insufficient and leaves state untouched', () => {
  const st = E.newState();
  st.graph = 0.04;
  assert.throws(() => E.chargeTx(st, 'VaultSealTx'), /Not enough GRAPH/);
  assert.equal(st.graph, 0.04);
  assert.equal(st.ledger.length, 0);
});

test('direct mode starts with no GRAPH until the warmup claim', () => {
  const st = E.newState();
  E.applyDirectStake(st, 'document');
  assert.equal(st.graph, 0);
  const d = E.simulateWarmupClaim(st);
  assert.ok(d > 0.19 && d < 0.2, 'daily estimate ' + d);
});

test('GF(256) field arithmetic is correct (AES field)', () => {
  assert.equal(E.gfMul(0x57, 0x83), 0xc1); // FIPS-197 example
  for (let a = 1; a < 256; a++) assert.equal(E.gfMul(a, E.gfInv(a)), 1);
});

test('Shamir 2-of-3 and 3-of-5 reconstruct from any K shares, never from K-1', async () => {
  const secret = E.generateVaultKey();
  for (const [k, n] of [[2, 3], [3, 5], [5, 7]]) {
    const shares = E.splitSecret(secret, k, n);
    assert.equal(shares.length, n);
    // every K-subset (by sliding window and reversed) recovers
    for (let s = 0; s + k <= n; s++) assert.deepEqual(E.combineShares(shares.slice(s, s + k)), secret);
    assert.deepEqual(E.combineShares([...shares].reverse().slice(0, k)), secret);
    assert.deepEqual(E.combineShares(shares), secret);
    if (k >= 3) assert.notDeepEqual(E.combineShares(shares.slice(0, k - 1)), secret); // below threshold
  }
  assert.throws(() => E.splitSecret(secret, 1, 3));
  assert.throws(() => E.splitSecret(secret, 4, 3));
  const sh = E.splitSecret(secret, 2, 3);
  assert.throws(() => E.combineShares([sh[0], sh[0]]), /Duplicate/);
});

test('share encoding round-trips and verifies the vault fingerprint', async () => {
  const key = E.generateVaultKey();
  const fp = await E.keyFingerprint(key);
  const shares = E.splitSecret(key, 2, 3).map((s) => E.encodeShare(s, 2));
  assert.match(shares[0], /^VKS1-2-01-[0-9a-f]{64}$/);
  assert.deepEqual(await E.recoverVaultKey([shares[2], shares[0]], fp), key);
  await assert.rejects(() => E.recoverVaultKey([shares[0]], fp), /Need 2 shares/);
  const other = E.splitSecret(E.generateVaultKey(), 2, 3).map((s) => E.encodeShare(s, 2));
  await assert.rejects(() => E.recoverVaultKey([other[0], other[1]], fp), /do not match/);
  assert.throws(() => E.decodeShare('hello'));
});

test('AES-256-GCM round-trips, SHA-256 digests match, tampering is detected', async () => {
  const plain = new TextEncoder().encode('Last Will and Testament — test');
  const key = E.generateVaultKey();
  const enc = await E.encryptBytesAesGcm(plain, key);
  assert.notDeepEqual(enc.ciphertext.slice(0, plain.length), plain);
  assert.deepEqual(await E.decryptBytesAesGcm(enc.ciphertext, enc.ivHex, key), plain);
  assert.equal(await E.sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const bad = enc.ciphertext.slice(); bad[0] ^= 1;
  await assert.rejects(() => E.decryptBytesAesGcm(bad, enc.ivHex, key));
  await assert.rejects(() => E.decryptBytesAesGcm(enc.ciphertext, enc.ivHex, E.generateVaultKey()));
  await assert.rejects(() => E.encryptBytesAesGcm(plain, new Uint8Array(16)), /32-byte/);
});

test('manifest is the ~204 B CARBYNE-VAULT-V1 record', () => {
  const m = E.buildVaultManifest({ id: 'd1', title: 'Will', category: 'Will & Testament', digestHex: 'a'.repeat(64), sizeBytes: 10, policy: 'Heir timelock' });
  assert.equal(m.manifest_bytes, 204);
  assert.equal(m.domain, 'CARBYNE-VAULT-V1');
  assert.match(m.cipher, /ML-KEM-1024 \+ AES-256-GCM/);
  assert.match(m.sig_scheme, /ML-DSA-87/);
  assert.match(m.hash, /BLAKE3/);
});

test('merkle root is deterministic, order-sensitive and handles odd leaf counts', async () => {
  const a = await E.sha256Hex(new Uint8Array([1])), b = await E.sha256Hex(new Uint8Array([2])), c = await E.sha256Hex(new Uint8Array([3]));
  const r1 = await E.merkleRoot([a, b, c]);
  assert.equal(r1, await E.merkleRoot([a, b, c]));
  assert.notEqual(r1, await E.merkleRoot([b, a, c]));
  assert.equal(await E.merkleRoot([a]), a);
  await assert.rejects(() => E.merkleRoot([]));
});

test('offline Family Recovery Kit round-trips: kit + K shares -> original documents, with no key in the kit', async () => {
  const key = E.generateVaultKey();
  const fp = await E.keyFingerprint(key);
  const shares = E.splitSecret(key, 2, 3).map((s) => E.encodeShare(s, 2));
  const plain = new TextEncoder().encode('Deed of Lot 7 — original');
  const enc = await E.encryptBytesAesGcm(plain, key);
  const digest = await E.sha256Hex(plain);
  const kit = E.buildRecoveryKit({
    ownerLabel: 'Test Family', stakedCarb: 10, threshold: { k: 2, n: 3 }, keyFingerprintHex: fp, includeEncrypted: true,
    guardians: [{ label: 'Spouse', role: 'Family', x: 1, fingerprint: 'aa' }, { label: 'Solicitor', role: 'Solicitor', x: 2, fingerprint: 'bb' }, { label: 'Ledger', role: 'Hardware', x: 3, fingerprint: 'cc' }],
    docs: [{ id: 'd1', title: 'Deed', category: 'Property Deed', policy: 'p', digest, sealedAt: 'Block #1', ivHex: enc.ivHex, ciphertextB64: E.bytesToBase64(enc.ciphertext) }],
  });
  const json = JSON.stringify(kit);
  for (const s of shares) assert.ok(!json.includes(s.slice(-40)), 'kit must not contain share material');
  assert.ok(!json.includes(E.bytesToHex(key)));
  const out = await E.recoverFromKit(JSON.parse(json), [shares[1], shares[2]]);
  assert.equal(out.length, 1);
  assert.equal(new TextDecoder().decode(out[0].bytes), 'Deed of Lot 7 — original');
  assert.equal(out[0].digestOk, true);
  await assert.rejects(() => E.recoverFromKit(JSON.parse(json), [shares[0]]), /Need 2 shares/);
  const slim = E.buildRecoveryKit({ ownerLabel: '', stakedCarb: 10, threshold: { k: 2, n: 3 }, keyFingerprintHex: fp, guardians: [], docs: [{ id: 'd1', title: 'Deed', category: 'x', policy: 'p', digest, sealedAt: 'b', ivHex: enc.ivHex, ciphertextB64: 'zz' }] });
  assert.equal(slim.documents[0].ciphertext_b64, undefined);
  assert.equal(slim.owner_label, 'Family Vault Owner');
});

test('base64 helpers round-trip large buffers', () => {
  const big = new Uint8Array(200_000).map((_, i) => i % 251);
  assert.deepEqual(E.base64ToBytes(E.bytesToBase64(big)), big);
});

test('Day-0 starter fuel is one-time; upgrade only changes the staked pass', () => {
  const st = E.newState();
  E.applyAudCheckout(st, 'document');
  E.applyAudCheckout(st, 'family');
  assert.equal(st.graph, 1);
  assert.equal(st.stakedCarb, 50);
  assert.equal(E.getVaultTier(st.stakedCarb).photoQuotaGb, 250);
});

test('brand and storage key are Vault & Key', () => {
  assert.equal(E.STORAGE_KEY, 'vault_and_key_v1');
  const kit = E.buildRecoveryKit({ ownerLabel: 'x', stakedCarb: 10, threshold: { k: 2, n: 3 }, keyFingerprintHex: 'ab', guardians: [], docs: [] });
  assert.equal(kit.product, 'Vault & Key');
});
