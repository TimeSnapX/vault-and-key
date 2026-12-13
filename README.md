# Vault & Key
A calm, plain-English family vault. Lock important papers on your device, choose trusted people, and keep a printable Family Recovery Sheet. Installable PWA.

- **Screens:** Home, Vault, Family, Plan (jargon lives only in the collapsed "Technical details" on the Plan tab).
- **Real:** AES-256-GCM + SHA-256 (WebCrypto) for every locked document; GF(256) Shamir K-of-N key sharing for the Family Recovery Sheet, the "Try a Family Unlock" demo and "Restore on a new phone".
- **Demo only:** AUD checkout (no payment taken, example prices), chain anchoring and quantum-safe key wrapping (ML-KEM) from the full Carbyne Vault protocol.
- **Storage:** `vk_state_v2` (details), `vk_device_key` (vault key, this device), IndexedDB `vk_files` (encrypted files), `vk_theme`, `vk_welcome_dismissed`.
- **PWA:** manifest id `/vault-and-key/?app=vault-and-key`, scope `/vault-and-key/`; service worker is network-first. Bump `CACHE_NAME` in `sw.js` on every UI release.
- **Test:** `npm test`. Serve any static host at `/vault-and-key/`.
- `js/vault-engine.js` is the original crypto + threshold engine (unchanged); `js/consumer.js` is the plain-language helper layer.
