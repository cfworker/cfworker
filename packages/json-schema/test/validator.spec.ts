import { expect } from 'chai';
import { dereference } from '../src/dereference.js';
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

    it('leaves the dynamic scope empty after a validation that throws', () => {
      const broken = new Validator(
        {
          $id: 'https://example.com/broken.json',
          $dynamicAnchor: 'node',
          $ref: 'https://example.com/missing.json'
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

  it('finds a schema by its retrieval URI when its $id differs', () => {
    const lookup = dereference(
      {
        $id: 'https://example.com/real-id.json',
        $ref: '#/$defs/str',
        $defs: { str: { type: 'string' } }
      },
      Object.create(null),
      new URL('https://example.com/retrieved-from.json')
    );
    const schema = { $ref: 'https://example.com/retrieved-from.json' };
    dereference(schema, lookup);

    expect(validate('a', schema, '2020-12', lookup).valid).to.equal(true);
    expect(validate(1, schema, '2020-12', lookup).valid).to.equal(false);
  });
});
