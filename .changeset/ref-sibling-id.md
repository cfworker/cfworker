---
'@cfworker/json-schema': patch
---

Ignore an `$id` beside `$ref` in drafts 4 and 7, so it no longer changes the base URI the `$ref` resolves against. `dereference` takes the draft as a new optional last argument, and `Validator.addSchema(schema, id)` uses `id` as the base URI.
