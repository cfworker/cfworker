---
'@cfworker/json-schema': patch
---

Resolve a draft 2019-09 `$recursiveRef` inside `anyOf`, `allOf` or `oneOf` to the outermost `$recursiveAnchor`, and treat it like `$ref` when its target has no `$recursiveAnchor`. Validating a schema against the 2019-09 meta-schema now also checks the subschemas in `items`.
