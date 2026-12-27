---
"@cfworker/jwt": minor
---

Add native Web Crypto verification of ML-DSA-44, ML-DSA-65, and ML-DSA-87
signatures using AKP JSON Web Keys. Add an optional JWT algorithm allowlist,
enforce that RSA JWT algorithms match the key's hash, and handle partially
unsupported JWKS without publishing incomplete caches.
