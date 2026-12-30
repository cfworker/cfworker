---
'@cfworker/json-schema': minor
---

Pass `{ draft, shortCircuit, formatAssertions }` to `new Validator(schema, options)` or `validate(instance, schema, options)`. Set `formatAssertions` to `false` to treat `format` as an annotation, including in nested and referenced schemas. Custom dialects that declare the 2020-12 Format-Assertion vocabulary still enforce formats. The existing defaults, `$schema` precedence and positional arguments are unchanged.
