---
'@cfworker/json-schema': patch
---

Ignore schema identifiers and anchors under unknown keywords so they cannot conflict with real schemas. JSON Pointer references into these objects still work. If a custom keyword contains a schema, register it with `schemaKeyword['x-schema'] = true` before creating the validator.
