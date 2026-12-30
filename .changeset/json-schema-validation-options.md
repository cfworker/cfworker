---
'@cfworker/json-schema': minor
---

The new `ValidationOptions` interface lets you set `draft`, `shortCircuit`, and `formatAssertions` by name in `new Validator(schema, options)` and `validate(instance, schema, options)`. All fields are optional. Existing positional calls, defaults, and `$schema` precedence are unchanged.

Set `formatAssertions` to `false` to treat `format` as an annotation. Custom dialects that declare the 2020-12 Format-Assertion vocabulary still enforce formats.
