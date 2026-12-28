import { expect } from 'chai';
import { dereference } from '../src/dereference.js';
import { format } from '../src/format.js';
import { Schema } from '../src/types.js';
import { validate } from '../src/validate.js';
import { Validator } from '../src/validator.js';

describe('Validator', () => {
  it('validates', () => {
    const validator = new Validator({ type: 'number' });

    expect(validator.validate(7).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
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

    validator.addSchema({ type: 'boolean' }, 'https://foo.bar/beep');

    expect(validator.validate(true).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
  });

  it('does not let in-place applicators see annotations of a sibling $ref', () => {
    const $defs = {
      foo: { properties: { foo: true } },
      first: { prefixItems: [true] }
    };
    const objectSchemas: Schema[] = [
      { anyOf: [{ unevaluatedProperties: false }] },
      { allOf: [{ unevaluatedProperties: false }] },
      { oneOf: [{ unevaluatedProperties: false }] },
      { if: {}, then: { unevaluatedProperties: false } },
      { if: { not: {} }, else: { unevaluatedProperties: false } },
      { dependentSchemas: { foo: { unevaluatedProperties: false } } }
    ];
    for (const schema of objectSchemas) {
      const validator = new Validator(
        { $ref: '#/$defs/foo', ...schema, $defs },
        '2020-12'
      );
      const { valid } = validator.validate({ foo: 1 });
      expect(valid, JSON.stringify(schema)).to.equal(false);
    }

    const validator = new Validator(
      { $ref: '#/$defs/first', anyOf: [{ unevaluatedItems: false }], $defs },
      '2020-12'
    );
    expect(validator.validate([1]).valid).to.equal(false);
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
      '2020-12'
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
      '7'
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
      '2019-09',
      false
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
          number: { type: 'number' },
          required: ['name', 'email', 'number']
        }
      },
      '2019-09',
      false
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
      '2020-12',
      false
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
      '2020-12',
      false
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
      '7'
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
      '4'
    );

    expect(validator.validate({ id: 1 }).valid).to.equal(false);
    expect(validator.validate({ id: 1, name: 'Alice' }).valid).to.equal(true);
  });

  describe('issue #338 regressions', () => {
    it('defaults minContains to one when maxContains is present', () => {
      const validator = new Validator(
        { contains: { const: 'urgent' }, maxContains: 1 },
        '2020-12'
      );

      expect(validator.validate(['normal']).valid).to.equal(false);
    });

    it('rejects a fractional non-multiple smaller than the old tolerance', () => {
      const validator = new Validator({ multipleOf: 1e-7 }, '2020-12');

      expect(validator.validate(1.5e-7).valid).to.equal(false);
    });

    it('requires an own object property', () => {
      const validator = new Validator(
        { type: 'object', required: ['constructor'] },
        '2020-12'
      );

      expect(validator.validate({}).valid).to.equal(false);
    });

    it('only applies dependentRequired for an own object property', () => {
      const validator = new Validator(
        { dependentRequired: { constructor: ['name'] } },
        '2020-12'
      );

      expect(validator.validate({}).valid).to.equal(true);
    });

    it('does not consider arrays and objects equal for const', () => {
      expect(
        new Validator({ const: [] }, '2020-12').validate({}).valid
      ).to.equal(false);
      expect(
        new Validator({ const: [1] }, '2020-12').validate({ '0': 1 }).valid
      ).to.equal(false);
    });

    it('considers an empty array and an empty object unique', () => {
      const validator = new Validator({ uniqueItems: true }, '2020-12');

      expect(validator.validate([[], {}]).valid).to.equal(true);
    });

    it('does not interpret dependentRequired entries as subschemas', () => {
      const schemas = [
        { dependentRequired: { id: [] } },
        { dependentRequired: { $id: ['#'] } }
      ];

      for (const schema of schemas) {
        expect(() => new Validator(schema, '2020-12')).not.to.throw();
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
      const validator = new Validator(strictTree, '2020-12');
      validator.addSchema(tree);

      expect(
        validator.validate({ value: 1, children: [{ value: 2 }] }).valid
      ).to.equal(true);
      expect(
        validator.validate({ value: 1, children: [{ valeu: 2 }] }).valid
      ).to.equal(false);
    });

    it('behaves like $ref when no outer resource declares the anchor', () => {
      const validator = new Validator(tree, '2020-12');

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
        '2020-12'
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
        '2020-12'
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
        '2020-12'
      );

      format['nested-validator'] = value => inner.validate(value).valid;
      try {
        expect(inner.validate('a').valid).to.equal(false);
        expect(outer.validate('a').valid).to.equal(false);
      } finally {
        delete format['nested-validator'];
      }
    });

    it('enables dynamic scope when addSchema reuses an indexed schema', () => {
      const validator = new Validator(
        {
          $id: 'https://example.com/root',
          $defs: { item: { $dynamicAnchor: 'item', type: 'string' } },
          properties: { list: { $ref: 'list' } }
        },
        '2020-12'
      );
      expect(validator.validate({}).valid).to.equal(true);

      const list = {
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
        '2020-12'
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
        '2020-12'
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
        '2020-12'
      );
      expect(() => broken.validate({})).to.throw();

      // A leftover scope entry for broken.json would redirect this
      // $dynamicRef to the broken schema.
      const validator = new Validator(tree, '2020-12');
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
      const schema = {
        $id: 'https://example.com/old.json',
        $dynamicRef: '#num',
        $defs: { num: { $dynamicAnchor: 'num', type: 'number' } }
      };

      expect(new Validator(schema, '2019-09').validate('a').valid).to.equal(
        true
      );
      expect(new Validator(schema, '2020-12').validate('a').valid).to.equal(
        false
      );
    });
  });

  describe('a $ref to a location that no keyword makes a schema', () => {
    it('resolves a JSON Pointer into examples, enum, const and default', () => {
      const schemas: Schema[] = [
        { examples: [{ type: 'string' }], $ref: '#/examples/0' },
        {
          $defs: { e: { enum: [1, { type: 'string' }] } },
          $ref: '#/$defs/e/enum/1'
        },
        {
          $defs: { c: { const: { type: 'string' } } },
          $ref: '#/$defs/c/const'
        },
        { default: { a: { b: { type: 'string' } } }, $ref: '#/default/a/b' }
      ];
      for (const schema of schemas) {
        for (const draft of ['7', '2019-09', '2020-12'] as const) {
          const validator = new Validator(schema, draft);
          const text = `${draft} ${JSON.stringify(schema)}`;
          expect(validator.validate('x').valid, text).to.equal(true);
          expect(validator.validate(1).valid, text).to.equal(false);
          // The second call finds the schema that the first call indexed.
          expect(validator.validate(1).valid, text).to.equal(false);
        }
      }
    });

    it('resolves a boolean schema', () => {
      const validator = new Validator(
        {
          examples: [true, false],
          properties: {
            any: { $ref: '#/examples/0' },
            none: { $ref: '#/examples/1' }
          }
        },
        '2020-12'
      );

      expect(validator.validate({ any: 1 }).valid).to.equal(true);
      expect(validator.validate({ none: 1 }).valid).to.equal(false);
    });

    it('decodes the tokens of the pointer', () => {
      const validator = new Validator(
        {
          default: { 'a/b~c d%': { type: 'string' } },
          $ref: '#/default/a~1b~0c%20d%25'
        },
        '2020-12'
      );

      expect(validator.validate('x').valid).to.equal(true);
      expect(validator.validate(1).valid).to.equal(false);
    });

    it('indexes the schema it finds, with its subschemas and references', () => {
      const validator = new Validator(
        {
          $defs: { n: { type: 'number' } },
          examples: [
            {
              properties: {
                a: { $ref: '#/$defs/n' },
                b: { $ref: '#/examples/0/properties/a' }
              }
            }
          ],
          $ref: '#/examples/0'
        },
        '2020-12',
        false
      );

      expect(validator.validate({ a: 1, b: 2 }).valid).to.equal(true);
      const { errors } = validator.validate({ a: 'x', b: 'y' });
      expect(
        errors
          .filter(error => error.keyword === 'type')
          .map(error => error.keywordLocation)
      ).to.deep.equal([
        '#/$ref/properties/a/$ref/type',
        '#/$ref/properties/b/$ref/$ref/type'
      ]);
    });

    it('resolves references in the schema against the enclosing $id', () => {
      const validator = new Validator(
        {
          $id: 'https://example.com/root',
          $defs: {
            n: { type: 'string' },
            inner: {
              $id: 'https://example.com/inner',
              $defs: { n: { type: 'number' } },
              examples: [{ $ref: '#/$defs/n' }]
            }
          },
          $ref: '#/$defs/inner/examples/0'
        },
        '2020-12'
      );

      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('x').valid).to.equal(false);
    });

    it('applies a $dynamicRef in the schema from the first validation', () => {
      const validator = new Validator(
        {
          $defs: { text: { $dynamicAnchor: 'text', type: 'string' } },
          examples: [{ $dynamicRef: '#text' }],
          $ref: '#/examples/0'
        },
        '2020-12'
      );

      expect(validator.validate(1).valid).to.equal(false);
      expect(validator.validate('x').valid).to.equal(true);
    });

    it('leaves a value that is not a schema unresolved', () => {
      const schemas: Schema[] = [
        { required: ['a'], $ref: '#/required' },
        { required: ['a'], $ref: '#/required/0' },
        { examples: [1], $ref: '#/examples/0' },
        { default: null, $ref: '#/default' },
        { examples: [{ type: 'string' }], $ref: '#/examples/1' },
        { examples: [{ type: 'string' }], $ref: '#/examples/%FF' }
      ];
      for (const schema of schemas) {
        const validator = new Validator(schema, '2020-12');
        expect(() => validator.validate('x'), JSON.stringify(schema)).to.throw(
          'Unresolved $ref'
        );
      }
    });

    it('does not take an $id in instance data for an identifier', () => {
      const validator = new Validator(
        {
          $id: 'https://example.com/root',
          enum: [{ $id: 'https://example.com/data', type: 'string' }],
          properties: { a: { $ref: 'https://example.com/data' } }
        },
        '2020-12'
      );

      expect(() => validator.validate({ a: 1 })).to.throw('Unresolved $ref');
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
    expect(validate('a', rootRef, '2020-12', lookup).valid).to.equal(true);
    expect(validate(1, rootRef, '2020-12', lookup).valid).to.equal(false);

    const pointerRef = {
      $id: 'https://example.com/pointer-ref.json',
      $ref: 'https://example.com/retrieved-from.json#/$defs/str'
    };
    dereference(pointerRef, lookup);
    expect(validate('a', pointerRef, '2020-12', lookup).valid).to.equal(true);
    expect(validate(1, pointerRef, '2020-12', lookup).valid).to.equal(false);

    const anchorRef = {
      $id: 'https://example.com/anchor-ref.json',
      $ref: 'https://example.com/retrieved-from.json#s'
    };
    dereference(anchorRef, lookup);
    expect(validate('a', anchorRef, '2020-12', lookup).valid).to.equal(true);
    expect(validate(1, anchorRef, '2020-12', lookup).valid).to.equal(false);

    const dynamicRef = {
      $id: 'https://example.com/dynamic-ref.json',
      $dynamicRef: 'https://example.com/retrieved-from.json#n'
    };
    dereference(dynamicRef, lookup);
    expect(validate(1, dynamicRef, '2020-12', lookup).valid).to.equal(true);
    expect(validate('a', dynamicRef, '2020-12', lookup).valid).to.equal(false);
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
      expect(validate(1, latestRoot, '2020-12', lookup).valid).to.equal(true);
      expect(validate('a', latestRoot, '2020-12', lookup).valid).to.equal(
        false
      );

      const latestItem = {
        $id: 'https://example.com/check-latest-item.json',
        $ref: 'https://example.com/latest.json#/$defs/item'
      };
      dereference(latestItem, lookup);
      expect(validate(1, latestItem, '2020-12', lookup).valid).to.equal(true);
      expect(validate('a', latestItem, '2020-12', lookup).valid).to.equal(
        false
      );

      const latestOk = {
        $id: 'https://example.com/check-latest-ok.json',
        $ref: 'https://example.com/latest.json#/$defs/ok'
      };
      dereference(latestOk, lookup);
      expect(validate(1, latestOk, '2020-12', lookup).valid).to.equal(false);

      expect(lookup['https://example.com/latest.json#/$defs/onlyV2']).to.equal(
        undefined
      );
      expect(lookup['https://example.com/latest.json#s']).to.equal(undefined);

      const v2Item = {
        $id: 'https://example.com/check-v2-item.json',
        $ref: 'https://example.com/v2.json#s'
      };
      dereference(v2Item, lookup);
      expect(validate('a', v2Item, '2020-12', lookup).valid).to.equal(true);
      expect(validate(1, v2Item, '2020-12', lookup).valid).to.equal(false);
    }

    // Two distinct real schemas with the same $id still throw.
    const dupLookup = Object.create(null);
    dereference(makeLatest(), dupLookup);
    expect(() => dereference(makeLatest(), dupLookup)).to.throw(
      'Duplicate schema URI "https://example.com/latest.json".'
    );
  });

  it('rejects a colon in the first segment of a relative-path uri-reference', () => {
    const validator = new Validator({ format: 'uri-reference' }, '2020-12');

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

  it('only accepts T, t, or ASCII space as the date-time separator', () => {
    const validator = new Validator({ format: 'date-time' }, '2020-12');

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
        const validator = new Validator(schema, '2020-12');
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
        '2020-12',
        false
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
      const $defs = { [high]: { type: 'string' }, [low]: { type: 'number' } };
      for (const $ref of [`#/$defs/${high}`, '#/$defs/%ED%A0%80']) {
        const validator = new Validator({ $ref, $defs }, '2020-12');
        expect(validator.validate('x').valid, $ref).to.equal(true);
        expect(validator.validate(1).valid, $ref).to.equal(false);
      }
      const validator = new Validator(
        { $ref: `#/$defs/${low}`, $defs },
        '2020-12'
      );
      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('x').valid).to.equal(false);
    });
  });
});
