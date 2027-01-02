import { dereference, initialBaseURI } from './dereference.js';
import { hasDynamicRef, SchemaLookup } from './schema-lookup.js';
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
    this.lookup = dereference(schema);
    this.options = resolveOptions(
      schema,
      this.lookup,
      draftOrOptions,
      shortCircuit
    );
    this.draft = this.options.draft;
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
    const baseURI = id ? new URL(id, initialBaseURI) : initialBaseURI;
    if (id) {
      baseURI.hash = '';
    }
    dereference(schema, this.lookup, baseURI);
  }
}
