import { dereference } from './dereference.js';
import { dialects, hasDynamicRef, SchemaLookup } from './schema-lookup.js';
import {
  Schema,
  SchemaDraft,
  ValidationOptions,
  ValidationResult
} from './types.js';
import { evaluate, ResolvedOptions, resolveOptions } from './validate.js';

export class Validator {
  private readonly lookup: SchemaLookup;
  private readonly draft: SchemaDraft | undefined;
  private readonly options: ResolvedOptions;

  constructor(schema: Schema | boolean, options?: ValidationOptions);
  constructor(
    schema: Schema | boolean,
    draft?: SchemaDraft,
    shortCircuit?: boolean
  );
  constructor(
    private readonly schema: Schema | boolean,
    draftOrOptions?: SchemaDraft | ValidationOptions,
    shortCircuit = true
  ) {
    this.options = resolveOptions(draftOrOptions, shortCircuit);
    this.draft = this.options.draft;
    this.lookup = dereference(schema);
    if (typeof schema === 'object' && schema.$schema) {
      const dialect = this.lookup[dialects]?.get(schema);
      if (typeof dialect === 'object') this.draft = dialect.draft;
    }
  }

  public validate(instance: any): ValidationResult {
    return evaluate(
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
