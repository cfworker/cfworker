---
'@cfworker/web': major
---

The `validate` middleware now uses `@cfworker/json-schema` 5.0. A request schema's `$schema` selects its draft. Schemas without a declaration still use 2019-09.

If you passed a lookup from `dereference()` as the third argument, replace it with complete schema documents keyed by absolute retrieval URI. Keep fragments in `$ref` values and omit them from the keys.
