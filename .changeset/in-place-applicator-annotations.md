---
'@cfworker/json-schema': patch
---

Evaluate `unevaluatedProperties` and `unevaluatedItems` inside `anyOf`, `allOf`, `oneOf`, `then`, `else` and `dependentSchemas` against the annotations of that subschema only, so properties and items evaluated by a sibling `$ref` no longer count as evaluated there.
