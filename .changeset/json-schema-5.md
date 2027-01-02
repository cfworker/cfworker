---
'@cfworker/json-schema': major
---

Use named validation options. Replace positional drafts and `draft` with `defaultDraft`, a fallback when the root omits `$schema`. The default is 2020-12. Known formats are still checked by default.

Each validator uses one dialect. Construction and `addSchema` reject conflicting `$schema` declarations. Convert linked schemas to one dialect before registration. Draft 4 uses `id` for schema identifiers. All other supported drafts use `$id`.

Use `addSchema(schema, { retrievalURI })` to register a document without overriding its identifier. References can use either URI and resolve relative to the schema's own identifier. If `addSchema()` throws, discard the validator and start with a new instance.

Validators keep metadata, custom formats and keyword registration local. Replace writes to the global `format` table with a shared `formats` option passed to each validator or `validate` call. Use `resolve` and `validateAt` in place of raw lookup arguments. See the JSON Schema README for the 4.x migration guide.

For errors from a `false` schema, `keywordLocation` now reports the schema path. Use `instanceLocation` for the path to the invalid value.
