import { expect } from 'chai';
import {
  validate,
  Validator,
  type Schema,
  type ValidationOptions
} from '../src/index.js';
import { appliesToDraft, drafts } from './drafts.js';
import { suites } from './json-schema-test-suite.js';
import { metaSchemas } from './meta-schema.js';
import type { SchemaTest } from './types.js';
import { unsupportedTests } from './unsupported.js';

const metaSchemaURIs = {
  '4': 'http://json-schema.org/draft-04/schema#',
  '7': 'http://json-schema.org/draft-07/schema#',
  '2019-09': 'https://json-schema.org/draft/2019-09/schema',
  '2020-12': 'https://json-schema.org/draft/2020-12/schema'
};

function loadSchemas(
  { schema, externalSchemas }: Pick<SchemaTest, 'schema' | 'externalSchemas'>,
  options?: ValidationOptions
) {
  const validator = new Validator(schema, options);
  // Custom meta-schemas are supplied by the test in externalSchemas.
  const dialect =
    (typeof schema === 'object' && schema.$schema) ||
    metaSchemaURIs[options?.defaultDraft ?? '2020-12'];
  for (const meta of metaSchemas) {
    if (meta.$schema === dialect) validator.addSchema(meta);
  }
  for (const [retrievalURI, external] of Object.entries(
    externalSchemas ?? {}
  )) {
    validator.addSchema(external, { retrievalURI });
  }
  return validator;
}

function testKey(...parts: string[]) {
  return JSON.stringify(parts);
}

describe('JSON Schema test runner', () => {
  it('selects compatible drafts, including ranges with gaps', () => {
    const select = (compatibility?: string) =>
      drafts.filter(draft => appliesToDraft(draft, compatibility));

    expect(select()).to.deep.equal(['4', '7', '2019-09', '2020-12']);
    expect(select('=2019')).to.deep.equal(['2019-09']);
    expect(select('6,<=2019')).to.deep.equal(['7', '2019-09']);
    expect(select('<=4,2020')).to.deep.equal(['4', '2020-12']);
    expect(select('4,<=6,9999')).to.deep.equal(['4']);
    expect(select('9999')).to.deep.equal([]);
  });

  it('isolates external schemas that share a retrieval URI', () => {
    const uri = 'https://example.org/shared';
    const schema = { $ref: uri };
    const first = loadSchemas({
      schema,
      externalSchemas: { [uri]: { type: 'string' } }
    });
    const second = loadSchemas({
      schema,
      externalSchemas: { [uri]: { type: 'number' } }
    });
    expect(first.validate(1).valid).to.equal(false);
    expect(second.validate(1).valid).to.equal(true);
  });
});

describe('json-schema', () => {
  const stale = new Set<string>();
  for (const [name, cases] of Object.entries(unsupportedTests)) {
    for (const [description, expected] of Object.entries(cases)) {
      if (typeof expected === 'string') {
        stale.add(testKey(name, description));
      } else {
        for (const example of Object.keys(expected)) {
          stale.add(testKey(name, description, example));
        }
      }
    }
  }

  for (const { draft, name, tests } of suites) {
    describe(name, () => {
      for (const test of tests) {
        describe(test.description, () => {
          const options = {
            defaultDraft: draft,
            formatAssertions: !test.tags?.includes('format-annotation')
          };
          const unsupported = unsupportedTests[name]?.[test.description];
          if (typeof unsupported === 'string') {
            stale.delete(testKey(name, test.description));
            for (const { description } of test.tests) {
              it(`${description} (schema rejected)`, () => {
                expect(() => loadSchemas(test, options))
                  .to.throw(Error)
                  .with.property('message', unsupported);
              });
            }
            return;
          }

          let validator: Validator;
          before(() => {
            validator = loadSchemas(test, options);
          });
          for (const { data, valid, description, debug } of test.tests) {
            const expected = unsupported?.[description];
            if (expected)
              stale.delete(testKey(name, test.description, description));

            (debug ? it.only : it)(description, () => {
              if (debug) {
                debugger;
              }
              const run = () => validator.validate(data).valid;
              if (expected instanceof RegExp) {
                expect(run).to.throw(Error, expected);
              } else if (expected === true) {
                expect(
                  run(),
                  `${description} is now supported and should be removed from unsupported.ts`
                ).to.equal(!valid);
              } else {
                expect(run()).to.equal(valid, description);
              }
            });
          }
        });
      }
    });
  }

  it('does not contain stale unsupported test entries', () => {
    expect([...stale]).to.deep.equal([]);
  });

  it('normalizes URI fragments in $ref values', () => {
    // https://github.com/cfworker/cfworker/issues/285

    const schema = {
      type: 'object',
      definitions: {
        'child[one]': { type: 'string' },
        'hash#field': { type: 'boolean' },
        'tilde~field': { type: 'integer' }
      },
      properties: {
        encoded: { $ref: '#/definitions/child%5bone%5d' },
        hash: { $ref: '#/definitions/hash%23field' },
        unreserved: { $ref: '#/definitions/tilde%7e0field' },
        unencoded: { $ref: '#/definitions/child[one]' }
      }
    } satisfies Schema;

    const input = {
      encoded: 'value',
      hash: true,
      unreserved: 1,
      unencoded: 'value'
    };

    const result = validate(input, schema);
    expect(result.valid).to.be.true;
    expect(validate({ ...input, encoded: 1 }, schema).valid).to.be.false;
  });
});
