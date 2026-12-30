---
'@cfworker/json-schema': patch
---

Use the draft declared in `$schema` or supplied to `Validator` or `validate` to select the applicable keywords. For example, drafts 4 and 7 now ignore `unevaluatedProperties`. References honor the target resource's draft, including references to subschemas by JSON Pointer.
