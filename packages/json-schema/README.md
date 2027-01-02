# @cfworker/json-schema

Validate JavaScript values against [JSON Schema](https://json-schema.org/) in Cloudflare Workers, Node.js, and modern browsers. The validator reads schemas directly, without `eval`, `new Function`, or a separate compilation step.

It supports drafts 4, 7, 2019-09, and 2020-12, includes TypeScript types, and has no runtime dependencies.

```sh
npm install @cfworker/json-schema
```

[Quick start](#quick-start) · [Errors](#reading-errors) · [Cloudflare Workers](#cloudflare-workers) · [TypeScript](#typescript) · [Options](#options) · [References](#schema-references) · [Migrating from 4.x](#migrating-from-4x) · [Troubleshooting](#troubleshooting)

## Quick start

Create a `Validator` once for each schema, then call `validator.validate(value)` for every input. The validator reuses its index of schema references across calls.

This signup form requires a nonempty name and a valid email address. To try it in Node.js, save the example as `signup.mjs` and run `node signup.mjs`.

```js
import { Validator } from '@cfworker/json-schema';

const validator = new Validator({
  type: 'object',
  required: ['name', 'email'],
  properties: {
    name: { type: 'string', minLength: 1 },
    email: { type: 'string', format: 'email' }
  },
  additionalProperties: false
});

const signup = { name: 'Lee', email: 'lee@example.com' };
console.log(validator.validate(signup)); // { valid: true, errors: [] }

const result = validator.validate({ name: 'Lee', email: 'lee' });
if (!result.valid) {
  for (const { instanceLocation, error } of result.errors) {
    console.log(instanceLocation, error);
  }
}
```

Validation is synchronous. **Check `result.valid`** because both success and failure return an object. On success, `result.errors` is empty.

The schema uses `properties` to describe each field and `required` to make both fields mandatory. Setting `additionalProperties: false` rejects extra fields.

If you have JSON text, call `JSON.parse(text)` first. The validator checks the parsed value without changing its types or filling in missing fields from `default`.

For CommonJS, use `const { Validator } = require('@cfworker/json-schema')`.

## Reading errors

The second signup has one invalid field, but the loop prints two lines.

```text
# Property "email" does not match schema.
#/email String does not match format "email".
```

The first entry names the field on the signup object. The second explains which rule failed. Even with the default `shortCircuit: true`, a single failure can produce several entries.

| Field              | Example                                 | How to use it                                    |
| ------------------ | --------------------------------------- | ------------------------------------------------ |
| `instanceLocation` | `#/email`                               | Find the value in the input. `#` means the root. |
| `keyword`          | `format`                                | Identify the failed rule in your code.           |
| `keywordLocation`  | `#/properties/email/format`             | Trace the validation path through the schema.    |
| `error`            | `String does not match format "email".` | Read the reason for the failure.                 |

Locations use JSON Pointer fragments. For example, `#/users/0/email` points to the first user’s email in a list.

When the rule has a known absolute URI, the error also includes `absoluteKeywordLocation`. If the signup schema uses `$ref` to check an email against a separate schema, `keywordLocation` might be `#/properties/email/$ref/format` and `absoluteKeywordLocation` might be `https://schemas.example/email.json#/format`.

If you omit `email`, the `required` error points to the object that’s missing the field. Here’s the result of `validator.validate({ name: 'Lee' })`.

```json
{
  "valid": false,
  "errors": [
    {
      "instanceLocation": "#",
      "keyword": "required",
      "keywordLocation": "#/required",
      "error": "Instance does not have required property \"email\"."
    }
  ]
}
```

## Cloudflare Workers

Create the validator outside `fetch` so requests can share it. Set `shortCircuit: false` to report problems with both fields in a single response.

```js
import { Validator } from '@cfworker/json-schema';

const validator = new Validator(
  {
    type: 'object',
    required: ['name', 'email'],
    properties: {
      name: { type: 'string', minLength: 1 },
      email: { type: 'string', format: 'email' }
    },
    additionalProperties: false
  },
  { shortCircuit: false }
);

export default {
  async fetch(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'Expected a JSON body.' }, { status: 400 });
    }

    const result = validator.validate(body);
    return Response.json(result, { status: result.valid ? 200 : 422 });
  }
};
```

| POST body                                  | Response                                    |
| ------------------------------------------ | ------------------------------------------- |
| `{"name":"Lee","email":"lee@example.com"}` | `200` with `valid: true`                    |
| `{"name":"","email":"lee"}`                | `422` with errors at `#/name` and `#/email` |
| `{"name":`                                 | `400` because the JSON is incomplete        |

## TypeScript

Use `satisfies Schema` when you declare a schema separately. TypeScript can then catch mistakes like `minLength: '1'` and preserve the literal types that `Validator` expects.

```ts
import {
  Validator,
  type Schema,
  type ValidationOptions
} from '@cfworker/json-schema';

const emailSchema = { type: 'string', format: 'email' } satisfies Schema;
const options: ValidationOptions = { defaultDraft: '2020-12' };
const validator = new Validator(emailSchema, options);

export function checkEmail(value: unknown) {
  return validator.validate(value);
}
```

`validator.validate` returns a `ValidationResult` with `errors: OutputUnit[]`. Checking `result.valid` does not narrow the input’s TypeScript type.

## Options

Pass any combination of these settings as the second argument to `new Validator(schema, options)`.

| Option | Default | Effect |
| --- | --- | --- |
| `defaultDraft` | `'2020-12'` | Use `'4'`, `'7'`, `'2019-09'` or `'2020-12'` when the root schema has no `$schema`. |
| `shortCircuit` | `true` | Stop early where possible. Set to `false` to collect errors across properties and array items. |
| `formatAssertions` | `true` | Check known formats. Set to `false` to skip optional checks. |
| `retrievalURI` | Unset | Supply the initial base URI of this document. |
| `formats` | Unset | Register custom string format checks on this validator. |
| `regExp` | `new RegExp(pattern, 'u')` | Supply the regular expression engine for `pattern` and `patternProperties`. |
| `schemaKeywords` | Unset | Identify custom keywords that contain schemas. |

For a single check, import `validate` from `@cfworker/json-schema` and call `validate(value, schema)`. You can pass the same options as a third argument.

### Choosing a draft

A draft is a version of JSON Schema. A dialect is the set of rules a schema uses. Each supported draft provides a standard dialect. For example, draft 2020-12 checks `prefixItems` in arrays and draft 7 ignores it.

**One validator uses one dialect.** The root schema's `$schema` selects the rules for the entire validator. If the root omits `$schema`, the validator uses `defaultDraft`, which defaults to 2020-12 throughout 5.x.

Embedded schemas and documents registered with `addSchema` can omit `$schema` or declare the same dialect. A conflicting declaration throws during construction or registration, even if no input has reached that schema yet. Registration checks schema positions recognized across all supported drafts. For example, a draft 7 validator rejects a conflicting declaration inside `prefixItems` even though it ignores that keyword when validating an array.

```js
import { validate } from '@cfworker/json-schema';

const schema = { prefixItems: [false] };
const options = { defaultDraft: '7' };
const $schema = 'https://json-schema.org/draft/2020-12/schema';

console.log(validate([1], schema).valid); // false
console.log(validate([1], schema, options).valid); // true
console.log(validate([1], { ...schema, $schema }, options).valid); // false
```

### Custom dialects

A custom dialect selects groups of keywords called vocabularies. Register its meta-schema with `addSchema()` before validating. The meta-schema's `$vocabulary` must require the 2019-09 or 2020-12 core vocabulary. Include the other vocabularies you need. For example, `type` and `minimum` belong to the validation vocabulary.

```js
import { Validator } from '@cfworker/json-schema';

const dialect = 'https://example.com/dialects/numbers';
const validator = new Validator({ $schema: dialect, type: 'number', minimum: 0 });
validator.addSchema({
  $id: dialect,
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $vocabulary: {
    'https://json-schema.org/draft/2020-12/vocab/core': true,
    'https://json-schema.org/draft/2020-12/vocab/validation': true
  }
});

console.log(validator.validate(-1).valid); // false
```

The selected vocabularies apply to every schema the validator evaluates. Use the same dialect URI in each `$schema` declaration, even when a retrieval alias also identifies the meta-schema. The meta-schema itself can declare a standard dialect, as in the example.

### Checking formats

Pair `format` with `type: 'string'` to reject non-string values. By default the validator checks formats it recognizes and ignores unknown formats.

```js
import { Validator } from '@cfworker/json-schema';

const schema = { type: 'string', format: 'email' };
const email = new Validator(schema);
const text = new Validator(schema, { formatAssertions: false });

console.log(email.validate('lee').valid); // false
console.log(text.validate('lee').valid); // true
console.log(text.validate(42).valid); // false
```

The validator checks known formats by default in every supported draft. The 2019-09 and 2020-12 standards default to treating `format` as an annotation, so a format mismatch alone leaves the input valid. Set `formatAssertions: false` for that behavior throughout the validator, including nested and referenced schemas. A custom dialect that enables the 2020-12 Format-Assertion vocabulary still requires format checks.

### Custom formats

Pass a map of format names to string predicates. You can add a format or override a built-in check such as `email`. Each validator copies the map at construction, so later changes to it leave existing validators alone.

```js
import { Validator, validate } from '@cfworker/json-schema';

const formats = {
  'invite-code': value => /^[A-Z]{4}-[0-9]{4}$/.test(value)
};
const schema = { type: 'string', format: 'invite-code' };
const validator = new Validator(schema, { formats });
console.log(validator.validate('JOIN-1234').valid); // true
console.log(validate('JOIN-42', schema, { formats }).valid); // false
```

If you registered checks globally in 4.x, export one `formats` map from your application and pass it wherever you construct validators or call `validate`. For different sets of checks, use separate validators. This also works when you cache validators.

### Custom regular expressions

By default, `pattern` and `patternProperties` run as JavaScript regular expressions with the `u` flag. Some patterns, such as `^(a+)+$`, can take exponential time on a short input. If you accept schemas from people you don't trust, pass a `regExp` function that compiles patterns with a linear-time engine.

The function receives each pattern and returns an object with a `test(input)` method, such as a `RegExp`. Like JSON Schema patterns, `test` should match anywhere in the input unless the pattern is anchored. Patterns are written for Unicode mode, so your engine should match by code point and support classes such as `\p{L}`.

Each `test()` call must be independent. Avoid the `g` (global) and `y` (sticky) flags on JavaScript regular expressions. With either flag, `test()` updates `lastIndex`, so a match on one property name can cause `patternProperties` to miss a match on the next.

The validator calls the function each time it evaluates a pattern, so cache the result if compiling is expensive. Limit the size of a cache that outlives one schema if the patterns come from untrusted schemas.

```js
import { Validator } from '@cfworker/json-schema';

const cache = new Map();
const regExp = pattern => {
  let regex = cache.get(pattern);
  if (!regex) cache.set(pattern, (regex = new RegExp(pattern, 'u')));
  return regex;
};
const schema = { type: 'string', pattern: '^[A-Z]{4}$' };
const validator = new Validator(schema, { regExp });
console.log(validator.validate('JOIN').valid); // true
console.log(validator.validate('join').valid); // false
```

This example caches the built-in engine. To limit matching time, return a matcher from a linear-time engine instead. If the function throws, for example on syntax it doesn't support, validation throws the same error. Built-in formats don't use this option.

### Custom schema keywords

To index identifiers under a custom keyword, use `{ schemaKeywords: { 'x-rule': 'schema' } }`. The supported shapes are `'schema'`, `'array'` and `'map'`. The validator checks dialect declarations in recognized schema positions, including these custom keywords. It treats unknown keywords as extension data. A JSON Pointer into that data still uses the validator's dialect.

## Schema references

Use `$ref` to apply the same rule in several places. Within one document, `#/$defs/email` points to the `email` schema under `$defs`.

```js
import { Validator } from '@cfworker/json-schema';

const validator = new Validator({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $defs: { email: { type: 'string', format: 'email' } },
  type: 'object',
  required: ['email'],
  properties: {
    email: { $ref: '#/$defs/email' },
    recoveryEmail: { $ref: '#/$defs/email' }
  }
});

const user = { email: 'lee@example.com' };
console.log(validator.validate(user).valid); // true
console.log(validator.validate({ ...user, recoveryEmail: 'lee' }).valid); // false
```

### Referencing another document

The validator resolves references locally. It never downloads a schema. Register each external schema with `addSchema` before validation.

**If `addSchema()` throws, discard the validator.** Registration may have already changed some entries in the reference lookup. Fix the schema or registration options, then create a new validator and register all external schemas again.

```js
import { Validator } from '@cfworker/json-schema';

const validator = new Validator({
  $id: 'https://example.com/schemas/signup.json',
  type: 'object',
  required: ['email'],
  properties: { email: { $ref: 'email.json' } }
});

validator.addSchema({
  $id: 'https://example.com/schemas/email.json',
  type: 'string',
  format: 'email'
});

console.log(validator.validate({ email: 'lee@example.com' }).valid); // true
console.log(validator.validate({ email: 'lee' }).valid); // false
```

The signup schema’s `$id` supplies the base URI for `email.json`. A separately registered document can also have a retrieval URI. Pass an absolute URI without a fragment. It identifies where the document came from.

```js
import { Validator } from '@cfworker/json-schema';

const retrievalURI = 'https://cdn.example/user';
const users = new Validator({ $ref: retrievalURI });
users.addSchema(
  {
    $id: 'https://schemas.example/user.json',
    properties: { name: { $ref: 'name.json' } }
  },
  { retrievalURI }
);
users.addSchema({ $id: 'https://schemas.example/name.json', type: 'string' });

console.log(users.validate({ name: 42 }).valid); // false
console.log(users.validateAt('Lee', 'https://schemas.example/name.json').valid); // true
```

Both URIs identify the user schema. Its own `$id` sets the base for `name.json`, even when the reference used the CDN URI. A relative identifier resolves against the retrieval URI. With no identifier, the retrieval URI supplies the base. These rules also apply to `retrievalURI` on the root schema. Draft 4 recognizes only `id` as the identifier. The other supported drafts recognize only `$id`.

You can register the same schema object more than once under the same base URI, including through different retrieval URIs that resolve to the same `$id`. Within one validator, use a separate copy of the object for each distinct base URI. Separate validators can share the same object freely.

Two different documents cannot claim the same canonical URI or the same retrieval alias. If one document's canonical URI matches another's retrieval alias, the canonical URI wins regardless of registration order. A trailing empty `#` on a retrieval URI is ignored.

Use `validator.resolve(ref, from?)` for a static reference. It resolves from the root or from the indexed schema object you supply. A missing target returns `undefined`. A target can be `false`, so check explicitly for `undefined`.

Use `validator.validateAt(value, target)` to check one subschema. Pass a URI reference relative to the root (such as `#/$defs/email`) or a registered schema object. The validator starts a new evaluation with the target's base URI and the validator's dialect. An unknown target throws. To check how a change affects enclosing rules such as `unevaluatedProperties`, validate the entire updated input.

## Migrating from 4.x

Both entry points accept one options object. Passing positional arguments, a lookup, or `{ draft }` throws a migration error.

| In 4.x | In 5.0 |
| --- | --- |
| `new Validator(schema, '7', false)` | `new Validator(schema, { defaultDraft: '7', shortCircuit: false })` |
| `validate(data, schema, { draft: '7' })` | `validate(data, schema, { defaultDraft: '7' })` when 7 is a fallback |
| `validator.addSchema(schema, uri)` | `validator.addSchema(schema, { retrievalURI: uri })` |
| `format[name] = check` | `new Validator(schema, { formats: { [name]: check } })` |
| `dereference(schema)[ref]` | `validator.resolve(ref)` |
| `validate(data, subschema, draft, lookup)` | `validator.validateAt(data, subschema)` |

- The root's `$schema` takes precedence over `defaultDraft`. Check undeclared schemas against the new 2020-12 default.
- Check for unsupported declarations such as draft 6. An unresolved `$schema` throws when you validate, even if you supplied a supported `defaultDraft`. Convert the schema to a supported draft and update its declaration. For a custom dialect, register its meta-schema before validating.
- Versions 4.4–4.6 could switch drafts across references. Use separate validators for independent schemas in different drafts. If a reference connects them, convert the linked schemas to one dialect. Update the declarations and identifier keywords on the converted copies, including embedded resources.
- A declared identifier sets the base for relative references. Check schemas that used the second argument of `addSchema` to override `$id`.
- `Schema` includes booleans. Use `SchemaObject` where you need object properties. Frozen schemas and readonly arrays are supported. Validation leaves your schema unchanged.
- The package exports `Validator`, `validate`, `deepCompareStrict` and their public types. Registration tables, pointer and string helpers, raw lookup state, `Evaluated` and `OutputFormat` are no longer exported. Replace reads of `__absolute_ref__` with `validator.resolve(node.$ref, node)` on a registered node.
- `ValidationResult` still has `valid` and `errors`. An error can include `absoluteKeywordLocation` when its canonical URI is known. For a `false` schema, `keywordLocation` now describes the schema path (such as `#/properties/name`). Use `instanceLocation` for the path to the invalid value (`#/name`).

## Troubleshooting

When a JSON value fails a rule, you get `valid: false`. Schema setup problems and unsupported JavaScript values can throw exceptions.

| Exception                                         | What to check                                                                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `Unresolved $ref`                                 | Compare the resolved URI in the exception with the `$id` you registered. Relative references resolve against the enclosing schema’s base URI. |
| `Duplicate schema URI`                            | Give each distinct schema its own ID within a validator.                                                                                      |
| `Mixed schema dialects` | Check the root, embedded schemas and documents passed to `addSchema` for conflicting `$schema` declarations. |
| `Unresolved schema dialect` | Check the declaration or register the custom meta-schema with its vocabulary before validating. |
| `Instances of "undefined" type are not supported` | Omit absent properties. Use `null` for an explicit empty value if the schema allows it.                                                       |

## Further reading

- [Design decisions for 5.x](./DESIGN.md) explains the scope of the validator and the tradeoffs behind its defaults.
- [Creating your first schema](https://json-schema.org/learn/getting-started-step-by-step) walks through building a schema from a JSON document.
- The [JSON Schema reference](https://json-schema.org/understanding-json-schema/reference) explains individual keywords and how to combine them.
- The package’s [known validation differences](https://github.com/cfworker/cfworker/blob/main/packages/json-schema/test/unsupported.ts) include cases where JavaScript rounds large numbers or high-precision decimals.

[Changelog](https://github.com/cfworker/cfworker/blob/main/packages/json-schema/CHANGELOG.md) · [MIT license](https://github.com/cfworker/cfworker/blob/main/LICENSE.md)
