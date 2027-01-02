import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Validator } from '@cfworker/json-schema';

function readJSON(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

// Load separate objects for each build. Validator indexes references on the schema.
function suite(Validator) {
  const cases = new Map();
  const { signup, nested, uniqueItems, patternProperties } =
    readJSON('fixtures.json');
  const openapi = readJSON('openapi.json');
  const draft = '../test/meta-schemas/draft/2020-12/';
  const schema = readJSON(draft + 'schema.json');

  function validation(name, validator, input, invalidFields = []) {
    const result = validator.validate(input);
    assert.equal(result.valid, invalidFields.length === 0, name);
    if (!result.valid) {
      const fields = result.errors
        .map(e => e.instanceLocation)
        .filter(path => path !== '#');
      assert.deepEqual(fields, invalidFields, name);
    }
    cases.set(name, { run: () => validator.validate(input) });
  }

  const source = JSON.stringify(openapi.schema);
  cases.set('Construct OpenAPI validator', {
    prepare: () => JSON.parse(source),
    run: freshSchema => new Validator(freshSchema)
  });

  const form = new Validator(signup.schema);
  validation('Valid signup', form, signup.valid);
  validation('Invalid signup, stop early', form, signup.invalid, ['#/name']);
  validation(
    'Invalid signup, all errors',
    new Validator(signup.schema, { shortCircuit: false }),
    signup.invalid,
    ['#/name', '#/email']
  );

  const meta = new Validator(schema);
  const strict = new Validator(nested.schema);
  strict.addSchema(schema);
  for (const { $ref } of schema.allOf) {
    const vocabulary = readJSON(draft + $ref + '.json');
    meta.addSchema(vocabulary);
    strict.addSchema(vocabulary);
  }
  validation('2020-12 meta-schema', meta, readJSON(draft + 'schema.json'));

  const api = new Validator(openapi.schema);
  for (const { description, instance } of openapi.tests) {
    validation('OpenAPI: ' + description, api, instance);
  }
  for (const { description, instance } of nested.tests) {
    validation(description, strict, instance);
  }
  validation(
    'uniqueItems',
    new Validator(uniqueItems.schema),
    uniqueItems.instance
  );
  validation(
    'patternProperties',
    new Validator(patternProperties.schema),
    patternProperties.instance
  );
  return cases;
}

// Batch fast validations to amortize the clock reads. Construction gets a
// fresh schema for every call, with parsing outside the timed interval.
function sample({ prepare, run }) {
  const batch = prepare ? 1 : 64;
  let elapsed = 0;
  let count = 0;
  while (elapsed < 50) {
    const input = prepare?.();
    const start = performance.now();
    for (let i = 0; i < batch; i++) run(input);
    elapsed += performance.now() - start;
    count += batch;
  }
  return (elapsed * 1000) / count;
}

function measure(benchmarks) {
  const rounds = 9;
  const times = benchmarks.map(() => []);
  // Warm up each build twice, then alternate which runs first.
  for (let round = -2; round < rounds; round++) {
    for (let i = 0; i < benchmarks.length; i++) {
      const index = round % 2 ? benchmarks.length - 1 - i : i;
      const time = sample(benchmarks[index]);
      if (round >= 0) times[index].push(time);
    }
  }
  return times.map(
    values => values.sort((a, b) => a - b)[Math.floor(rounds / 2)]
  );
}

const current = suite(Validator);
let base;
if (process.argv[2]) {
  const entry = resolve(process.argv[2], 'dist/esm/index.js');
  const baseline = await import(pathToFileURL(entry));
  base = suite(baseline.Validator);
}

console.log(
  base
    ? '| Benchmark | main (µs/op) | PR (µs/op) | Time change |'
    : '| Benchmark | µs/op |'
);
console.log(base ? '| --- | ---: | ---: | ---: |' : '| --- | ---: |');
for (const [name, benchmark] of current) {
  const [time, before] = measure(
    base ? [benchmark, base.get(name)] : [benchmark]
  );
  if (base) {
    const change = Math.round((time / before - 1) * 1000) / 10;
    console.log(
      `| ${name} | ${before.toFixed(3)} | ${time.toFixed(3)} | ${change > 0 ? '+' : ''}${change.toFixed(1)}% |`
    );
  } else {
    console.log(`| ${name} | ${time.toFixed(3)} |`);
  }
}
