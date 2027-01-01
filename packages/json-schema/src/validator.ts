import { dereference, initialBaseURI, resolveURI } from './dereference.js';
import {
  customKeywords,
  hasDynamicRef,
  metadata,
  SchemaLookup
} from './schema-lookup.js';
import {
  AddSchemaOptions,
  Schema,
  SchemaDraft,
  ValidationOptions,
  ValidationResult
} from './types.js';
import { locateErrors } from './output.js';
import { evaluate, ResolvedOptions, resolveOptions } from './validate.js';
import { resolveDialect } from './vocabulary.js';

export class Validator {
  private readonly lookup: SchemaLookup = Object.create(null);
  private readonly options: ResolvedOptions;
  private readonly base: URL;

  constructor(
    private readonly schema: Schema,
    options?: ValidationOptions
  ) {
    if (arguments.length > 2) {
      throw new TypeError(
        'Use new Validator(schema, { defaultDraft, shortCircuit }).'
      );
    }
    this.options = resolveOptions(options);
    if (options?.schemaKeywords) {
      this.lookup[customKeywords] = { ...options.schemaKeywords };
    }
    const retrieval = this.register(schema, options?.retrievalURI);
    this.base =
      typeof schema === 'object'
        ? this.lookup[metadata]!.get(schema)!.base
        : retrieval;
  }

  private register(schema: Schema, retrievalURI?: string): URL {
    const uri =
      retrievalURI === undefined ? initialBaseURI : new URL(retrievalURI);
    if (uri.hash) {
      throw new TypeError(
        'A retrievalURI must identify a document without a fragment.'
      );
    }
    dereference(schema, this.lookup, uri);
    return uri;
  }

  public addSchema(schema: Schema, options: AddSchemaOptions = {}): void {
    if (
      !options ||
      typeof options !== 'object' ||
      Array.isArray(options) ||
      arguments.length > 2
    ) {
      throw new TypeError(
        'Use addSchema(schema, { retrievalURI }) instead of a positional id.'
      );
    }
    this.register(schema, options.retrievalURI);
  }

  /** Resolve a URI reference from the root or another indexed schema. */
  public resolve(
    reference: string,
    from: Schema = this.schema
  ): Schema | undefined {
    let base = this.base;
    if (from !== this.schema) {
      const context =
        typeof from === 'object' && this.lookup[metadata]?.get(from);
      if (!context) {
        throw new Error('Reference source is not an indexed schema object.');
      }
      base = context.base;
    }
    return this.lookup[resolveURI(reference, base).href];
  }

  /** Check an indexed subschema without losing its document or dialect. */
  public validateAt(
    instance: unknown,
    target: string | Schema
  ): ValidationResult {
    let uri: string | undefined;
    let schema: Schema | undefined;
    if (typeof target === 'string') {
      uri = resolveURI(target, this.base).href;
      schema = this.lookup[uri];
    } else {
      schema = target;
    }
    if (
      schema === undefined ||
      (typeof schema === 'object' && !this.lookup[metadata]?.has(schema))
    ) {
      throw new Error(
        'Cannot validate an unresolved or unregistered subschema.'
      );
    }
    const root =
      typeof this.schema === 'object'
        ? this.lookup[metadata]?.get(this.schema)
        : undefined;
    const draft = resolveDialect(
      root?.dialect,
      this.options.defaultDraft,
      this.lookup
    ).draft;
    return this.run(instance, schema, draft, uri);
  }

  public validate(instance: unknown): ValidationResult {
    return this.run(
      instance,
      this.schema,
      this.options.defaultDraft,
      this.base.href
    );
  }

  private run(
    instance: unknown,
    schema: Schema,
    draft: SchemaDraft,
    uri?: string
  ) {
    const result = evaluate(
      instance,
      schema,
      draft,
      this.lookup,
      this.options,
      null,
      '#',
      '#',
      undefined,
      this.lookup[hasDynamicRef] ? [] : null
    );
    if (schema === false && uri) {
      locateErrors(result.errors, '#', this.lookup, false, uri);
    }
    return result;
  }
}

export function validate(
  instance: unknown,
  schema: Schema,
  options?: ValidationOptions
): ValidationResult {
  if (arguments.length > 3) {
    throw new TypeError(
      'Use validate(instance, schema, { defaultDraft, shortCircuit }). For external schemas, use Validator.addSchema().'
    );
  }
  return new Validator(schema, options).validate(instance);
}
