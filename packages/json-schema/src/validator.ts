import { dereference, initialBaseURI, resolveURI } from './dereference.js';
import { customKeywords, metadata, SchemaLookup } from './schema-lookup.js';
import {
  AddSchemaOptions,
  Schema,
  ValidationOptions,
  ValidationResult
} from './types.js';
import { evaluate, ResolvedOptions, resolveOptions } from './validate.js';

function retrievalBase(uri?: string): URL {
  if (uri === undefined) return initialBaseURI;
  const base = new URL(uri);
  if (base.hash) {
    throw new TypeError(
      'A retrievalURI must identify a document without a fragment.'
    );
  }
  // URL.hash is empty for a trailing '#', but URL.href retains it.
  base.hash = '';
  return base;
}

export class Validator {
  private lookup: SchemaLookup = Object.create(null);
  private readonly retrieval: URL;
  private added?: [Schema, URL][];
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
    this.retrieval = retrievalBase(options?.retrievalURI);
    dereference(schema, this.lookup, this.retrieval, this.options.defaultDraft);
    this.base =
      typeof schema === 'object'
        ? this.lookup[metadata]!.get(schema)!.base
        : this.retrieval;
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
    const uri = retrievalBase(options.retrievalURI);
    try {
      dereference(schema, this.lookup, uri);
    } catch (error) {
      // A nested conflict can occur after other IDs or aliases have changed.
      // Rebuild only on failure, avoiding a registry copy on every addition.
      const restored: SchemaLookup = Object.create(null);
      restored[customKeywords] = this.lookup[customKeywords];
      dereference(
        this.schema,
        restored,
        this.retrieval,
        this.options.defaultDraft
      );
      for (const [document, base] of this.added ?? []) {
        dereference(document, restored, base);
      }
      this.lookup = restored;
      throw error;
    }
    (this.added ??= []).push([schema, uri]);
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

  /** Start a new evaluation at a subschema using this validator's dialect. */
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
    return evaluate(instance, schema, this.lookup, this.options, uri);
  }

  public validate(instance: unknown): ValidationResult {
    return evaluate(
      instance,
      this.schema,
      this.lookup,
      this.options,
      this.base.href
    );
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
