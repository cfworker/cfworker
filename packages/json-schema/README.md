# @cfworker/json-schema

![](https://badgen.net/bundlephobia/minzip/@cfworker/json-schema)
![](https://badgen.net/bundlephobia/min/@cfworker/json-schema)
![](https://badgen.net/bundlephobia/dependency-count/@cfworker/json-schema)
![](https://badgen.net/bundlephobia/tree-shaking/@cfworker/json-schema)
![](https://badgen.net/npm/types/@cfworker/json-schema?icon=typescript)

A JSON schema validator that will run on Cloudflare workers. Supports drafts 4, 7, 2019-09, and 2020-12.

We run the [JSON Schema Test Suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite) against all four supported drafts. The validator enforces known formats by default, so the runner excludes examples that expect `format` to act only as an annotation. It reports those exclusions and examples blocked by schema loading errors separately for each draft.

[test/unsupported.ts](./test/unsupported.ts) tracks known validation differences and expected errors. The suite fails when a listed example starts passing, an expected error changes or an entry no longer matches an upstream test.

While this library is not the fastest due to lack of code generation, it's consistently among the [most spec compliant](https://json-schema.org/implementations.html#benchmarks).

## Background

_Why another JSON schema validator?_

Cloudflare workers do not have APIs required by [Ajv](https://ajv.js.org/) schema compilation (`eval` or `new Function(code)`).
If possible use Ajv in a build step to precompile your schema. Otherwise this library could work for you.

## Basic usage

```js
import { Validator } from '@cfworker/json-schema';

const validator = new Validator({ type: 'number' });

const result = validator.validate(7);
```

## Select a schema draft

Pass a draft to `new Validator(schema, draft)` or `validate(instance, schema, draft)` to select which keywords apply. A supported draft declared with `$schema` takes precedence over the draft argument. If you omit both, the validator keeps its existing permissive keyword set.

```js
const schema = { type: 'object', unevaluatedProperties: false };
new Validator(schema, '4').validate({ extra: true }).valid; // true
new Validator(schema, '2019-09').validate({ extra: true }).valid; // false
```

## Add schemas

```js
const validator = new Validator({
  $id: 'https://foo.bar/baz',
  $ref: '/beep'
});

validator.addSchema({ $id: 'https://foo.bar/beep', type: 'boolean' });
```

Schemas registered with `addSchema` and embedded resources with their own `$id` can select a different draft with `$schema`. A `$ref` uses the target resource's draft, even when it points directly to a subschema. Targets without a draft declaration inherit the caller's draft. Keywords beside the `$ref` follow the caller's draft.

## Custom meta-schemas

For drafts 2019-09 and 2020-12, register a custom meta-schema with `addSchema` and reference its URI in `$schema`. Its [`$vocabulary`](https://json-schema.org/draft/2020-12/json-schema-core#section-8.1.2) declaration controls which groups of keywords the validator applies.

```js
const $schema = 'https://example.com/custom';
const validator = new Validator({
  $schema,
  properties: { private: false, count: { minimum: 1 } }
}, '2020-12');

validator.addSchema({
  $id: $schema,
  $vocabulary: {
    'https://json-schema.org/draft/2020-12/vocab/core': true,
    'https://json-schema.org/draft/2020-12/vocab/applicator': true
  }
});

validator.validate({ private: true }).valid; // false, properties applies
validator.validate({ count: 0 }).valid; // true, the validation vocabulary is absent
```

If the meta-schema is unavailable or omits `$vocabulary`, the validator falls back to the selected draft or its defaults. A declaration must require the core vocabulary. Unknown required vocabularies cause validation to throw. A value of `false` allows implementations to ignore an unknown vocabulary and leaves recognized vocabularies active.

## Include all errors

By default the validator stops processing after the first error. Set the `shortCircuit` parameter to `false` to emit all errors.

```js
const shortCircuit = false;

const draft = '2019-09';

const schema = {
  type: 'object',
  required: ['name', 'email', 'number', 'bool'],
  properties: {
    name: { type: 'string' },
    email: { type: 'string', format: 'email' },
    number: { type: 'number' },
    bool: { type: 'boolean' }
  }
};

const validator = new Validator(schema, draft, shortCircuit);

const result = validator.validate({
  name: 'hello',
  email: 5, // invalid type
  number: 'Hello' // invalid type
  bool: 'false' // invalid type
});
```
