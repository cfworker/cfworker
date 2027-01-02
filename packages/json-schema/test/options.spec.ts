import { expect } from 'chai';
import {
  Validator,
  validate,
  type Schema,
  type ValidationOptions
} from '../src/index.js';

describe('Validation options', () => {
  it('respects a declaration over the fallback at both entry points', () => {
    const legacy = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      prefixItems: [false]
    } as const;
    const modern = {
      ...legacy,
      $schema: 'https://json-schema.org/draft/2020-12/schema'
    };
    const options = Object.freeze({ defaultDraft: '7' } as const);
    expect(validate([1], legacy).valid).to.equal(true);
    expect(new Validator(modern, options).validate([1]).valid).to.equal(false);
    expect(validate([1], modern, options).valid).to.equal(false);
    expect(validate([1], { prefixItems: [false] }, options).valid).to.equal(
      true
    );
    expect(validate([1], { prefixItems: [false] }).valid).to.equal(false);
    const recursive = {
      type: 'object',
      properties: { child: { $recursiveRef: '#' } }
    } as const;
    expect(validate({ child: 1 }, recursive).valid).to.equal(true);
    expect(
      validate({ child: 1 }, recursive, { defaultDraft: '2019-09' }).valid
    ).to.equal(false);
  });

  it('checks known formats by default across drafts and supports an opt-out', () => {
    const schema = { type: 'string', format: 'email' } as const;
    for (const defaultDraft of ['4', '7', '2019-09', '2020-12'] as const) {
      const validator = new Validator(schema, { defaultDraft });
      expect(validator.validate('hello').valid).to.equal(false);
      expect(
        validate('hello', schema, { defaultDraft, formatAssertions: false })
          .valid
      ).to.equal(true);
      expect(
        validate('hello', { format: 'unknown' }, { defaultDraft }).valid
      ).to.equal(true);
    }
    expect(validate('hello', schema).valid).to.equal(false);
  });

  it('reports obsolete arguments to JavaScript callers', () => {
    // @ts-expect-error positional constructor
    expect(() => new Validator({}, '7', false)).to.throw(/defaultDraft/);
    // @ts-expect-error removed draft override
    expect(() => validate(1, {}, { draft: '7' })).to.throw(/defaultDraft/);
    // @ts-expect-error removed lookup
    expect(() => validate(1, {}, {}, {})).to.throw(/addSchema/);
    const validator = new Validator({});
    // @ts-expect-error positional id
    expect(() => validator.addSchema({}, 'https://example.org/data')).to.throw(
      /retrievalURI/
    );
    // @ts-expect-error unsupported draft
    expect(() => new Validator({}, { defaultDraft: '6' })).to.throw(
      /defaultDraft/
    );
  });

  it('shares format overrides by option without altering built-in formats', () => {
    const formats = { email: (s: string): boolean => s === 'local' };
    const schema = { format: 'email' };
    const validator = new Validator(schema, { formats });
    expect(validate('local', schema, { formats }).valid).to.equal(true);
    formats.email = () => false;
    expect(validator.validate('local').valid).to.equal(true);
    expect(validate('local', schema, { formats }).valid).to.equal(false);
    expect(validate('local', schema).valid).to.equal(false);
  });

  it('compiles pattern and patternProperties with the regExp option', () => {
    const schema = {
      properties: { code: { pattern: 'code' } },
      patternProperties: { '^x-': { type: 'number' } }
    } as const;
    const tested: [string, string][] = [];
    const regExp = (pattern: string) => ({
      test(input: string): boolean {
        tested.push([pattern, input]);
        return input === 'allowed' || input === 'matched';
      }
    });
    const validator = new Validator(schema, { regExp });
    const calls = [
      (value: unknown) => validator.validate(value),
      (value: unknown) => validator.validateAt(value, '#'),
      (value: unknown) => validate(value, schema, { regExp })
    ];
    for (const check of calls) {
      tested.length = 0;
      expect(check({ code: 'allowed', 'x-a': 'text' }).valid).to.equal(true);
      expect(tested).to.deep.equal([
        ['code', 'allowed'],
        ['^x-', 'code'],
        ['^x-', 'x-a']
      ]);
      expect(check({ code: 'code' }).errors.at(-1)?.keyword).to.equal(
        'pattern'
      );
      expect(check({ matched: 'text' }).errors[0]?.keyword).to.equal(
        'patternProperties'
      );
    }
    expect(validate({ code: 'code' }, schema).valid).to.equal(true);
  });

  it('surfaces errors from the regExp option', () => {
    const regExp = (): RegExp => {
      throw new SyntaxError('Unsupported pattern.');
    };
    for (const schema of [
      { pattern: 'a' },
      { patternProperties: { a: false } }
    ]) {
      const validator = new Validator(schema, { regExp });
      expect(() =>
        validator.validate('pattern' in schema ? 'a' : { a: 1 })
      ).to.throw(SyntaxError, 'Unsupported pattern.');
    }
    expect(validate('a', { format: 'regex' }, { regExp }).valid).to.equal(true);
  });

  it('keeps Unicode matching by default', () => {
    for (const options of [undefined, {}]) {
      const pattern = '^\\p{L}.$';
      expect(validate('é😀', { pattern }, options).valid).to.equal(true);
      const schema = {
        patternProperties: { [pattern]: true },
        additionalProperties: false
      };
      expect(validate({ 'é😀': 1 }, schema, options).valid).to.equal(true);
      expect(() => validate('a', { pattern: '\\-' }, options)).to.throw(
        SyntaxError
      );
    }
  });

  it('isolates custom formats and subschema keywords between validators', () => {
    const schema = {
      'x-list': [{ $id: 'https://example.org/list', type: 'number' }],
      'x-map': { a: { $id: 'https://example.org/map', type: 'string' } },
      'x-child': { $id: 'https://example.org/child', format: 'example' },
      $ref: 'https://example.org/child'
    };
    const options: ValidationOptions = {
      formats: { example: value => value === 'allowed' },
      schemaKeywords: { 'x-child': 'schema', 'x-map': 'map', 'x-list': 'array' }
    };
    const validator = new Validator(schema, options);
    expect(validator.resolve('https://example.org/list')).to.equal(
      schema['x-list'][0]
    );
    expect(validator.resolve('https://example.org/map')).to.equal(
      schema['x-map'].a
    );
    expect(validator.validate('bad').valid).to.equal(false);
    expect(validator.validate('allowed').valid).to.equal(true);
    expect(validate('bad', { format: 'example' }).valid).to.equal(true);
    expect(() => validate('bad', schema)).to.throw(/Unresolved/);
  });
});

describe('Schema registration', () => {
  const canonical = 'https://schemas.example/user.json';
  const retrievalURI = 'https://cdn.example/user';
  it('finds a document and its anchors and pointers through either URI (#404)', () => {
    const schema = {
      $id: canonical,
      properties: { name: { $ref: canonical + '#/$defs/name' } },
      $defs: { name: { $anchor: 'name', type: 'string' } }
    } as const;
    for (const uri of [canonical, retrievalURI]) {
      const validator = new Validator({ $ref: uri });
      validator.addSchema(schema, { retrievalURI });
      expect(validator.validate({ name: 'Lee' }).valid).to.equal(true);
      expect(validator.validate({ name: 1 }).valid).to.equal(false);
      expect(validator.resolve(uri + '#name')).to.equal(schema.$defs.name);
      expect(validator.validateAt(42, uri + '#/$defs/name').valid).to.equal(
        false
      );
    }
  });

  it('resolves local fragments against the full document URI', () => {
    const child = { $anchor: 'child', type: 'number' } as const;
    const $id = canonical + '?version=1';
    for (const $ref of ['#child', '#/$defs/a~1b~0', '#/$defs/%61~1b~0']) {
      const schema = { $id, $defs: { 'a/b~': child }, $ref };
      const validator = new Validator(schema);
      expect(validator.resolve('#')).to.equal(schema);
      expect(validator.resolve($ref)).to.equal(child);
      expect(validator.validate(1).valid).to.equal(true);
      expect(
        validator.validateAt('bad', $ref).errors[0]?.absoluteKeywordLocation
      ).to.equal($id + '#/$defs/a~1b~0/type');
    }
  });

  it('uses the canonical base for relative refs even when retrieved via an alias', () => {
    const schema = {
      $id: canonical,
      properties: { name: { $ref: 'name.json' } }
    };
    for (const reverse of [true, false]) {
      const validator = new Validator({ $ref: retrievalURI });
      const register = () => validator.addSchema(schema, { retrievalURI });
      if (reverse) register();
      validator.addSchema({
        $id: 'https://cdn.example/name.json',
        type: 'number'
      });
      validator.addSchema({
        $id: 'https://schemas.example/name.json',
        type: 'string'
      });
      if (!reverse) register();
      expect(validator.validate({ name: 'Lee' }).valid).to.equal(true);
      const result = validator.validate({ name: 1 });
      expect(result.valid).to.equal(false);
      expect(result.errors.at(-1)?.absoluteKeywordLocation).to.equal(
        'https://schemas.example/name.json#/type'
      );
      expect(() =>
        validator.addSchema(
          { $id: canonical },
          { retrievalURI: 'https://other.example/user' }
        )
      ).to.throw(/Duplicate schema URI/);
    }
  });

  it('resolves relative identifiers against the retrieval URI, including Draft 4 id', () => {
    for (const id of [
      { $id: 'actual/user' },
      { id: 'actual/user', $schema: 'http://json-schema.org/draft-04/schema#' }
    ]) {
      const schema = { ...id, $ref: 'name' };
      const validator = new Validator(schema, { retrievalURI });
      validator.addSchema(
        { type: 'number' },
        { retrievalURI: 'https://cdn.example/actual/name' }
      );
      expect(validator.resolve(retrievalURI)).to.equal(schema);
      expect(validator.resolve('https://cdn.example/actual/user')).to.equal(
        schema
      );
      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('a').valid).to.equal(false);
    }
  });

  it('uses only the selected dialect’s identifier keyword at every depth', () => {
    for (const defaultDraft of ['4', '7', '2019-09', '2020-12'] as const) {
      const key = defaultDraft === '4' ? 'id' : '$id';
      const other = defaultDraft === '4' ? '$id' : 'id';
      const nested = { [key]: 'nested/', [other]: 'ignored/', $ref: 'name' };
      const validator = new Validator(
        { [other]: 'ignored/', $ref: 'nested/', $defs: { nested } },
        { defaultDraft, retrievalURI }
      );
      validator.addSchema({
        [key]: 'https://cdn.example/nested/name',
        type: 'string'
      });
      expect(validator.resolve('nested/')).to.equal(nested);
      expect(validator.resolve('ignored/')).to.equal(undefined);
      expect(validator.validate('Lee').valid).to.equal(true);
      expect(validator.validate(42).valid).to.equal(false);
    }
  });

  it('ignores unrelated numeric id metadata in a modern schema', () => {
    const schema: Schema = JSON.parse('{"id":123,"type":"string"}');
    expect(validate('Lee', schema).valid).to.equal(true);
  });

  it('preserves frozen objects and separates resolution contexts', () => {
    const child = Object.freeze({ $ref: 'name.json' });
    const schema = Object.freeze({
      properties: Object.freeze({ name: child })
    });
    const validators = [canonical, retrievalURI].map((uri, i) => {
      const validator = new Validator(schema, { retrievalURI: uri });
      validator.addSchema(
        { type: i ? 'number' : 'string' },
        { retrievalURI: new URL('name.json', uri).href }
      );
      return validator;
    });
    expect(
      validators.map(v => v.validate({ name: 'Lee' }).valid)
    ).to.deep.equal([true, false]);
    expect(Reflect.ownKeys(child)).to.deep.equal(['$ref']);
    expect(
      validate(1, Object.freeze({ type: 'string' } as const), { retrievalURI })
        .errors[0]?.absoluteKeywordLocation
    ).to.equal(retrievalURI + '#/type');
  });

  it('allows repeated use within one base but rejects a second base', () => {
    const shared = Object.freeze({ $ref: 'name.json' });
    const validator = new Validator(
      { properties: { first: shared, last: shared } },
      { retrievalURI: canonical }
    );
    validator.addSchema({
      $id: 'https://schemas.example/name.json',
      type: 'string'
    });
    expect(validator.validate({ first: 'Lee', last: 42 }).valid).to.equal(
      false
    );
    expect(validator.validate({ first: 'Lee', last: 'Jones' }).valid).to.equal(
      true
    );
    expect(() => validator.addSchema(shared, { retrievalURI })).to.throw(
      /same schema object.*schemas\.example.*cdn\.example.*copy/i
    );
  });

  it('protects pointer targets under unknown keywords from conflicting bases', () => {
    const shared = { $ref: 'name.json' };
    const validator = new Validator({
      $id: canonical,
      $defs: { name: shared }
    });
    expect(() =>
      validator.addSchema({ $id: retrievalURI, extension: shared })
    ).to.throw(/same schema object/i);
  });

  it('rejects a shared subschema under different embedded bases', () => {
    const shared = { $ref: 'name.json' };
    expect(
      () =>
        new Validator({
          $defs: {
            a: { $id: canonical, properties: { name: shared } },
            b: { $id: retrievalURI, properties: { name: shared } }
          }
        })
    ).to.throw(/same schema object/i);
  });

  it('accepts separate copies on a fresh validator after a nested conflict', () => {
    const shared = { $ref: 'name.json' };
    const first = { $id: canonical, properties: { name: shared } };
    const second = { $id: retrievalURI, properties: { name: shared } };
    const root = { $ref: retrievalURI };
    const failed = new Validator(root);
    failed.addSchema(first);
    expect(() => failed.addSchema(second)).to.throw(/same schema object/i);

    const validator = new Validator(root);
    validator.addSchema(first);
    validator.addSchema(structuredClone(second));
    validator.addSchema({
      $id: 'https://cdn.example/name.json',
      type: 'number'
    });
    expect(validator.validate({ name: 1 }).valid).to.equal(true);
    expect(validator.validate({ name: 'Lee' }).valid).to.equal(false);
  });

  it('allows the same canonical document at multiple retrieval URIs', () => {
    const schema = {
      $id: canonical,
      properties: { name: { type: 'string' } }
    } as const;
    const validator = new Validator(schema, { retrievalURI });
    validator.addSchema(schema, { retrievalURI });
    const mirror = 'https://mirror.example/user';
    validator.addSchema(schema, { retrievalURI: mirror });
    expect(validator.resolve(retrievalURI)).to.equal(schema);
    expect(validator.resolve(mirror + '#/properties/name')).to.equal(
      schema.properties.name
    );
  });

  it('rejects conflicting aliases in either order', () => {
    const other = 'https://schemas.example/other.json';
    for (const [a, b] of [
      [canonical, other],
      [other, canonical]
    ] as const) {
      const validator = new Validator({ $id: a }, { retrievalURI });
      expect(() => validator.addSchema({ $id: b }, { retrievalURI })).to.throw(
        `Duplicate retrieval URI "${retrievalURI}"`
      );
    }
  });

  it('normalizes an empty retrieval fragment for the root and added schemas', () => {
    const schema = {
      $defs: { name: { type: 'string' } },
      $ref: '#/$defs/name'
    } as const;
    const options = { retrievalURI: retrievalURI + '#' };
    const root = new Validator(schema, options);
    const external = new Validator({ $ref: retrievalURI + '#' });
    external.addSchema(schema, options);
    for (const validator of [root, external]) {
      expect(validator.resolve(retrievalURI)).to.equal(schema);
      expect(validator.validate('Lee').valid).to.equal(true);
      expect(validator.validate(1).valid).to.equal(false);
    }
    expect(
      () => new Validator(schema, { retrievalURI: retrievalURI + '#name' })
    ).to.throw(/without a fragment/);
  });

  it('can register and resolve a boolean schema', () => {
    const validator = new Validator({ $ref: retrievalURI });
    validator.addSchema(false, { retrievalURI });
    expect(validator.resolve(retrievalURI)).to.equal(false);
    expect(validator.validate(1).valid).to.equal(false);
    expect(
      validator.validate(1).errors.map(e => e.absoluteKeywordLocation)
    ).to.deep.equal([retrievalURI, retrievalURI]);
    expect(
      validate(1, false, { retrievalURI }).errors[0]?.absoluteKeywordLocation
    ).to.equal(retrievalURI);
  });

  it('checks a nested schema with its own base URI and the root draft', () => {
    const nested = {
      $id: 'child/document',
      $schema: 'http://json-schema.org/draft-07/schema#',
      $defs: { values: { prefixItems: [false] }, name: { $ref: 'name' } }
    } as const;
    const schema = {
      $id: canonical,
      $schema: nested.$schema,
      $defs: { nested }
    };
    const validator = new Validator(schema);
    const name = { type: 'string' } as const;
    validator.addSchema(name, {
      retrievalURI: 'https://schemas.example/child/name'
    });
    expect(validator.resolve('name', nested.$defs.name)).to.equal(name);
    expect(
      validator.validateAt([1], '#/$defs/nested/$defs/values').valid
    ).to.equal(true);
    expect(validator.validateAt(1, nested.$defs.name).valid).to.equal(false);
    expect(validator.resolve('#missing')).to.equal(undefined);
    expect(() => validator.validateAt(1, '#missing')).to.throw(/unresolved/);
    expect(() => validator.validateAt(1, { type: 'string' })).to.throw(
      /unregistered/
    );
  });

  it('rejects two different documents that claim one canonical URI in either order', () => {
    const documents = [
      { $id: canonical, type: 'string' },
      { $id: canonical, type: 'number' }
    ] as const;
    for (const [first, second] of [
      documents,
      [documents[1], documents[0]] as const
    ]) {
      const validator = new Validator({ $ref: canonical });
      validator.addSchema(first, { retrievalURI });
      expect(() =>
        validator.addSchema(second, {
          retrievalURI: 'https://elsewhere.example/user'
        })
      ).to.throw(/Duplicate schema URI/);
    }
  });

  it('resolves a custom dialect by canonical or retrieval URI', () => {
    for (const $schema of [canonical, retrievalURI]) {
      const schema: Schema = { $schema, minimum: 3 };
      expect(() => validate(1, schema)).to.throw(/dialect/);
      const validator = new Validator(schema, { defaultDraft: '7' });
      validator.addSchema(
        {
          $id: canonical,
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $vocabulary: {
            'https://json-schema.org/draft/2020-12/vocab/core': true
          }
        },
        { retrievalURI }
      );
      expect(validator.validate(1).valid).to.equal(true);
    }
  });
});
