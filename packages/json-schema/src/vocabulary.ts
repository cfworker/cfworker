import { dialects, SchemaLookup } from './schema-lookup.js';
import { Schema, SchemaDraft } from './types.js';

const draft2019 = 'https://json-schema.org/draft/2019-09/vocab/';
const draft2020 = 'https://json-schema.org/draft/2020-12/vocab/';

export const enum Vocabulary {
  Applicator2019 = 1,
  Applicator2020 = 2,
  Applicator = Applicator2019 | Applicator2020,
  Validation = 4,
  Unevaluated = 8,
  Format = 16,
  FormatAssertion = 32,
  Legacy = 64
}

// Core is always active. In 2019-09 the unevaluated
// keywords were part of the applicator vocabulary.
const supported: Record<string, number> = {
  [draft2019 + 'core']: 0,
  [draft2019 + 'applicator']:
    Vocabulary.Applicator2019 | Vocabulary.Unevaluated,
  [draft2019 + 'validation']: Vocabulary.Validation,
  [draft2019 + 'format']: Vocabulary.Format,
  [draft2019 + 'meta-data']: 0,
  [draft2019 + 'content']: 0,
  [draft2020 + 'core']: 0,
  [draft2020 + 'applicator']: Vocabulary.Applicator2020,
  [draft2020 + 'validation']: Vocabulary.Validation,
  [draft2020 + 'unevaluated']: Vocabulary.Unevaluated,
  [draft2020 + 'format-annotation']: 0,
  [draft2020 + 'format-assertion']:
    Vocabulary.Format | Vocabulary.FormatAssertion,
  [draft2020 + 'meta-data']: 0,
  [draft2020 + 'content']: 0
};

const defaults =
  Vocabulary.Legacy |
  Vocabulary.Applicator |
  Vocabulary.Validation |
  Vocabulary.Unevaluated |
  Vocabulary.Format;
const cache = new WeakMap<Record<string, boolean>, number>();

export function activeVocabularies(
  schema: Schema,
  draft: SchemaDraft,
  lookup: SchemaLookup
): number {
  const dialect = lookup[dialects]?.get(schema);
  if (!dialect || draft === '4' || draft === '7') return defaults;
  const meta = lookup[dialect];
  if (typeof meta !== 'object' || !meta.$vocabulary) return defaults;

  const declaration = meta.$vocabulary;
  const cached = cache.get(declaration);
  if (cached !== undefined) return cached;

  // JSON Schema Core §8.1.2. A false value makes support optional for
  // implementations that do not recognize the vocabulary.
  let active = 0;
  for (const [id, required] of Object.entries(declaration)) {
    if (Object.hasOwn(supported, id)) {
      active |= supported[id]!;
    } else if (required) {
      throw new Error(
        `Unsupported required vocabulary "${id}" in "${dialect}".`
      );
    }
  }
  if (
    declaration[draft2019 + 'core'] !== true &&
    declaration[draft2020 + 'core'] !== true
  ) {
    throw new Error(`The core vocabulary must be required in "${dialect}".`);
  }
  cache.set(declaration, active);
  return active;
}
