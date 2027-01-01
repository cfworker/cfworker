# Design decisions for @cfworker/json-schema 5.x

The [README](./README.md) covers usage and migration. This note records why [PR #409](https://github.com/cfworker/cfworker/pull/409) revises parts of the [5.0 proposal](https://github.com/cfworker/cfworker/issues/408).

## One validator, one dialect

The root `$schema` selects the rules for the entire validator. `defaultDraft` fills in a missing declaration. [4.6 restored caller overrides](https://github.com/cfworker/cfworker/pull/406) for compatibility. In 5.x a caller's default should never change the draft of a schema that already declares one. A converter needs to update the declaration on its converted copy.

Adding support for a new draft should leave existing schemas without a declaration working as before. The fallback stays at 2020-12 throughout 5.x. Changing it requires a major release.

[JSON Schema permits embedded resources to use different dialects](https://json-schema.org/draft/2020-12/json-schema-core#section-9.3.2). [Versions 4.4–4.6 supported switching drafts across references](https://github.com/cfworker/cfworker/pull/400). We dropped that support deliberately. A pointer can enter midway through a resource, and siblings of a reference still need the caller's rules. Supporting both requires tracking dialects across the index and evaluation paths.

Registration rejects conflicting declarations, even on unused schemas. Silently applying draft 7 to a 2020-12 schema could skip `prefixItems` and accept invalid data. A custom meta-schema can declare the standard draft used to describe it. Its vocabulary still applies to the whole evaluation.

The [optional cross-draft cases](./test/unsupported.ts) check for rejection. If revisiting this decision, describe the linked schemas that need it and measure the cost for single-dialect users.

## Format checks stay on

People who write `format: 'email'` generally expect malformed addresses to fail. Keeping `formatAssertions: true` preserves that behavior across upgrades. This deliberately differs from the defaults in [2019-09](https://json-schema.org/draft/2019-09/json-schema-validation#section-7.2.2) and [2020-12](https://json-schema.org/draft/2020-12/json-schema-validation#section-7.2.1). Callers can disable optional checks. A required Format-Assertion vocabulary still applies.

In 4.x, changing the shared `format` table could change the behavior of validators already in use by another library. Passing `formats` at construction lets applications share checks explicitly. Two validators can give the same format different meanings without saving and restoring global state.

## Registration belongs to the validator

- A retrieval URI tells us where a document came from. Replacing its identifier [broke references to the original document](https://github.com/cfworker/cfworker/issues/404) and could redirect relative references. Use `id` only for draft 4 and `$id` for newer drafts. An unrelated `id` field in a modern schema should never change the base URI.
- A canonical URI takes precedence over a retrieval alias in either registration order. Reject competing canonical IDs or competing aliases so order cannot decide the result.
- Keep resolution metadata and extensions local so separate validators can safely share frozen schemas. Within a validator, one object has one base URI. Two bases would give the same relative reference two meanings and make `resolve(ref, from)` ambiguous.
- Treat registration failures as setup errors. Discard the validator if `addSchema` throws. Tracking index writes for rollback would add work and temporary memory to every successful registration.

## Validation leaves data unchanged

Applications choose conversions. For example, converting `"007"` to a number loses information and can change which branch of a union succeeds.

`resolve` and `validateAt` let callers inspect references and test a candidate value without exposing the index. Each `validateAt` starts a fresh evaluation. It retains the target's base URI and the validator's dialect. It cannot reconstruct the path from the root or which properties and items other branches evaluated. Validate the complete updated input for rules such as `unevaluatedProperties` and `unevaluatedItems`.

## Keep diagnostics separate from validity

Schema setup errors throw. Reserve `valid: false` for invalid input. Callers need to distinguish a broken schema from a bad request.

`instanceLocation` identifies the input and `keywordLocation` traces evaluation through the schema. References can cross document boundaries, so report the canonical location separately in `absoluteKeywordLocation`. Omit it when unknown. The internal base used to resolve local references has no meaning to the caller.

## What to measure

The validator runs directly in Workers without runtime code generation or fetching schemas. Workers can reuse a validator across requests. Measure first registration, repeated one-shot calls on the same schema object, and validation with a reused validator separately. The 4.x implementation stored resolved references on schema objects, so reusing a schema could hide setup work. Include failing inputs with references when changing error locations, and check browser bundle size.
