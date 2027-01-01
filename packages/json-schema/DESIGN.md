# Design decisions for @cfworker/json-schema 5.x

A Worker can create a validator once and reuse it across requests. The validator indexes the schemas it receives, resolves references locally and checks each input synchronously. It never fetches schemas or generates code at runtime.

## One validator, one dialect

A dialect determines which keywords the validator understands and how it interprets them. The root `$schema` selects the dialect for the entire validator. The caller's `defaultDraft` applies only when the root omits `$schema`.

For example, `{ prefixItems: [false] }` rejects every nonempty array under draft 2020-12. Overriding a 2020-12 declaration with draft 7 would silently allow those arrays because draft 7 ignores `prefixItems`. Schema converters must update both the keywords and the declaration.

The fallback stays at 2020-12 throughout 5.x. Adding support for a newer draft should leave undeclared schemas working as before. Changing the fallback requires a major release.

A custom dialect's meta-schema can itself use a standard draft. Its `$vocabulary` selects the keyword groups that apply throughout the validator.

### Why mixed dialects are rejected

[JSON Schema allows embedded resources to use different dialects](https://json-schema.org/draft/2020-12/json-schema-core#section-9.3.2). Supporting this would require tracking the dialect of every possible reference target. A JSON Pointer can land inside an embedded resource, and keywords alongside `$ref` still follow the referring schema's rules.

To keep lookup and evaluation simple, the validator rejects conflicting declarations during construction or `addSchema()`, even in unused schemas. Before adding mixed-dialect support, identify a use case that requires linked schemas in different drafts and measure the cost for validators that use just one.

## Why format checks are on by default

People who write `{ type: 'string', format: 'email' }` generally expect malformed addresses to fail. Enabling `formatAssertions` by default preserves that behavior across upgrades.

The standard [2019-09](https://json-schema.org/draft/2019-09/json-schema-validation#section-7.2.2) and [2020-12](https://json-schema.org/draft/2020-12/json-schema-validation#section-7.2.1) dialects treat `format` as an annotation by default. Set `formatAssertions: false` to let a string pass regardless of its format. A custom dialect that enables the Format-Assertion vocabulary still requires those checks.

A shared mutable format table would let one library change how another library's validators behave. Each validator copies its `formats` map at construction. Applications can share a map explicitly or give the same format different meanings in separate validators.

## How registration preserves schema identity

A retrieval URI identifies where a document came from. A schema identifier gives the document its canonical URI and sets the base for relative references. Draft 4 uses `id`. The other supported drafts use `$id`.

For example, a document retrieved from `https://cdn.example/user` declares `$id: 'https://schemas.example/user.json'`. Either URI can identify the document. Inside it, `$ref: 'name.json'` resolves to `https://schemas.example/name.json`. Replacing the identifier with the retrieval URI would redirect that reference to the CDN and break references to the original identifier.

- **Canonical URIs take precedence.** A canonical URI wins over a retrieval alias regardless of registration order. Two different documents cannot claim the same canonical URI or the same alias.
- **Each schema object has one base URI per validator.** Two bases would give a relative reference two meanings and make `resolve(ref, from)` ambiguous. Keeping the index and resolution metadata on the validator lets separate validators safely share frozen schema objects.
- **Discard the validator if `addSchema()` throws.** Registration can leave a partial index. Recording every write for rollback would cost time and memory on every successful registration. Correct the schema or options and start with a new validator.

## Why validation leaves data unchanged

Converting `"007"` to a number loses information and can change which branch of a union succeeds. Applications decide which conversions are appropriate.

Use `resolve()` to look up a reference and `validateAt()` to check a candidate value against one subschema. Each `validateAt()` call starts a fresh evaluation with the target's base URI and the validator's dialect. It has no record of which properties or items other branches evaluated. Validate the complete updated input to enforce enclosing rules such as `unevaluatedProperties` and `unevaluatedItems`.

## How errors identify the failing rule

A schema setup error throws. An input that fails a rule produces `valid: false`. This lets applications distinguish a configuration problem from a bad request.

A reference can lead from a signup schema to an email schema in a different document. If the email format check fails, three locations answer different questions.

| Field | What it identifies | Example |
| --- | --- | --- |
| `instanceLocation` | The value in the input | `#/email` |
| `keywordLocation` | The path taken through the schema | `#/properties/email/$ref/format` |
| `absoluteKeywordLocation` | The rule in the referenced document | `https://schemas.example/email.json#/format` |

The validator omits `absoluteKeywordLocation` when it has no absolute URI for the rule. Its internal base for resolving local references has no meaning to the caller.

## What to measure

Separate the cost of indexing schemas from the cost of checking inputs.

- Construct a validator from a fresh schema.
- Call `validate(value, schema)` repeatedly with the same schema object.
- Call `validator.validate(value)` repeatedly on one validator.

The 4.x validator stored resolved references on schema objects, so reusing an object can hide setup costs in benchmarks. Include failing inputs that follow references when measuring error reporting, and check the size of the browser bundle.
