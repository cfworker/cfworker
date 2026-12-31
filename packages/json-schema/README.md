# @cfworker/json-schema

Validate JavaScript values against [JSON Schema](https://json-schema.org/) in Cloudflare Workers, Node.js, and modern browsers. The validator reads schemas directly, without `eval`, `new Function`, or a separate compilation step.

It supports drafts 4, 7, 2019-09, and 2020-12, includes TypeScript types, and has no runtime dependencies.

```sh
npm install @cfworker/json-schema
```

[Quick start](#quick-start) · [Errors](#reading-errors) · [Cloudflare Workers](#cloudflare-workers) · [TypeScript](#typescript) · [Options](#options) · [References](#schema-references) · [Troubleshooting](#troubleshooting)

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
const options: ValidationOptions = { draft: '2020-12' };
const validator = new Validator(emailSchema, options);

export function checkEmail(value: unknown) {
  return validator.validate(value);
}
```

`validator.validate` returns a `ValidationResult` with `errors: OutputUnit[]`. Checking `result.valid` does not narrow the input’s TypeScript type.

## Options

Pass any combination of these settings as the second argument to `new Validator(schema, options)`.

| Option             | Default | Effect                                                                                         |
| ------------------ | ------- | ---------------------------------------------------------------------------------------------- |
| `draft`            | Unset   | Choose the root draft with `'4'`, `'7'`, `'2019-09'`, or `'2020-12'`.                          |
| `shortCircuit`     | `true`  | Stop early where possible. Set to `false` to collect errors across properties and array items. |
| `formatAssertions` | `true`  | Check known string formats. Set to `false` to treat `format` as an annotation.                 |

For a single check, import `validate` from `@cfworker/json-schema` and call `validate(value, schema)`. You can pass the same options as a third argument.

### Choosing a draft

A draft is a version of JSON Schema. It determines which rules apply. For example, draft 2020-12 checks `prefixItems` in arrays and draft 7 ignores it.

An explicit draft overrides the root schema’s `$schema` in both `Validator` and `validate`. You can pass it by name (`{ draft: '7' }`) or by position (`'7'`). If you omit the draft, the validator uses a supported `$schema`. With neither setting, it applies a mix of keywords from several drafts.

```js
import { validate } from '@cfworker/json-schema';

const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  prefixItems: [false]
};

console.log(validate([1], schema).valid); // false
console.log(validate([1], schema, { draft: '7' }).valid); // true
```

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

The setting also applies to nested and referenced schemas. A custom dialect that explicitly enables the 2020-12 Format-Assertion vocabulary still requires format checks.

### Custom formats

To define a format, register a function that takes a string and returns a boolean. Do this once at startup because the `format` object is shared by all validators using the same module.

```js
import { Validator, format } from '@cfworker/json-schema';

format['invite-code'] = value => /^[A-Z]{4}-[0-9]{4}$/.test(value);

const validator = new Validator({ type: 'string', format: 'invite-code' });
console.log(validator.validate('JOIN-1234').valid); // true
console.log(validator.validate('JOIN-42').valid); // false
```

Use `Object.keys(format)` to see all available names, including built-ins such as `date-time`, `email`, `idn-email`, `ipv4`, `uri`, and `uuid`.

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

The signup schema’s `$id` supplies the base URI for `email.json`. If an external schema has no `$id`, pass its URI as the second argument to `validator.addSchema(schema, uri)`.

A referenced resource can declare its own draft with `$schema`, even when you override the root draft. Otherwise it inherits the draft of the schema that references it.

## Troubleshooting

When a JSON value fails a rule, you get `valid: false`. Schema setup problems and unsupported JavaScript values can throw exceptions.

| Exception                                         | What to check                                                                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `Unresolved $ref`                                 | Compare the resolved URI in the exception with the `$id` you registered. Relative references resolve against the enclosing schema’s base URI. |
| `Duplicate schema URI`                            | Give each distinct schema its own ID within a validator.                                                                                      |
| `object is not extensible`                        | The validator adds non-enumerable metadata to schema objects. If yours is frozen, pass a copy made with `structuredClone(schema)`.            |
| `Instances of "undefined" type are not supported` | Omit absent properties. Use `null` for an explicit empty value if the schema allows it.                                                       |

## Further reading

- [Creating your first schema](https://json-schema.org/learn/getting-started-step-by-step) walks through building a schema from a JSON document.
- The [JSON Schema reference](https://json-schema.org/understanding-json-schema/reference) explains individual keywords and how to combine them.
- The package’s [known validation differences](https://github.com/cfworker/cfworker/blob/main/packages/json-schema/test/unsupported.ts) include cases where JavaScript rounds large numbers or high-precision decimals.

[Changelog](https://github.com/cfworker/cfworker/blob/main/packages/json-schema/CHANGELOG.md) · [MIT license](https://github.com/cfworker/cfworker/blob/main/LICENSE.md)
