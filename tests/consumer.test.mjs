import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/vault-engine.js';
import * as C from '../js/consumer.js';

test('readiness checklist tracks real state', () => {
  const s = C.newState();
  assert.equal(C.readiness(s).done, 0);
  s.docs.push({ id: 'd1' });
  s.people[0].name = 'Sam'; s.people[1].name = 'Alex';
  s.sheetAt = 'x'; s.sheetSig = C.peopleSig(s);
  assert.deepEqual(C.readiness(s).items.map((i) => i.done), [true, true, true, false]);
  s.people[1].name = ''; // change invalidates sheet and people
  assert.deepEqual(C.readiness(s).items.map((i) => i.done), [true, false, false, false]);
});

test('threshold is clamped to 2..named people', () => {
  const s = C.newState();
  assert.equal(C.effectiveK(s), 2);
  s.people.forEach((p, i) => { p.name = 'P' + i; }); s.k = 9;
  assert.equal(C.effectiveK(s), 3);
});

test('category filters and search', () => {
  const docs = [{ title: 'Mum Will', cat: 'will' }, { title: 'Deed', cat: 'deed' }, { title: 'Beach', cat: 'photo' }];
  assert.equal(C.filterDocs(docs, 'all', '').length, 3);
  assert.deepEqual(C.filterDocs(docs, 'property', '').map((d) => d.title), ['Deed']);
  assert.deepEqual(C.filterDocs(docs, 'all', 'beach').map((d) => d.title), ['Beach']);
});

test('lock -> split among people -> any K unlock -> K-1 cannot', async () => {
  const key = E.generateVaultKey();
  const plain = new TextEncoder().encode('My will');
  const enc = await E.encryptBytesAesGcm(plain, key);
  const shares = E.splitSecret(key, 2, 3);
  for (const pair of [[0, 1], [0, 2], [1, 2]]) {
    const k = E.combineShares(pair.map((i) => shares[i]));
    assert.equal(new TextDecoder().decode(await E.decryptBytesAesGcm(enc.ciphertext, enc.ivHex, k)), 'My will');
  }
  const k3 = E.splitSecret(key, 3, 4);
  assert.notEqual(E.bytesToHex(E.combineShares(k3.slice(0, 2))), E.bytesToHex(key));
});

test('backup restore round-trip through encoded recovery codes', async () => {
  const key = E.generateVaultKey();
  const plain = new TextEncoder().encode('deed bytes');
  const enc = await E.encryptBytesAesGcm(plain, key);
  const shares = E.splitSecret(key, 2, 3).map((s) => E.encodeShare(s, 2));
  const kit = { vault_key_fingerprint: await E.keyFingerprint(key), documents: [{ id: 'a', title: 'Deed', iv_hex: enc.ivHex, ciphertext_b64: E.bytesToBase64(enc.ciphertext), digest_sha256: await E.sha256Hex(plain) }] };
  const out = await E.recoverFromKit(kit, [shares[2], shares[0]]);
  assert.equal(out[0].digestOk, true);
  assert.equal(new TextDecoder().decode(out[0].bytes), 'deed bytes');
  await assert.rejects(() => E.recoverFromKit(kit, [shares[0]]));
});

test('recovery sheet is plain English, one page per person, escapes names', () => {
  const html = C.buildRecoverySheetHtml({ owner: 'Mum', people: [{ name: '<b>Sam</b>', role: 'Son', code: 'VKS1-2-01-ab' }, { name: 'Lee', role: '', code: 'VKS1-2-02-cd' }], k: 2, date: '1 Jan 2027', sheetId: 'X' });
  assert.equal((html.match(/<section>/g) || []).length, 2);
  assert.ok(!html.includes('<b>Sam'));
  assert.ok(/<strong>any 2 of the 2/.test(html));
  assert.ok(!/ML-|Shamir|GF\(256\)|CARB|GRAPH/.test(html));
});

test('plans match the brief', () => {
  assert.deepEqual(C.PLANS.map((p) => p.name), ['Essentials', 'Family Archive', 'Estate']);
});
