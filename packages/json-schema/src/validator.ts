import { dereference, initialBaseURI } from './dereference.js';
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
    let alias: URL | undefined;
    if (id) {
      schema = { ...schema };
      const uri = new URL(id, initialBaseURI);
      const ownId = schema.$id || schema['id'];
      if (ownId && URL.canParse(ownId, uri.href)) {
        const ownURI = new URL(ownId, uri);
        // An id with a fragment does not name the whole document.
        if (!uri.hash && !ownURI.hash) {
          alias = ownURI;
          id = uri.href;
        }
      }
      // The given id stays the base URI. The schema's own $id is only an alias.
      schema.$id = id;
    }
    dereference(schema, this.lookup, alias);
  }
}
