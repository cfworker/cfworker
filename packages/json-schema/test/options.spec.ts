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

  it('checks a nested schema with its own base URI and draft', () => {
    const nested = {
      $id: 'child/document',
      $schema: 'http://json-schema.org/draft-07/schema#',
      $defs: { values: { prefixItems: [false] }, name: { $ref: 'name' } }
    } as const;
    const schema = { $id: canonical, $defs: { nested } };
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
      expect(validator.resolve(canonical)).to.equal(first);
    }
  });

  it('resolves a custom dialect by canonical URI before the first validation', () => {
    const schema: Schema = { $schema: canonical, minimum: 3 };
    expect(() => validate(1, schema)).to.throw(/dialect/);
    const validator = new Validator(schema, { defaultDraft: '7' });
    validator.addSchema(
      {
        $id: canonical,
        $vocabulary: {
          'https://json-schema.org/draft/2020-12/vocab/core': true
        }
      },
      { retrievalURI }
    );
    expect(validator.validate(1).valid).to.equal(true);
  });
});
