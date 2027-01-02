import {
  Schema,
  SchemaDraft,
  SchemaObject,
  ValidationOptions
} from './types.js';

// Symbols keep lookup metadata separate from the string keys used for URIs.
export const hasDynamicRef: unique symbol = Symbol('hasDynamicRef');
export const rootDialect: unique symbol = Symbol('rootDialect');
export const metadata: unique symbol = Symbol('metadata');
export const retrievalAliases: unique symbol = Symbol('retrievalAliases');
export const customKeywords: unique symbol = Symbol('customKeywords');
export const absoluteBases: unique symbol = Symbol('absoluteBases');

export interface Dialect {
  draft: SchemaDraft;
  vocabularies: number;
}

export interface SchemaInfo {
  uri: string;
  base: URL;
  ref?: string;
  recursiveRef?: string;
  dynamicRef?: string;
}

export interface SchemaLookup {
  [uri: string]: Schema;
  [hasDynamicRef]?: true;
  [rootDialect]?: Dialect | string;
  [metadata]?: WeakMap<SchemaObject, SchemaInfo>;
  [retrievalAliases]?: Map<string, Map<string, Schema>>;
  [customKeywords]?: ValidationOptions['schemaKeywords'];
  [absoluteBases]?: Set<SchemaObject | string>;
}
