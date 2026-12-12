# Vault & Key
Powered by Carbyne & Graphene. Installable dark-mode PWA prototype: seal critical family documents, split the key between guardians, and keep an offline recovery kit.

- **Real**: AES-256-GCM + SHA-256 (WebCrypto), GF(256) Shamir K-of-N key shares, Merkle-root photo batches, offline recovery kit round-trip.
- **Simulated**: AUD on-ramp, CARB staking, GRAPH balance, 50/30/20 fee ledger, chain anchoring.
- Storage key: `vault_and_key_v1`. Manifest id: `/vault-and-key/?app=vault-and-key`, scope `/vault-and-key/`.
- Test: `npm test`. Serve any static host at `/vault-and-key/`.
- Not pushed to GitHub yet (needs owner go-ahead).
