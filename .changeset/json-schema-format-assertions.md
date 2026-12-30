---
'@cfworker/json-schema': minor
---

Pass `{ formatAssertions: false }` to `Validator` or `validate` to treat `format` as an annotation, including in nested and referenced schemas. Known formats are still checked by default, and custom dialects that declare the 2020-12 Format-Assertion vocabulary still enforce them. The existing boolean `shortCircuit` argument remains supported.
