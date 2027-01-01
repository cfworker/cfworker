---
'@cfworker/web': patch
---

Use the options API from @cfworker/json-schema 5.0 and reuse a validator for each request part. The middleware keeps its 2019-09 fallback and accepts external schemas keyed by retrieval URI.
