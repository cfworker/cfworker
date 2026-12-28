---
'@cfworker/json-schema': patch
---

Treat draft 4 and 7 `dependencies` keys as property names so a dependency named `id` no longer registers a spurious schema URI or prevents `$ref` resolution.
