import { expect } from 'chai';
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

  describe('$id beside $ref', () => {
    const schema = (id: '$id' | 'id') => ({
      [id]: 'https://example.com/base/',
      definitions: {
        foo: { [id]: 'https://example.com/foo.json', type: 'string' },
        base_foo: { [id]: 'foo.json', type: 'number' }
      },
      allOf: [{ [id]: 'https://example.com/', $ref: 'foo.json' }]
    });

    it('does not change the base URI in draft 4', () => {
      const validator = new Validator(schema('id'), '4');

      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('a').valid).to.equal(false);
    });

    it('does not change the base URI in draft 7', () => {
      const validator = new Validator(schema('$id'), '7');

      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('a').valid).to.equal(false);
    });

    it('does not change the base URI when validate builds the lookup', () => {
      expect(validate(1, schema('$id'), '7').valid).to.equal(true);
      expect(validate('a', schema('$id'), '7').valid).to.equal(false);
    });

    it('does not change the base URI in a nested resource in draft 7', () => {
      const { allOf, ...base } = schema('$id');
      const validator = new Validator(
        {
          $id: 'https://example.com/root.json',
          definitions: {
            base: {
              ...base,
              properties: { a: { ...allOf[0] } },
              items: { ...allOf[0] }
            }
          },
          allOf: [{ $ref: 'https://example.com/base/' }]
        },
        '7'
      );

      expect(validator.validate({ a: 1 }).valid).to.equal(true);
      expect(validator.validate({ a: 'a' }).valid).to.equal(false);
      expect(validator.validate([1]).valid).to.equal(true);
      expect(validator.validate(['a']).valid).to.equal(false);
    });

    it('does not change the base URI in an added schema in draft 7', () => {
      const validator = new Validator(
        { $ref: 'https://example.com/base/' },
        '7'
      );

      validator.addSchema(schema('$id'));

      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('a').valid).to.equal(false);
    });

    it('changes the base URI in 2019-09 and 2020-12', () => {
      for (const draft of ['2019-09', '2020-12'] as const) {
        const validator = new Validator(schema('$id'), draft);

        expect(validator.validate('a').valid).to.equal(true);
        expect(validator.validate(1).valid).to.equal(false);
      }
    });

    it('still registers an added schema under the given id in draft 7', () => {
      const validator = new Validator(
        { $ref: 'https://example.com/added.json' },
        '7'
      );

      validator.addSchema(
        {
          $ref: '#/definitions/num',
          definitions: { num: { type: 'number' } }
        },
        'https://example.com/added.json'
      );

      expect(validator.validate(1).valid).to.equal(true);
      expect(validator.validate('a').valid).to.equal(false);
    });

    it('uses an added schema id without its fragment as the base URI', () => {
      const validator = new Validator(
        { $ref: 'https://example.com/a.json#frag' },
        '7'
      );
      validator.addSchema(
        {
          properties: { n: { $ref: '#/definitions/n' } },
          definitions: { n: { type: 'number' } }
        },
        'https://example.com/a.json#frag'
      );
      expect(validator.validate({ n: 1 }).valid).to.equal(true);
      expect(validator.validate({ n: 'a' }).valid).to.equal(false);
    });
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
});
