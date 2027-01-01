import { expect } from 'chai';
import { dereference, initialBaseURI } from '../src/dereference.js';
import { format } from '../src/format.js';
import { Schema, ValidationOptions } from '../src/types.js';
import { evaluate, resolveOptions } from '../src/validate.js';
import { Validator, validate } from '../src/validator.js';
import { metaSchemas } from './meta-schema.js';

// Exercise lookup alias ownership directly, including spread copies.
function validateIndexed(
  instance: unknown,
  schema: Schema,
  lookup: ReturnType<typeof dereference>
) {
  return evaluate(instance, schema, lookup, resolveOptions());
}

describe('Validator', () => {
  it('validates', () => {
    const validator = new Validator({ type: 'number' });

    expect(validator.validate(7).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
  });

  it('accepts named schema interfaces without an index signature', () => {
    interface StringSchema {
      type: 'string';
    }
    const schema: StringSchema = { type: 'string' };
    expect(new Validator(schema).validate(1).valid).to.equal(false);
  });

  it('omits the implicit document base from schema errors', () => {
    expect(() => validate(1, { $ref: '#missing' }))
      .to.throw(Error)
      .with.property('message', 'Unresolved $ref "#missing".');
    expect(
      () =>
        new Validator({ properties: { name: { $id: initialBaseURI.href } } })
    ).to.throw(/Duplicate schema URI at the implicit base/);
    expect(() =>
      validate(
        1,
        { $ref: 'name' },
        { retrievalURI: 'https://example.org/root' }
      )
    ).to.throw('Absolute URI "https://example.org/name"');
  });

  it('adds schema', () => {
    const validator = new Validator({
      $id: 'https://foo.bar/baz',
      $ref: '/beep'
    });

    validator.addSchema({ $id: 'https://foo.bar/beep', type: 'boolean' });

    expect(validator.validate(true).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
  });

  it('adds schema with specified id', () => {
    const validator = new Validator({
      $id: 'https://foo.bar/baz',
      $ref: '/beep'
    });

    validator.addSchema(
      { type: 'boolean' },
      { retrievalURI: 'https://foo.bar/beep' }
    );

    expect(validator.validate(true).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
  });

  describe('absoluteKeywordLocation', () => {
    const root = 'https://example.com/schema.json';
    const foo = 'https://example.com/foo.json';

    it('keeps the evaluation path and identifies the embedded resource', () => {
      const validator = new Validator({
        $schema: 'https://json-schema.org/draft/2019-09/schema',
        $id: root,
        properties: { foo: { $ref: '#/$defs/foo' } },
        $defs: { foo: { $id: foo, required: ['bar'] } }
      });
      const { errors } = validator.validate({ foo: {} });
      expect(errors.map(e => e.absoluteKeywordLocation)).to.deep.equal([
        root + '#/properties',
        foo,
        foo + '#/required'
      ]);
      expect(errors[2]).to.deep.include({
        instanceLocation: '#/foo',
        keywordLocation: '#/properties/foo/$ref/required',
        keyword: 'required',
        error: 'Instance does not have required property "bar".'
      });
    });

    it('uses the canonical pointer through nested references and anchors', () => {
      const validator = new Validator({
        $id: root,
        $ref: '#/$defs/item',
        $defs: { item: { $ref: 'foo.json#field' } }
      });
      validator.addSchema(
        {
          $defs: { 'a/b~ #': { $anchor: 'field', type: 'string' } }
        },
        { retrievalURI: foo }
      );
      const target = foo + '#/$defs/a~1b~0%20%23';
      expect(
        validator.validate(1).errors.map(e => e.absoluteKeywordLocation)
      ).to.deep.equal([root + '#/$defs/item', target, target + '/type']);
    });

    it('resolves relative embedded ids and keeps sibling errors separate', () => {
      const { errors } = validate(
        { a: 1, b: 2 },
        {
          $id: root,
          properties: { a: { $id: 'foo.json', type: 'string' }, b: false }
        },
        { shortCircuit: false }
      );
      expect(errors.map(e => e.absoluteKeywordLocation)).to.deep.equal([
        root + '#/properties',
        foo + '#/type',
        root + '#/properties',
        root + '#/properties/b'
      ]);
      expect(errors[3]).to.deep.include({
        keywordLocation: '#/properties/b',
        instanceLocation: '#/b'
      });
    });

    it('keeps the schema path for false without an absolute base', () => {
      const { errors } = validate([1], { items: false });
      expect(errors[1]).to.deep.include({
        keywordLocation: '#/items',
        instanceLocation: '#/0'
      });
      expect(errors[1]).not.to.have.property('absoluteKeywordLocation');
    });

    it('uses the requested pointer when two fields share an object', () => {
      const name = { type: 'string' } as const;
      const pointer = '#/$defs/last';
      const validator = new Validator({
        $id: root,
        $defs: { first: name, last: name },
        $ref: pointer
      });
      for (const result of [
        validator.validate(42),
        validator.validateAt(42, pointer)
      ]) {
        expect(result.errors.at(-1)?.absoluteKeywordLocation).to.equal(
          root + pointer + '/type'
        );
      }
    });

    it('points to a referenced false schema', () => {
      const { errors } = validate(1, {
        $id: root,
        $ref: '#/$defs/foo/properties/deny',
        $defs: { foo: { $id: foo, properties: { deny: false } } }
      });
      expect(errors.map(e => e.absoluteKeywordLocation)).to.deep.equal([
        foo + '#/properties/deny',
        foo + '#/properties/deny'
      ]);
      expect(errors[1]?.keywordLocation).to.equal('#/$ref');
    });

    it('uses a canonical id in preference to the retrieval URI', () => {
      const schema = { $ref: root };
      const lookup = dereference(schema);
      dereference({ $id: foo, type: 'string' }, lookup, new URL(root));
      const { errors } = validateIndexed(1, schema, lookup);
      expect(errors.map(e => e.absoluteKeywordLocation)).to.deep.equal([
        foo,
        foo + '#/type'
      ]);
    });

    it('uses an explicit retrieval URI for a schema without an id', () => {
      const schema = { $ref: root };
      const lookup = dereference(schema);
      dereference({ type: 'string' }, lookup, new URL(root));
      const { errors } = validateIndexed(1, schema, lookup);
      expect(errors.map(e => e.absoluteKeywordLocation)).to.deep.equal([
        root,
        root + '#/type'
      ]);
    });

    it('uses the dynamically selected resource for recursive references', () => {
      for (const dynamic of [true, false]) {
        const anchor = dynamic
          ? { $dynamicAnchor: 'item' }
          : { $recursiveAnchor: true };
        const ref: Schema = dynamic
          ? { $dynamicRef: '#item' }
          : { $recursiveRef: '#' };
        const validator = new Validator(
          { $id: root, ...anchor, $ref: foo, required: ['id'] },
          { defaultDraft: dynamic ? '2020-12' : '2019-09' }
        );
        validator.addSchema({
          $id: foo,
          ...anchor,
          properties: { child: ref }
        });
        const { errors } = validator.validate({ id: 1, child: {} });
        expect(errors.map(e => e.absoluteKeywordLocation)).to.deep.equal([
          foo,
          foo + '#/properties',
          root,
          root + '#/required'
        ]);
      }
    });

    it('omits locations based on the default base URI', () => {
      for (const schema of [{}, { $id: 'relative.json' }]) {
        const { errors } = validate(1, {
          ...schema,
          $ref: '#/$defs/item',
          $defs: { item: { type: 'string' }, named: { $id: foo } }
        });
        expect(errors).to.have.length(2);
        for (const error of errors) {
          expect(error).not.to.have.property('absoluteKeywordLocation');
        }
      }
    });

    it('keeps anonymous reference errors out of the enclosing resource', () => {
      const validator = new Validator({ $id: root, $ref: initialBaseURI.href });
      validator.addSchema({ type: 'string' });
      const { errors } = validator.validate(1);
      expect(errors).to.have.length(2);
      for (const error of errors) {
        expect(error).not.to.have.property('absoluteKeywordLocation');
      }
    });

    it('keeps false schema paths relative in an anonymous target', () => {
      const validator = new Validator({ $id: root, $ref: initialBaseURI.href });
      validator.addSchema({ properties: { bad: false } });
      const { errors } = validator.validate({ bad: 1 });
      expect(errors[2]).to.deep.include({
        keywordLocation: '#/$ref/properties/bad',
        instanceLocation: '#/bad'
      });
      expect(errors[2]).not.to.have.property('absoluteKeywordLocation');
    });

    it('distinguishes explicit and default bases across lookup copies', () => {
      const common = dereference({ $id: root });
      const first = { ...common };
      const second = { ...common };
      const named = { $id: initialBaseURI.href, type: 'string' } as const;
      const anonymous = { type: 'string' } as const;
      dereference(named, first);
      dereference(anonymous, second);
      expect(
        validateIndexed(1, named, first).errors[0]?.absoluteKeywordLocation
      ).to.equal(initialBaseURI.href + '#/type');
      expect(
        validateIndexed(1, anonymous, second).errors[0]
      ).not.to.have.property('absoluteKeywordLocation');
    });
  });

  describe('format assertions', () => {
    it('reads frozen options without modifying them', () => {
      const options = Object.freeze({ formatAssertions: false });
      const schema = { format: 'email' };
      expect(new Validator(schema, options).validate('invalid')).to.deep.equal({
        valid: true,
        errors: []
      });
      expect(validate('invalid', schema, options).valid).to.equal(true);
      expect(
        validate('invalid', schema, { formatAssertions: true }).valid
      ).to.equal(false);
    });

    it('propagates through applicators and references without skipping other keywords', () => {
      const id = 'https://example.com/address';
      const validator = new Validator(
        { properties: { addresses: { items: { allOf: [{ $ref: id }] } } } },
        { defaultDraft: '2019-09', formatAssertions: false }
      );
      validator.addSchema(
        { type: 'string', format: 'email', minLength: 2 },
        { retrievalURI: id }
      );
      expect(validator.validate({ addresses: ['invalid'] }).valid).to.equal(
        true
      );
      expect(validator.validate({ addresses: ['x'] }).valid).to.equal(false);
      expect(validator.validate({ addresses: [1] }).valid).to.equal(false);
    });

    it('allows collecting all errors while ignoring format', () => {
      const schema: Schema = {
        properties: { a: { format: 'email' }, b: false, c: false }
      };
      const data = { a: 'invalid', b: 1, c: 2 };
      const options: ValidationOptions = {
        defaultDraft: '7',
        formatAssertions: false
      };
      const first = new Validator(schema, options);
      const all = { ...options, shortCircuit: false };
      const locations = (result: ReturnType<typeof validate>) =>
        result.errors
          .filter(error => error.keyword === 'false')
          .map(error => error.instanceLocation);
      expect(locations(first.validate(data))).to.deep.equal(['#/b']);
      expect(
        locations(new Validator(schema, all).validate(data))
      ).to.deep.equal(['#/b', '#/c']);
      expect(locations(validate(data, schema, all))).to.deep.equal([
        '#/b',
        '#/c'
      ]);
    });
  });

  describe('draft selection', () => {
    it('ignores unevaluatedProperties in drafts 4 and 7 (#184)', () => {
      const schema: Schema = {
        properties: { name: { type: 'string' } },
        unevaluatedProperties: false
      };
      const data = { name: 'Alice', extra: 1 };
      for (const draft of ['4', '7', '2019-09', '2020-12'] as const) {
        const expected = draft === '4' || draft === '7';
        const validator = new Validator(schema, { defaultDraft: draft });
        expect(validator.validate(data).valid, draft).to.equal(expected);
        expect(
          validate(data, schema, { defaultDraft: draft }).valid,
          draft
        ).to.equal(expected);
        expect(validator.validate({ name: 1 }).valid, draft).to.equal(false);
      }
    });

    it('honors the root $schema over the default draft (#154)', () => {
      const schema = {
        $schema: 'http://json-schema.org/draft-07/schema#',
        $ref: '#/definitions/any',
        definitions: { any: {} },
        type: 'string'
      } satisfies Schema;
      const validator = new Validator(schema);
      expect(validator.validate(1).valid).to.equal(true);
      expect(validate(1, schema).valid).to.equal(true);
      expect(new Validator(schema, {}).validate(1).valid).to.equal(true);
      expect(validate(1, schema, {}).valid).to.equal(true);

      const options: ValidationOptions = Object.freeze({
        defaultDraft: '2020-12'
      });
      expect(new Validator(schema, options).validate(1).valid).to.equal(true);
      expect(validate(1, schema, options).valid).to.equal(true);
    });

    it('applies a declared draft to subschemas reached via a pointer', () => {
      const schema = {
        $schema: 'http://json-schema.org/draft-07/schema#',
        definitions: { values: { prefixItems: [false] } },
        properties: { list: { $ref: '#/definitions/values' } }
      };
      expect(
        validate({ list: [1] }, schema, { defaultDraft: '2020-12' }).valid
      ).to.equal(true);
    });

    it('passes the selected draft to a referenced schema without $schema', () => {
      const id = 'https://example.com/values';
      const validator = new Validator({ $ref: id }, { defaultDraft: '4' });
      validator.addSchema({ id, items: { const: 1, type: 'number' } });
      expect(validator.validate([2]).valid).to.equal(true);
      expect(validator.validate(['a']).valid).to.equal(false);
    });
  });

  describe('one dialect per validator', () => {
    const id = 'https://example.com/target';
    const legacy = 'http://json-schema.org/draft-07/schema#';
    const modern = 'https://json-schema.org/draft/2020-12/schema';

    it('rejects an incompatible external resource even before it is referenced', () => {
      const validator = new Validator(
        { $schema: legacy },
        { defaultDraft: '2020-12' }
      );
      expect(() => validator.addSchema({ $id: id, $schema: modern })).to.throw(
        'Mixed schema dialects. Expected draft 7 but found draft 2020-12.'
      );
      expect(validator.resolve(id)).to.equal(undefined);
      validator.addSchema({ $id: id, prefixItems: [false] });
      expect(validator.validateAt([1], id).valid).to.equal(true);
    });

    it('rejects a conflicting embedded declaration during construction', () => {
      const schema = { $defs: { nested: { $id: id, $schema: legacy } } };
      expect(() => new Validator(schema)).to.throw(
        /Expected draft 2020-12 but found draft 7/
      );
      expect(() => validate({}, schema)).to.throw(/Mixed schema dialects/);
    });

    it('leaves $schema in instance data and unknown keywords alone', () => {
      const example = { $schema: legacy };
      const schema = { $schema: modern, const: example, 'x-example': example };
      expect(validate(example, schema).valid).to.equal(true);
      expect(
        () =>
          new Validator(schema, { schemaKeywords: { 'x-example': 'schema' } })
      ).to.throw(/Mixed schema dialects/);
    });

    it('accepts equivalent declarations and keeps the root dialect through pointers', () => {
      const validator = new Validator(
        { $schema: legacy, $ref: id + '#/definitions/list' },
        { defaultDraft: '2020-12' }
      );
      const list = { prefixItems: [false] };
      validator.addSchema({
        $id: id,
        $schema: 'https://json-schema.org/draft-07/schema',
        definitions: { list }
      });
      expect(validator.validate([1]).valid).to.equal(true);
      expect(validator.validateAt([1], list).valid).to.equal(true);
      expect(
        validator.validateAt([1], id + '#/definitions/list').valid
      ).to.equal(true);
    });

    it('keeps the caller draft when the target omits $schema', () => {
      const target = {
        $id: id,
        $ref: '#/definitions/any',
        definitions: { any: {} },
        type: 'string'
      } satisfies Schema;
      const old = new Validator({ $ref: id }, { defaultDraft: '7' });
      const modern = new Validator({ $ref: id }, { defaultDraft: '2020-12' });
      old.addSchema(target);
      modern.addSchema(target);

      expect(old.validate(1).valid).to.equal(true);
      expect(modern.validate(1).valid).to.equal(false);
    });
  });

  describe('$vocabulary', () => {
    const $schema = 'https://example.com/dialect';
    const prefix = 'https://json-schema.org/draft/2020-12/vocab/';
    function meta(vocabularies: Record<string, boolean>) {
      return {
        $id: $schema,
        $vocabulary: { [prefix + 'core']: true, ...vocabularies }
      };
    }

    it('uses the registered meta-schema, even when added after validation', () => {
      const schema: Schema = {
        $schema,
        required: ['value'],
        properties: { value: { type: 'number' }, forbidden: false }
      };
      const validator = new Validator(schema, { defaultDraft: '2020-12' });
      expect(() => validator.validate({})).to.throw(
        /Unresolved schema dialect/
      );
      validator.addSchema(meta({ [prefix + 'applicator']: true }));
      expect(validator.validate({}).valid).to.equal(true);
      expect(validator.validate({ value: 'a' }).valid).to.equal(true);
      expect(validator.validate({ forbidden: 1 }).valid).to.equal(false);

      const other = new Validator(schema, { defaultDraft: '2020-12' });
      other.addSchema(meta({ [prefix + 'validation']: false }));
      expect(other.validate({}).valid).to.equal(false);
      expect(other.validate({ value: 1, forbidden: 1 }).valid).to.equal(true);
    });

    it('rejects an unrelated custom dialect on the meta-schema', () => {
      const validator = new Validator({ $schema });
      expect(() =>
        validator.addSchema({
          ...meta({}),
          $schema: 'https://example.com/other'
        })
      ).to.throw(/Mixed schema dialects/);
    });

    it('applies a custom vocabulary to embedded and external schemas alike', () => {
      const validator = new Validator({
        $id: 'https://example.com/root',
        $schema,
        $defs: { child: { $id: 'child', type: 'number' } },
        properties: {
          a: { $ref: 'child' },
          b: { $ref: 'external' }
        }
      });
      validator.addSchema({
        ...meta({ [prefix + 'applicator']: true }),
        $schema: 'https://json-schema.org/draft/2020-12/schema'
      });
      validator.addSchema({
        $id: 'https://example.com/external',
        type: 'number'
      });
      expect(validator.validate({ a: 'a', b: 'b' }).valid).to.equal(true);
      expect(validator.validateAt('a', '#/$defs/child').valid).to.equal(true);
      expect(validator.validateAt('b', 'external').valid).to.equal(true);
      expect(() =>
        validator.addSchema({
          $id: 'https://example.com/other',
          $schema: 'https://json-schema.org/draft/2020-12/schema'
        })
      ).to.throw(/Mixed schema dialects/);
    });

    it('keeps format and unevaluated keywords separate from validation', () => {
      const schema = { $schema, format: 'ipv4', unevaluatedProperties: false };
      const validation = new Validator(schema, { defaultDraft: '2020-12' });
      validation.addSchema(meta({ [prefix + 'validation']: true }));
      expect(validation.validate('invalid').valid).to.equal(true);
      expect(validation.validate({ extra: 1 }).valid).to.equal(true);

      const other = new Validator(schema, { defaultDraft: '2020-12' });
      other.addSchema(
        meta({
          [prefix + 'unevaluated']: true,
          [prefix + 'format-assertion']: false
        })
      );
      expect(other.validate('invalid').valid).to.equal(false);
      expect(other.validate({ extra: 1 }).valid).to.equal(false);
    });

    it('uses the keywords defined by each applicator vocabulary', () => {
      const schema = {
        $schema,
        prefixItems: [false],
        unevaluatedProperties: false
      };
      const old = 'https://json-schema.org/draft/2019-09/vocab/';
      const v2019 = new Validator(schema, { defaultDraft: '2019-09' });
      v2019.addSchema(
        {
          $vocabulary: { [old + 'core']: true, [old + 'applicator']: true }
        },
        { retrievalURI: $schema }
      );
      expect(v2019.validate([1]).valid).to.equal(true);
      expect(v2019.validate({ a: 1 }).valid).to.equal(false);

      const v2020 = new Validator(schema, { defaultDraft: '2020-12' });
      v2020.addSchema(meta({ [prefix + 'applicator']: true }));
      expect(v2020.validate([1]).valid).to.equal(false);
      expect(v2020.validate({ a: 1 }).valid).to.equal(true);
    });

    it('keeps the built-in format policy for standard meta-schema URIs', () => {
      const standard = 'https://json-schema.org/draft/2020-12/schema';
      const builtin = metaSchemas.find(schema => schema.$id === standard)!;
      for (const $schema of [standard, standard + '#', 'schema']) {
        const validator = new Validator(
          {
            $id: 'https://json-schema.org/draft/2020-12/example',
            $schema,
            format: 'ipv4'
          },
          { defaultDraft: '2020-12' }
        );
        validator.addSchema(builtin);
        expect(validator.validate('invalid').valid, $schema).to.equal(false);
      }
    });

    it('skips disabled keyword groups in a core-only dialect', () => {
      const validator = new Validator(
        {
          $schema,
          type: 'string',
          properties: { a: false },
          unevaluatedProperties: false,
          format: 'ipv4'
        },
        { defaultDraft: '2020-12' }
      );
      validator.addSchema(meta({}));
      expect(validator.validate({ a: 1 }).valid).to.equal(true);
      expect(validator.validate('invalid').valid).to.equal(true);
    });

    it('distinguishes format annotations from assertions in custom dialects', () => {
      const annotation = new Validator(
        { $schema, format: 'ipv4' },
        { defaultDraft: '2020-12' }
      );
      annotation.addSchema(meta({ [prefix + 'format-annotation']: true }));
      expect(annotation.validate('invalid').valid).to.equal(true);
      const assertion = new Validator(
        { $schema, format: 'unknown-format' },
        { defaultDraft: '2020-12' }
      );
      assertion.addSchema(meta({ [prefix + 'format-assertion']: true }));
      expect(() => assertion.validate('abc')).to.throw(
        'Unknown format "unknown-format"'
      );
    });

    it('honors an explicit format-assertion vocabulary when optional checks are off', () => {
      const validator = new Validator(
        { $schema, format: 'ipv4' },
        {
          defaultDraft: '2020-12',
          formatAssertions: false
        }
      );
      expect(() => validator.validate('invalid')).to.throw(
        /Unresolved schema dialect/
      );
      validator.addSchema(meta({ [prefix + 'format-assertion']: true }));
      expect(validator.validate('invalid').valid).to.equal(false);
      expect(validator.validate('127.0.0.1').valid).to.equal(true);
    });

    it('rejects unknown required vocabularies only when used as a meta-schema', () => {
      const custom = meta({ 'https://example.com/unknown': true });
      expect(validate(1, custom, { defaultDraft: '2020-12' }).valid).to.equal(
        true
      );
      const validator = new Validator({ $schema }, { defaultDraft: '2020-12' });
      validator.addSchema(custom);
      expect(() => validator.validate(1)).to.throw(
        'https://example.com/unknown'
      );
    });

    it('requires core when the meta-schema declares vocabularies', () => {
      const validator = new Validator({ $schema }, { defaultDraft: '2019-09' });
      validator.addSchema({ $id: $schema, $vocabulary: {} });
      expect(() => validator.validate(1)).to.throw('core vocabulary');
    });
  });

  it('does not let in-place applicators see annotations of a sibling $ref', () => {
    const $defs = {
      foo: { properties: { foo: true } },
      first: { prefixItems: [true] }
    };
    const objectSchemas = [
      { anyOf: [{ unevaluatedProperties: false }] },
      { allOf: [{ unevaluatedProperties: false }] },
      { oneOf: [{ unevaluatedProperties: false }] },
      { if: {}, then: { unevaluatedProperties: false } },
      { if: { not: {} }, else: { unevaluatedProperties: false } },
      { dependentSchemas: { foo: { unevaluatedProperties: false } } }
    ] satisfies Schema[];
    for (const schema of objectSchemas) {
      const validator = new Validator(
        { $ref: '#/$defs/foo', ...schema, $defs },
        { defaultDraft: '2020-12' }
      );
      const { valid } = validator.validate({ foo: 1 });
      expect(valid, JSON.stringify(schema)).to.equal(false);
    }

    const validator = new Validator(
      { $ref: '#/$defs/first', anyOf: [{ unevaluatedItems: false }], $defs },
      { defaultDraft: '2020-12' }
    );
    expect(validator.validate([1]).valid).to.equal(false);
  });

  it('keeps the enclosing base URI for pointers into unknown keywords', () => {
    const validator = new Validator(
      {
        $id: 'https://example.com/root',
        $defs: { value: { type: 'number' } },
        metadata: { $id: 'other', $ref: '#/$defs/value' },
        $ref: '#/metadata'
      },
      { defaultDraft: '2020-12' }
    );

    expect(validator.validate(1).valid).to.equal(true);
    expect(validator.validate('a').valid).to.equal(false);
  });

  it('ignores ids and anchors even under known keywords nested in metadata', () => {
    const lookup = dereference({
      $id: 'https://example.com/root',
      metadata: {
        properties: {
          value: { id: 'other' },
          label: { $anchor: 'label' },
          item: { $dynamicAnchor: 'item' }
        }
      }
    });

    expect(lookup['https://example.com/other']).to.equal(undefined);
    expect(lookup['https://example.com/root#label']).to.equal(undefined);
    expect(lookup['https://example.com/root#item']).to.equal(undefined);
  });

  it('registers ids under custom schema keywords', () => {
    const child = { $id: 'https://example.com/child' };
    const validator = new Validator(
      { 'x-schema': child },
      { schemaKeywords: { 'x-schema': 'schema' } }
    );
    expect(validator.resolve(child.$id)).to.equal(child);
  });

  it('still detects duplicate schema ids in contentSchema and $defs', () => {
    const $id = 'https://example.com/shared';
    expect(() =>
      dereference({
        contentMediaType: 'application/json',
        contentSchema: { $id },
        $defs: { other: { $id } }
      })
    ).to.throw('Duplicate schema URI "https://example.com/shared".');
  });

  it('keeps anchors of an embedded resource out of the enclosing resource', () => {
    const validator = new Validator(
      {
        $id: 'https://example.com/root.json',
        $ref: '#num',
        $defs: {
          num: { $anchor: 'num', type: 'number' },
          other: {
            $id: 'other.json',
            $defs: { str: { $anchor: 'num', type: 'string' } }
          }
        }
      },
      { defaultDraft: '2020-12' }
    );

    expect(validator.validate(1).valid).to.equal(true);
    expect(validator.validate('a').valid).to.equal(false);
  });

  it('keeps fragment ids of an embedded resource out of the enclosing resource', () => {
    const validator = new Validator(
      {
        $id: 'https://example.com/root.json',
        $ref: '#num',
        definitions: {
          num: { $id: '#num', type: 'number' },
          other: {
            $id: 'other.json',
            definitions: { str: { $id: '#num', type: 'string' } }
          }
        }
      },
      { defaultDraft: '7' }
    );

    expect(validator.validate(1).valid).to.equal(true);
    expect(validator.validate('a').valid).to.equal(false);
  });

  it('validate all array entries with nested errors', () => {
    const validator = new Validator(
      {
        type: 'array',
        items: {
          name: { type: 'string' },
          email: { type: 'string' },
          required: ['name', 'email']
        }
      },
      { defaultDraft: '2019-09', shortCircuit: false }
    );

    const res = validator.validate([
      {
        name: 'hello'
        //missing email
      },
      {
        //missing name
        email: 'a@b.c'
      }
    ]);
    expect(res.valid).to.equal(false);
    expect(res.errors.length).to.equal(4);
  });

  it('validate all object properties with nested errors', () => {
    const validator = new Validator(
      {
        type: 'object',
        properties: {
          name: { type: 'string' },
          email: { type: 'string' },
          number: { type: 'number' }
        },
        required: ['name', 'email', 'number']
      },
      { defaultDraft: '2019-09', shortCircuit: false }
    );

    const res = validator.validate({
      name: 'hello',
      email: 5, //invalid type
      number: 'Hello' //invalid type
    });
    expect(res.valid).to.equal(false);
    expect(res.errors.length).to.equal(4);
  });

  it('does not report a declared property that fails its own schema as additional', () => {
    const validator = new Validator(
      {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['To-Do', 'Doing', 'Review'] }
        },
        patternProperties: { '^x-': { type: 'string' } },
        additionalProperties: false
      },
      { defaultDraft: '2020-12', shortCircuit: false }
    );

    const res = validator.validate({ status: 123, 'x-note': 1, extra: true });
    expect(res.valid).to.equal(false);
    expect(
      res.errors
        .filter(e => e.keyword === 'additionalProperties')
        .map(e => e.error)
    ).to.deep.equal([
      'Property "extra" does not match additional properties schema.'
    ]);
  });

  it('still leaves a declared property that fails its own schema unevaluated', () => {
    const validator = new Validator(
      {
        type: 'object',
        allOf: [{ properties: { status: { type: 'string' } } }],
        unevaluatedProperties: false
      },
      { defaultDraft: '2020-12', shortCircuit: false }
    );

    const res = validator.validate({ status: 123 });
    expect(res.valid).to.equal(false);
    expect(
      res.errors.some(e => e.keyword === 'unevaluatedProperties')
    ).to.equal(true);
  });

  it('does not treat a property dependency named id as a schema URI', () => {
    const validator = new Validator(
      { $id: 'https://example.com/form', dependencies: { id: ['name'] } },
      { defaultDraft: '7' }
    );

    validator.addSchema({ $id: 'https://example.com/name' });
    expect(validator.validate({ id: 1 }).valid).to.equal(false);
    expect(validator.validate({ id: 1, name: 'Alice' }).valid).to.equal(true);
  });

  it('resolves $ref in a schema dependency named id', () => {
    const validator = new Validator(
      {
        definitions: { named: { required: ['name'] } },
        dependencies: { id: { $ref: '#/definitions/named' } }
      },
      { defaultDraft: '4' }
    );

    expect(validator.validate({ id: 1 }).valid).to.equal(false);
    expect(validator.validate({ id: 1, name: 'Alice' }).valid).to.equal(true);
  });

  describe('issue #338 regressions', () => {
    it('defaults minContains to one when maxContains is present', () => {
      const validator = new Validator(
        { contains: { const: 'urgent' }, maxContains: 1 },
        { defaultDraft: '2020-12' }
      );

      expect(validator.validate(['normal']).valid).to.equal(false);
    });

    it('rejects a fractional non-multiple smaller than the old tolerance', () => {
      const validator = new Validator(
        { multipleOf: 1e-7 },
        { defaultDraft: '2020-12' }
      );

      expect(validator.validate(1.5e-7).valid).to.equal(false);
    });

    it('requires an own object property', () => {
      const validator = new Validator(
        { type: 'object', required: ['constructor'] },
        { defaultDraft: '2020-12' }
      );

      expect(validator.validate({}).valid).to.equal(false);
    });

    it('only applies dependentRequired for an own object property', () => {
      const validator = new Validator(
        { dependentRequired: { constructor: ['name'] } },
        { defaultDraft: '2020-12' }
      );

      expect(validator.validate({}).valid).to.equal(true);
    });

    it('does not consider arrays and objects equal for const', () => {
      expect(
        new Validator({ const: [] }, { defaultDraft: '2020-12' }).validate({})
          .valid
      ).to.equal(false);
      expect(
        new Validator({ const: [1] }, { defaultDraft: '2020-12' }).validate({
          '0': 1
        }).valid
      ).to.equal(false);
    });

    it('considers an empty array and an empty object unique', () => {
      const validator = new Validator(
        { uniqueItems: true },
        { defaultDraft: '2020-12' }
      );

      expect(validator.validate([[], {}]).valid).to.equal(true);
    });

    it('does not interpret dependentRequired entries as subschemas', () => {
      const schemas = [
        { dependentRequired: { id: [] } },
        { dependentRequired: { $id: ['#'] } }
      ];

      for (const schema of schemas) {
        expect(
          () => new Validator(schema, { defaultDraft: '2020-12' })
        ).not.to.throw();
      }
    });
  });

  describe('$dynamicRef', () => {
    // A generic tree whose node type an extending schema narrows.
    const tree: Schema = {
      $id: 'https://example.com/tree.json',
      $dynamicAnchor: 'node',
      type: 'object',
      properties: {
        value: true,
        children: { type: 'array', items: { $dynamicRef: '#node' } }
      }
    };
    const strictTree: Schema = {
      $id: 'https://example.com/strict-tree.json',
      $dynamicAnchor: 'node',
      $ref: 'tree.json',
      unevaluatedProperties: false
    };

    it('resolves to the outermost $dynamicAnchor in the dynamic scope', () => {
      const validator = new Validator(strictTree, { defaultDraft: '2020-12' });
      validator.addSchema(tree);

      expect(
        validator.validate({ value: 1, children: [{ value: 2 }] }).valid
      ).to.equal(true);
      expect(
        validator.validate({ value: 1, children: [{ valeu: 2 }] }).valid
      ).to.equal(false);
    });

    it('behaves like $ref when no outer resource declares the anchor', () => {
      const validator = new Validator(tree, { defaultDraft: '2020-12' });

      expect(
        validator.validate({ value: 1, children: [{ valeu: 2 }] }).valid
      ).to.equal(true);
      expect(validator.validate({ children: [1] }).valid).to.equal(false);
    });

    it('does not follow an $anchor of the same name', () => {
      const validator = new Validator(
        {
          $id: 'https://example.com/root.json',
          $ref: 'list.json',
          $defs: {
            item: { $anchor: 'item', type: 'string' },
            list: {
              $id: 'list.json',
              type: 'array',
              items: { $dynamicRef: '#item' },
              $defs: { any: { $dynamicAnchor: 'item' } }
            }
          }
        },
        { defaultDraft: '2020-12' }
      );

      expect(validator.validate([1, 'a']).valid).to.equal(true);
    });

    it('starts a fresh scope when a format calls another validator', () => {
      const inner = new Validator(
        {
          $id: 'https://example.com/inner',
          $dynamicRef: '#item',
          $defs: { item: { $dynamicAnchor: 'item', type: 'number' } }
        },
        { defaultDraft: '2020-12' }
      );
      inner.addSchema({
        $id: 'https://example.com/outer',
        $dynamicAnchor: 'item',
        type: 'string'
      });
      const outer = new Validator(
        {
          $id: 'https://example.com/outer',
          $dynamicRef: '#check',
          $defs: {
            check: { $dynamicAnchor: 'check', format: 'nested-validator' }
          }
        },
        {
          formats: { 'nested-validator': value => inner.validate(value).valid }
        }
      );
      expect(inner.validate('a').valid).to.equal(false);
      expect(outer.validate('a').valid).to.equal(false);
    });

    it('enables dynamic scope when addSchema reuses an indexed schema', () => {
      const validator = new Validator(
        {
          $id: 'https://example.com/root',
          $defs: { item: { $dynamicAnchor: 'item', type: 'string' } },
          properties: { list: { $ref: 'list' } }
        },
        { defaultDraft: '2020-12' }
      );
      expect(validator.validate({}).valid).to.equal(true);

      const list: Schema = {
        $id: 'https://example.com/list',
        items: { $dynamicRef: '#item' },
        $defs: { item: { $dynamicAnchor: 'item', type: 'number' } }
      };
      dereference(list);
      validator.addSchema(list);
      expect(validator.validate({ list: ['a'] }).valid).to.equal(true);
      expect(validator.validate({ list: [1] }).valid).to.equal(false);
    });

    it('keeps $dynamicRef annotations out of a sibling $ref', () => {
      const validator = new Validator(
        {
          $dynamicRef: '#fields',
          $ref: '#/$defs/closed',
          $defs: {
            fields: {
              $dynamicAnchor: 'fields',
              properties: { x: true },
              prefixItems: [true]
            },
            closed: { unevaluatedProperties: false, unevaluatedItems: false }
          }
        },
        { defaultDraft: '2020-12' }
      );
      expect(validator.validate({ x: 1 }).valid).to.equal(false);
      expect(validator.validate([1]).valid).to.equal(false);
    });

    it('merges annotations from both references into their parent', () => {
      const validator = new Validator(
        {
          $dynamicRef: '#/$defs/a',
          $ref: '#/$defs/b',
          $defs: {
            a: { properties: { a: true } },
            b: { properties: { b: true } }
          },
          unevaluatedProperties: false
        },
        { defaultDraft: '2020-12' }
      );
      expect(validator.validate({ a: 1, b: 2 }).valid).to.equal(true);
      expect(validator.validate({ c: 3 }).valid).to.equal(false);
    });

    it('leaves the dynamic scope empty after a validation that throws', () => {
      const broken = new Validator(
        {
          $id: 'https://example.com/broken.json',
          $dynamicAnchor: 'node',
          $dynamicRef: 'https://example.com/missing.json'
        },
        { defaultDraft: '2020-12' }
      );
      expect(() => broken.validate({})).to.throw();

      // A leftover scope entry for broken.json would redirect this
      // $dynamicRef to the broken schema.
      const validator = new Validator(tree, { defaultDraft: '2020-12' });
      validator.addSchema({
        $id: 'https://example.com/broken.json',
        $dynamicAnchor: 'node',
        type: 'string'
      });
      expect(validator.validate({ children: [{ value: 1 }] }).valid).to.equal(
        true
      );
    });

    it('is ignored before draft 2020-12', () => {
      const schema: Schema = {
        $id: 'https://example.com/old.json',
        $dynamicRef: '#num',
        $defs: { num: { $dynamicAnchor: 'num', type: 'number' } }
      };

      expect(
        new Validator(schema, { defaultDraft: '2019-09' }).validate('a').valid
      ).to.equal(true);
      expect(
        new Validator(schema, { defaultDraft: '2020-12' }).validate('a').valid
      ).to.equal(false);
    });
  });

  it('finds a schema by its retrieval URI when its $id differs', () => {
    const lookup = dereference(
      {
        $id: 'https://example.com/real-id.json',
        $ref: '#/$defs/str',
        $defs: {
          str: { $anchor: 's', type: 'string' },
          num: { $dynamicAnchor: 'n', type: 'number' }
        }
      },
      Object.create(null),
      new URL('https://example.com/retrieved-from.json')
    );

    const rootRef = {
      $id: 'https://example.com/root-ref.json',
      $ref: 'https://example.com/retrieved-from.json'
    };
    dereference(rootRef, lookup);
    expect(validateIndexed('a', rootRef, lookup).valid).to.equal(true);
    expect(validateIndexed(1, rootRef, lookup).valid).to.equal(false);

    const pointerRef = {
      $id: 'https://example.com/pointer-ref.json',
      $ref: 'https://example.com/retrieved-from.json#/$defs/str'
    };
    dereference(pointerRef, lookup);
    expect(validateIndexed('a', pointerRef, lookup).valid).to.equal(true);
    expect(validateIndexed(1, pointerRef, lookup).valid).to.equal(false);

    const anchorRef = {
      $id: 'https://example.com/anchor-ref.json',
      $ref: 'https://example.com/retrieved-from.json#s'
    };
    dereference(anchorRef, lookup);
    expect(validateIndexed('a', anchorRef, lookup).valid).to.equal(true);
    expect(validateIndexed(1, anchorRef, lookup).valid).to.equal(false);

    const dynamicRef = {
      $id: 'https://example.com/dynamic-ref.json',
      $dynamicRef: 'https://example.com/retrieved-from.json#n'
    };
    dereference(dynamicRef, lookup);
    expect(validateIndexed(1, dynamicRef, lookup).valid).to.equal(true);
    expect(validateIndexed('a', dynamicRef, lookup).valid).to.equal(false);
  });

  it('keeps canonical IDs distinct from aliases when reusing a schema', () => {
    const schema = { $id: 'schema.json' };
    const first = new URL('https://example.com/a/schema.json');
    const second = new URL('https://example.com/b/schema.json');
    dereference(schema, Object.create(null), first);
    const lookup = dereference(schema, Object.create(null), second);
    expect(() => dereference({ $id: second.href }, lookup)).to.throw(
      `Duplicate schema URI "${second.href}".`
    );
  });

  it('adds and removes retrieval aliases without enumerating the shared lookup', () => {
    const lookup = new Proxy(Object.create(null), {
      ownKeys() {
        throw new Error('Unexpected scan of the lookup.');
      }
    });
    const latest = new URL('https://example.com/latest');
    const nested = { $id: 'nested', $anchor: 'item' };
    const schema = { $id: 'https://example.com/v2', $defs: { nested } };
    dereference(schema, lookup, latest);
    expect(lookup[latest.href + '#/$defs/nested']).to.equal(nested);
    expect(lookup[latest.href + '#item']).to.equal(undefined);

    dereference({ $id: latest.href }, lookup);
    expect(lookup[latest.href + '#/$defs/nested']).to.equal(undefined);
    expect(lookup['https://example.com/nested#item']).to.equal(nested);
  });

  it('lets a schema with a matching $id replace a retrieval URI alias regardless of load order', () => {
    const makeV2 = (): Schema => ({
      $id: 'https://example.com/v2.json',
      type: 'string',
      $defs: {
        item: { $anchor: 's', type: 'string' },
        onlyV2: { type: 'boolean' },
        ok: true
      }
    });
    const makeLatest = (): Schema => ({
      $id: 'https://example.com/latest.json',
      type: 'number',
      $defs: {
        item: { type: 'number' },
        ok: false
      }
    });

    // Alias registered first, real $id second.
    const aliasFirst = Object.create(null);
    dereference(
      makeV2(),
      aliasFirst,
      new URL('https://example.com/latest.json')
    );
    dereference(makeLatest(), aliasFirst);

    // Real $id registered first, alias second.
    const realFirst = Object.create(null);
    dereference(makeLatest(), realFirst);
    dereference(
      makeV2(),
      realFirst,
      new URL('https://example.com/latest.json')
    );

    for (const lookup of [aliasFirst, realFirst]) {
      const latestRoot = {
        $id: 'https://example.com/check-latest-root.json',
        $ref: 'https://example.com/latest.json'
      };
      dereference(latestRoot, lookup);
      expect(validateIndexed(1, latestRoot, lookup).valid).to.equal(true);
      expect(validateIndexed('a', latestRoot, lookup).valid).to.equal(false);

      const latestItem = {
        $id: 'https://example.com/check-latest-item.json',
        $ref: 'https://example.com/latest.json#/$defs/item'
      };
      dereference(latestItem, lookup);
      expect(validateIndexed(1, latestItem, lookup).valid).to.equal(true);
      expect(validateIndexed('a', latestItem, lookup).valid).to.equal(false);

      const latestOk = {
        $id: 'https://example.com/check-latest-ok.json',
        $ref: 'https://example.com/latest.json#/$defs/ok'
      };
      dereference(latestOk, lookup);
      expect(validateIndexed(1, latestOk, lookup).valid).to.equal(false);

      expect(lookup['https://example.com/latest.json#/$defs/onlyV2']).to.equal(
        undefined
      );
      expect(lookup['https://example.com/latest.json#s']).to.equal(undefined);

      const v2Item = {
        $id: 'https://example.com/check-v2-item.json',
        $ref: 'https://example.com/v2.json#s'
      };
      dereference(v2Item, lookup);
      expect(validateIndexed('a', v2Item, lookup).valid).to.equal(true);
      expect(validateIndexed(1, v2Item, lookup).valid).to.equal(false);
    }

    // Two distinct real schemas with the same $id still throw.
    const dupLookup = Object.create(null);
    dereference(makeLatest(), dupLookup);
    expect(() => dereference(makeLatest(), dupLookup)).to.throw(
      'Duplicate schema URI "https://example.com/latest.json".'
    );
  });

  describe('$recursiveRef', () => {
    it('checks subschemas in items against the full 2019-09 meta-schema', () => {
      const id = 'https://json-schema.org/draft/2019-09/';
      const validator = new Validator(
        { $ref: `${id}schema` },
        { defaultDraft: '2019-09' }
      );
      for (const schema of metaSchemas) {
        if (schema.$id?.startsWith(id)) validator.addSchema(schema);
      }

      for (const items of [{ type: 'foo' }, [{ type: 'foo' }]]) {
        expect(validator.validate({ items }).valid).to.equal(false);
      }
      for (const items of [{ type: 'string' }, [{ type: 'string' }], true]) {
        expect(validator.validate({ items }).valid).to.equal(true);
      }
    });

    for (const keyword of ['anyOf', 'allOf', 'oneOf']) {
      it(`resolves to the outermost $recursiveAnchor inside ${keyword}`, () => {
        const validator = new Validator(
          {
            $id: 'https://example.com/strict-tree',
            $recursiveAnchor: true,
            $ref: 'tree',
            unevaluatedProperties: false
          },
          { defaultDraft: '2019-09' }
        );
        validator.addSchema({
          $id: 'https://example.com/tree',
          $recursiveAnchor: true,
          type: 'object',
          properties: {
            data: true,
            next: { [keyword]: [{ $recursiveRef: '#' }] }
          }
        });

        expect(validator.validate({ next: { data: 1 } }).valid).to.equal(true);
        expect(validator.validate({ next: { daat: 1 } }).valid).to.equal(false);
      });
    }

    it('behaves like $ref when its target has no $recursiveAnchor', () => {
      const validator = new Validator(
        {
          $id: 'https://example.com/outer',
          $recursiveAnchor: true,
          $ref: 'list',
          maxItems: 1
        },
        { defaultDraft: '2019-09' }
      );
      validator.addSchema({
        $id: 'https://example.com/list',
        type: 'array',
        items: { $recursiveRef: '#' }
      });

      expect(validator.validate([[[], []]]).valid).to.equal(true);
      expect(validator.validate([[1]]).valid).to.equal(false);
    });

    it('uses the outer anchor when a schema is added under a second id', () => {
      const tree: Schema = {
        $recursiveAnchor: true,
        type: 'object',
        properties: { next: { $recursiveRef: '#' } }
      };
      for (const id of ['https://example.com/v1', 'https://example.com/v2']) {
        const validator = new Validator(
          { $ref: id },
          { defaultDraft: '2019-09' }
        );
        validator.addSchema(tree, { retrievalURI: id });

        expect(validator.validate({ next: {} }).valid).to.equal(true);
        expect(validator.validate({ next: 1 }).valid).to.equal(false);
      }
    });
  });

  it('allows a question mark in a json-pointer-uri-fragment', () => {
    const validator = new Validator(
      { format: 'json-pointer-uri-fragment' },
      '2020-12'
    );

    for (const valid of ['#', '#/a', '#/a?b', '#/?', '#/a~0b/c~1d', '#/%25']) {
      expect(validator.validate(valid).valid, valid).to.equal(true);
    }

    for (const invalid of [
      '',
      '/a?b',
      '#a?b',
      '#/a~2',
      '#/a#b',
      '#/a b',
      '#/%'
    ]) {
      expect(validator.validate(invalid).valid, invalid).to.equal(false);
    }
  });

  it('rejects pathological url inputs without catastrophic backtracking', () => {
    const validator = new Validator({ format: 'url' }, '2020-12');

    for (const valid of [
      'http://example.com',
      'https://sub.acme-1.example:8080/path?q=1#frag',
      'https://user:pass@example.com/a',
      'https://user@example.com',
      'ftp://files.example.org/pub',
      'http://8.8.8.8/dns'
    ]) {
      expect(validator.validate(valid).valid, valid).to.equal(true);
    }

    for (const invalid of [
      'http://example',
      'http://-example.com',
      'http://example-.com',
      'http://ex--ample.com',
      'http://127.0.0.1',
      'http://example.com/a b',
      `http://${'a'.repeat(250)}!`,
      `http://${':'.repeat(20_000)}!`,
      `http://${'u@a.aa/'.repeat(5_000)} `,
      `http://${'u@a.aa/'.repeat(5_000)}\u3000`
    ]) {
      const start = performance.now();
      expect(validator.validate(invalid).valid, invalid.slice(0, 40)).to.equal(
        false
      );
      expect(performance.now() - start, invalid.slice(0, 40)).to.be.lessThan(
        500
      );
    }
  });

  describe('hostname', () => {
    const hostname = format['hostname']!;

    it('reserves double hyphens in the third and fourth positions', () => {
      expect(hostname('ab--cd.example')).to.equal(false);
      expect(hostname('www.ab--cd')).to.equal(false);
      expect(hostname('a--b.example')).to.equal(true);
      expect(hostname('abc--d.example')).to.equal(true);
    });

    it('checks the whole ASCII hostname when a label is Punycode', () => {
      expect(hostname('www.XN--BCHER-KVA.example')).to.equal(true);
      expect(hostname('www.XN--X.example')).to.equal(false);
      expect(hostname('bücher.example')).to.equal(false);
      expect(hostname('a0.xn--4db')).to.equal(true);
      expect(hostname('0a.xn--4db')).to.equal(false);
      expect(hostname('xn--4db.0a')).to.equal(false);
    });
  });

  describe('idn-hostname', () => {
    const hostname = new Validator(
      { format: 'idn-hostname' },
      { defaultDraft: '2020-12' }
    );
    const email = new Validator(
      { format: 'idn-email' },
      { defaultDraft: '2020-12' }
    );

    it('applies the same label rules after decoding Punycode', () => {
      for (const host of ['bücher.example', 'XN--BCHER-KVA.example']) {
        expect(hostname.validate(host).valid, host).to.equal(true);
      }
      for (const host of ['a·l.cat', 'xn--al-0ea.cat', '💡', 'xn--ds8h']) {
        expect(hostname.validate(host).valid, host).to.equal(false);
      }
      expect(hostname.validate('xn--xy-lnf0lney10nca').valid).to.equal(false);
      expect(hostname.validate('0a.xn--4db').valid).to.equal(false);
    });

    it('checks every joiner and every label in a bidirectional domain', () => {
      for (const host of ['بي\u200cبي\u200cبي', 'a0.א', 'א.a0']) {
        expect(hostname.validate(host).valid, host).to.equal(true);
        expect(email.validate('user@' + host).valid, host).to.equal(true);
      }
      for (const host of ['क्\u200cषx\u200cy', '0a.א', 'א.0a']) {
        expect(hostname.validate(host).valid, host).to.equal(false);
        expect(email.validate('user@' + host).valid, host).to.equal(false);
      }
    });

    it('maps and normalizes Unicode input before checking each label', () => {
      // Jamo can compose into a syllable. A standalone jamo is disallowed.
      expect(hostname.validate('\u1100\u1161.test').valid).to.equal(true);
      expect(hostname.validate('\u1100.test').valid).to.equal(false);
      expect(hostname.validate('a\u20d0b').valid).to.equal(false);
      // The aleph symbol maps to a right-to-left Hebrew letter.
      expect(hostname.validate('aℵb').valid).to.equal(false);
      expect(hostname.validate('א\u0870א').valid).to.equal(true);
      expect(hostname.validate('א\u1ac1א').valid).to.equal(true);
    });

    it('requires Punycode to encode an already normalized label', () => {
      expect(hostname.validate('cafe\u0301').valid).to.equal(true);
      expect(hostname.validate('xn--cafe-yvc').valid).to.equal(false);
      expect(hostname.validate('xn--caf-dma').valid).to.equal(true);
      expect(hostname.validate('xn--zca').valid).to.equal(true); // ß
      expect(hostname.validate('xn--kkg').valid).to.equal(false); // ẞ
    });

    it('counts separators and the xn-- prefix in DNS length limits', () => {
      const label = 'é'.repeat(57);
      const domain = (label + '。').repeat(3) + 'a'.repeat(61);
      expect(hostname.validate(label).valid).to.equal(true);
      expect(hostname.validate(label + 'é').valid).to.equal(false);
      expect(hostname.validate(domain).valid).to.equal(true);
      expect(hostname.validate(domain + 'a').valid).to.equal(false);
      expect(hostname.validate('a.'.repeat(126) + 'a').valid).to.equal(true);
      expect(hostname.validate('a.'.repeat(127) + 'a').valid).to.equal(false);
    });

    it('rejects URL syntax and malformed labels without throwing', () => {
      for (const host of [
        'user@例.test',
        '例.test:443',
        '例.test/path',
        '例.test?query',
        '例.test#fragment',
        '例.test\\path',
        '例.%61',
        '例.te\tst',
        'xn--' + '9'.repeat(59),
        '\ud800.test'
      ]) {
        expect(hostname.validate(host).valid, JSON.stringify(host)).to.equal(
          false
        );
      }
    });
  });

  describe('idn-email', () => {
    const email = new Validator(
      { format: 'email' },
      { defaultDraft: '2020-12' }
    );
    const idn = new Validator(
      { format: 'idn-email' },
      { defaultDraft: '2020-12' }
    );

    it('extends the local part and domain independently', () => {
      for (const address of [
        'δοκιμή@example.com',
        'user@例え.テスト',
        '"名@前\\"字"@例え.テスト',
        'δοκιμή@[192.0.2.1]',
        '名@[IPv6:::1]'
      ]) {
        expect(idn.validate(address).valid, address).to.equal(true);
        expect(email.validate(address).valid, address).to.equal(false);
      }
      expect(idn.validate('"name\\é"@example.com').valid).to.equal(false);
      expect(idn.validate('\ud800@example.com').valid).to.equal(false);
      expect(idn.validate('user@\udfff.example').valid).to.equal(false);
    });

    it('counts the 64-octet local part limit in UTF-8', () => {
      for (const name of ['é'.repeat(32), '🙂'.repeat(16)]) {
        expect(idn.validate(name + '@example.com').valid).to.equal(true);
        expect(idn.validate(name + 'x@example.com').valid).to.equal(false);
      }
    });

    it('checks DNS length limits after converting Unicode labels to ASCII', () => {
      const label = 'é'.repeat(57); // 63 octets in Punycode, including xn--
      expect(idn.validate('a@' + label).valid).to.equal(true);
      expect(idn.validate('a@' + label + 'é').valid).to.equal(false);

      const domain = (label + '.').repeat(3) + 'a'.repeat(61);
      expect(idn.validate('a@' + domain).valid).to.equal(true);
      expect(idn.validate('a@' + domain + 'a').valid).to.equal(false);
    });

    it('checks punctuation and digits in the context of each domain label', () => {
      for (const host of ['l·l.cat', 'α͵β', 'א׳ב', 'カ・ナ', 'ب٠.ب۰']) {
        expect(idn.validate('user@' + host).valid, host).to.equal(true);
      }
      for (const host of ['a·l.cat', 'α͵', '׳ב', 'abc・.カ', 'ب٠۰']) {
        expect(idn.validate('user@' + host).valid, host).to.equal(false);
      }
    });

    it('treats the domain as a sequence of labels, including numeric labels', () => {
      expect(idn.validate('user@例.123').valid).to.equal(true);
      for (const host of [
        '-例.test',
        '例-.test',
        'ab--例.test',
        '例..test',
        '例.test:80',
        '例.test/path',
        '例.test?query',
        '例.test#fragment',
        '例.test\\path',
        '例.%61',
        '例.te\tst',
        '例.💡'
      ]) {
        const address = 'user@' + host;
        expect(idn.validate(address).valid, address).to.equal(false);
      }
    });
  });

  it('allows an index manipulation in a relative-json-pointer', () => {
    const validator = new Validator(
      { format: 'relative-json-pointer' },
      '2020-12'
    );

    for (const valid of ['0-1', '0+1', '0-1#', '2+10/foo/0', '1-0/a~1b']) {
      expect(validator.validate(valid).valid, valid).to.equal(true);
    }

    for (const invalid of [
      '-1',
      '+1/foo',
      '0+',
      '0-/foo',
      '0+01',
      '0+-1',
      '0+1-1',
      '0-1foo',
      '0-1#/foo'
    ]) {
      expect(validator.validate(invalid).valid, invalid).to.equal(false);
    }
  });

  it('rejects a colon in the first segment of a relative-path uri-reference', () => {
    const validator = new Validator(
      { format: 'uri-reference' },
      { defaultDraft: '2020-12' }
    );

    for (const invalid of [
      '1:b',
      ':b',
      'a_b:c',
      '1:b/c',
      '1:b?q',
      '1:b#f',
      'http://example.com:abc',
      'http://a@b@example.com/'
    ]) {
      expect(validator.validate(invalid).valid, invalid).to.equal(false);
    }

    for (const valid of [
      'a:b',
      'urn:isbn:0451450523',
      'foo:',
      'foo:?q',
      'foo:#f',
      'a/b:c',
      '/1:b',
      '//example.com/1:b',
      '?1:b',
      '#1:b',
      ''
    ]) {
      expect(validator.validate(valid).valid, valid).to.equal(true);
    }
  });

  it('allows an empty path after the scheme of a uri', () => {
    const validator = new Validator({ format: 'uri' }, '2020-12');

    for (const valid of [
      'mailto:?to=a@example.com&subject=hi',
      'about:',
      'foo:?q',
      'foo:#f',
      'foo:?q#f'
    ]) {
      expect(validator.validate(valid).valid, valid).to.equal(true);
    }

    for (const invalid of ['', '?q', '#f', ':', ':?q', '1a:?q', 'foo:?q r']) {
      expect(validator.validate(invalid).valid, invalid).to.equal(false);
    }
  });

  describe('iri and iri-reference', () => {
    const iri = new Validator({ format: 'iri' }, { defaultDraft: '2020-12' });
    const reference = new Validator(
      { format: 'iri-reference' },
      { defaultDraft: '2020-12' }
    );

    it('allows Unicode in both formats and relative paths only in references', () => {
      const absolute = 'https://名前@例え.テスト/道%20順?町=東京#地図';
      expect(iri.validate(absolute).valid).to.equal(true);
      expect(reference.validate(absolute).valid).to.equal(true);
      expect(iri.validate('道/順').valid).to.equal(false);
      expect(reference.validate('道/順').valid).to.equal(true);
      expect(
        new Validator({ format: 'uri' }).validate(absolute).valid
      ).to.equal(false);
    });

    it('allows an empty path after the scheme', () => {
      for (const value of ['x:', 'x:?q=東京', 'x:#地図']) {
        expect(iri.validate(value).valid, value).to.equal(true);
        expect(reference.validate(value).valid, value).to.equal(true);
      }
    });

    it('allows private-use characters only in the query', () => {
      for (const char of ['\ue000', '\uf8ff', '\u{f0000}', '\u{10fffd}']) {
        expect(
          iri.validate('https://例.test/?q=' + char + '#x').valid
        ).to.equal(true);
        expect(reference.validate('?' + char).valid).to.equal(true);
        expect(reference.validate('/' + char + '?q').valid).to.equal(false);
        expect(reference.validate('?q#' + char).valid).to.equal(false);
        expect(reference.validate('#?q=' + char).valid).to.equal(false);
      }
    });

    it('preserves URI syntax and rejects characters outside the IRI ranges', () => {
      for (const valid of [
        '/\u00a0',
        '/\u{1fffd}',
        '/\u{e1000}',
        '/\u{efffd}'
      ]) {
        expect(reference.validate(valid).valid, valid).to.equal(true);
      }
      for (const invalid of [
        'htτp://example.com',
        '//例.test:８０',
        '/例%2',
        '/例%zz',
        '/\u009f',
        '/\ud800',
        '/\udfff',
        '/\ufdd0',
        '/\u{1fffe}',
        '/\u{e0fff}',
        '?\u{10fffe}'
      ]) {
        expect(
          reference.validate(invalid).valid,
          JSON.stringify(invalid)
        ).to.equal(false);
      }
    });
  });

  it('only accepts T, t, or ASCII space as the date-time separator', () => {
    const validator = new Validator(
      { format: 'date-time' },
      { defaultDraft: '2020-12' }
    );

    for (const valid of [
      '1990-12-31T23:59:59Z',
      '1990-12-31t23:59:59z',
      '1990-12-31 23:59:59Z',
      '1990-12-31 15:59:50.123-08:00'
    ]) {
      expect(validator.validate(valid).valid, JSON.stringify(valid)).to.equal(
        true
      );
    }

    for (const invalid of [
      '1990-12-31\t23:59:59Z',
      '1990-12-31\n23:59:59Z',
      '1990-12-31\r23:59:59Z',
      '1990-12-31\f23:59:59Z',
      '1990-12-31\v23:59:59Z',
      '1990-12-31\u00a023:59:59Z',
      '1990-12-31\u300023:59:59Z',
      '1990-12-31  23:59:59Z'
    ]) {
      expect(
        validator.validate(invalid).valid,
        JSON.stringify(invalid)
      ).to.equal(false);
    }
  });

  // JSON allows a lone surrogate in a string (RFC 8259 section 8.2), and
  // JSON.parse keeps it. encodeURI throws a URIError for such a string.
  describe('a property name with a lone surrogate', () => {
    const high = '\ud800';
    const low = '\udfff';

    it('validates under each keyword that visits properties', () => {
      const cases: [schema: Schema, valid: object, invalid: object][] = [
        [
          { additionalProperties: { type: 'number' } },
          { [high]: 1 },
          { [high]: 'x' }
        ],
        [
          { patternProperties: { '': { type: 'number' } } },
          { [high]: 1 },
          { [high]: 'x' }
        ],
        [
          { unevaluatedProperties: { type: 'number' } },
          { [high]: 1 },
          { [high]: 'x' }
        ],
        [
          { properties: { [high]: { type: 'number' } } },
          { [high]: 1 },
          { [high]: 'x' }
        ],
        [
          { propertyNames: { maxLength: 1 } },
          { [high]: 1 },
          { [high + high]: 1 }
        ],
        [
          { dependentSchemas: { [high]: { required: ['a'] } } },
          { [high]: 1, a: 1 },
          { [high]: 1 }
        ]
      ];
      for (const [schema, valid, invalid] of cases) {
        const validator = new Validator(schema, { defaultDraft: '2020-12' });
        const text = JSON.stringify(schema);
        expect(validator.validate(valid).valid, text).to.equal(true);
        expect(validator.validate(invalid).valid, text).to.equal(false);
      }
    });

    it('validates an instance that JSON.parse returns', () => {
      const validator = new Validator({ additionalProperties: false });

      expect(validator.validate(JSON.parse('{"\\ud800": 1}')).valid).to.equal(
        false
      );
    });

    it('gives each property name its own instance location', () => {
      const validator = new Validator(
        { additionalProperties: { type: 'string' } },
        { defaultDraft: '2020-12', shortCircuit: false }
      );
      const { errors } = validator.validate({
        [high]: 1,
        [low]: 2,
        [`a${high}/~#\u00e9`]: 3,
        '\ud83d\ude00': 4,
        '\ufffd': 5
      });

      expect(
        errors
          .filter(error => error.keyword === 'type')
          .map(error => error.instanceLocation)
      ).to.deep.equal([
        '#/%ED%A0%80',
        '#/%ED%BF%BF',
        '#/a%ED%A0%80~1~0%23%C3%A9',
        '#/%F0%9F%98%80',
        '#/%EF%BF%BD'
      ]);
    });

    it('indexes a schema under such a name and resolves a $ref to it', () => {
      const $defs: Record<string, Schema> = {
        [high]: { type: 'string' },
        [low]: { type: 'number' }
      };
      for (const $ref of [`#/$defs/${high}`, '#/$defs/%ED%A0%80']) {
        const validator = new Validator(
          { $ref, $defs },
          { defaultDraft: '2020-12' }
        );
        expect(validator.validate('x').valid, $ref).to.equal(true);
        expect(validator.validate(1).valid, $ref).to.equal(false);
      }
      const validator = new Validator(
        { $ref: `#/$defs/${low}`, $defs },
        { defaultDraft: '2020-12' }
      );
      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('x').valid).to.equal(false);
    });
  });

  describe('error output', () => {
    const errorsOf = (schema: Schema, instance: any, draft?: '4') =>
      new Validator(schema, {
        defaultDraft: draft ?? '2020-12',
        shortCircuit: false
      })
        .validate(instance)
        .errors.map(({ keyword, keywordLocation, error }) => ({
          keyword,
          keywordLocation,
          error
        }));

    it('locates a dependentRequired error at the dependentRequired keyword', () => {
      expect(
        errorsOf({ dependentRequired: { a: ['b'] } }, { a: 1 })
      ).to.deep.equal([
        {
          keyword: 'dependentRequired',
          keywordLocation: '#/dependentRequired',
          error: 'Instance has "a" but does not have "b".'
        }
      ]);
    });

    it('says that an instance over maxProperties has too many properties', () => {
      expect(errorsOf({ maxProperties: 1 }, { a: 1, b: 2 })).to.deep.equal([
        {
          keyword: 'maxProperties',
          keywordLocation: '#/maxProperties',
          error: 'Instance has more than 1 properties.'
        }
      ]);
      expect(errorsOf({ minProperties: 1 }, {})).to.deep.equal([
        {
          keyword: 'minProperties',
          keywordLocation: '#/minProperties',
          error: 'Instance does not have at least 1 properties.'
        }
      ]);
    });

    it('says "or equal to" for both exclusive limits', () => {
      expect(errorsOf({ exclusiveMinimum: 5 }, 5)).to.deep.equal([
        {
          keyword: 'exclusiveMinimum',
          keywordLocation: '#/exclusiveMinimum',
          error: '5 is less than or equal to 5.'
        }
      ]);
      expect(errorsOf({ exclusiveMaximum: 5 }, 5)).to.deep.equal([
        {
          keyword: 'exclusiveMaximum',
          keywordLocation: '#/exclusiveMaximum',
          error: '5 is greater than or equal to 5.'
        }
      ]);
    });

    it('puts one space before the limit in a draft 4 error', () => {
      const error = (schema: Schema, instance: number) =>
        errorsOf(schema, instance, '4').map(e => e.error);

      expect(error({ minimum: 5 }, 4)).to.deep.equal(['4 is less than 5.']);
      expect(error({ maximum: 5 }, 6)).to.deep.equal(['6 is greater than 5.']);
      expect(error({ minimum: 5, exclusiveMinimum: true }, 5)).to.deep.equal([
        '5 is less than or equal to 5.'
      ]);
      expect(error({ maximum: 5, exclusiveMaximum: true }, 5)).to.deep.equal([
        '5 is greater than or equal to 5.'
      ]);
    });
  });
});
