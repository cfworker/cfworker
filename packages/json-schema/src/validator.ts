import { dereference } from './dereference.js';
import { hasDynamicRef, SchemaLookup } from './schema-lookup.js';
import { Schema, SchemaDraft, ValidationResult } from './types.js';
import { validate } from './validate.js';

export class Validator {
  private readonly lookup: SchemaLookup;

  constructor(
    private readonly schema: Schema | boolean,
    private readonly draft: SchemaDraft = '2019-09',
    private readonly shortCircuit = true
  ) {
    this.lookup = dereference(schema);
  }

  public validate(instance: any): ValidationResult {
    const tracksDynamicScope = this.lookup[hasDynamicRef] === true;
    const result = this.run(instance);
    // A $ref that validate resolves on demand can index the first $dynamicRef
    // of the lookup. That run did not track the dynamic scope, so run again.
    return this.draft === '2020-12' &&
      !tracksDynamicScope &&
      this.lookup[hasDynamicRef]
      ? this.run(instance)
      : result;
  }

  private run(instance: any): ValidationResult {
    return validate(
      instance,
      this.schema,
      this.draft,
      this.lookup,
      this.shortCircuit,
      null,
      '#',
      '#',
      undefined,
      this.draft === '2020-12' && this.lookup[hasDynamicRef] ? [] : null
    );
  }

  public addSchema(schema: Schema, id?: string): void {
    if (id) {
      schema = { ...schema, $id: id };
    }
    dereference(schema, this.lookup);
  }
}
