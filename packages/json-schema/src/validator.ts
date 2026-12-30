import { dereference } from './dereference.js';
import { dialects, hasDynamicRef, SchemaLookup } from './schema-lookup.js';
import {
  Schema,
  SchemaDraft,
  ValidationOptions,
  ValidationResult
} from './types.js';
import { validate } from './validate.js';

export class Validator {
  private readonly lookup: SchemaLookup;

  constructor(
    private readonly schema: Schema | boolean,
    private readonly draft?: SchemaDraft,
    private readonly options: boolean | ValidationOptions = true
  ) {
    this.lookup = dereference(schema);
    if (typeof schema === 'object' && schema.$schema) {
      const dialect = this.lookup[dialects]?.get(schema);
      if (typeof dialect === 'object') this.draft = dialect.draft;
    }
  }

  public validate(instance: any): ValidationResult {
    return validate(
      instance,
      this.schema,
      this.draft,
      this.lookup,
      this.options,
      null,
      '#',
      '#',
      undefined,
      this.lookup[hasDynamicRef] ? [] : null
    );
  }

  public addSchema(schema: Schema, id?: string): void {
    if (id) {
      schema = { ...schema, $id: id };
    }
    dereference(schema, this.lookup);
  }
}
