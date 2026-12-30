import { Schema, SchemaDraft } from './types.js';

// Symbols keep lookup metadata separate from the string keys used for URIs.
export const hasDynamicRef: unique symbol = Symbol('hasDynamicRef');
export const dialects: unique symbol = Symbol('dialects');
export const retrievalAliases: unique symbol = Symbol('retrievalAliases');

export interface Dialect {
  draft?: SchemaDraft;
  vocabularies: number;
}

export interface SchemaLookup {
  [uri: string]: Schema | boolean;
  [hasDynamicRef]?: true;
  [dialects]?: WeakMap<Schema, Dialect | string>;
  [retrievalAliases]?: Map<string, Map<string, Schema | boolean>>;
}
