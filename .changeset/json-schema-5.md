---
'@cfworker/json-schema': major
---

Use named validation options. Replace positional drafts and `draft` with `defaultDraft`, a fallback for schemas without `$schema`. The default is 2020-12. Known formats are still checked by default.

Use `addSchema(schema, { retrievalURI })` to register a document without overriding its identifier. References can use either URI and resolve relative to the schema's own identifier.

Validators keep metadata, custom formats and keyword registration local. Use `resolve` and `validateAt` in place of raw lookup arguments. See the JSON Schema README for the 4.x migration guide.
