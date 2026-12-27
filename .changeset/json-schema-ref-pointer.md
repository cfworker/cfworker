---
'@cfworker/json-schema': patch
---

Resolve a `$ref` whose JSON Pointer leads into `examples`, `enum`, `const` or `default`, where no keyword makes the value a schema. An object or a boolean found there is used as the schema; any other value is still an unresolved reference.
