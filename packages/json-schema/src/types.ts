export type SchemaDraft = '4' | '7' | '2019-09' | '2020-12';

export interface AddSchemaOptions {
  /** Location of the document, before resolving its own identifier. */
  retrievalURI?: string;
}

export interface ValidationOptions extends AddSchemaOptions {
  /** Draft for the whole validator when the root omits $schema. Defaults to 2020-12. */
  defaultDraft?: SchemaDraft;
  /** Stop at the first error where possible. Defaults to true. */
  shortCircuit?: boolean;
  /** Check known formats by default. Required format assertions always apply. */
  formatAssertions?: boolean;
  /** Custom string formats local to this validator. */
  formats?: Readonly<Record<string, (value: string) => boolean>>;
  /** Compile `pattern` and `patternProperties`. Defaults to `new RegExp(pattern, 'u')`. */
  regExp?: (pattern: string) => { test(input: string): boolean };
  /** Tell the reference resolver where custom keywords contain subschemas. */
  schemaKeywords?: Readonly<Record<string, 'schema' | 'array' | 'map'>>;
}

export type InstanceType =
  'array' | 'boolean' | 'integer' | 'null' | 'number' | 'object' | 'string';

export type Schema = boolean | SchemaObject;

export interface SchemaObject {
  id?: string;
  $id?: string;
  $anchor?: string;
  $recursiveAnchor?: boolean;
  $ref?: string;
  $recursiveRef?: '#';
  $dynamicRef?: string;
  $dynamicAnchor?: string;
  $schema?: string;
  $comment?: string;
  $defs?: Record<string, Schema>;
  definitions?: Record<string, Schema>;
  $vocabulary?: Record<string, boolean>;

  type?: InstanceType | readonly InstanceType[];
  const?: unknown;
  enum?: readonly unknown[];
  required?: readonly string[];
  not?: Schema;
  anyOf?: readonly Schema[];
  allOf?: readonly Schema[];
  oneOf?: readonly Schema[];
  if?: Schema;
  then?: Schema;
  else?: Schema;

  format?: string;

  properties?: Record<string | number, Schema>;
  patternProperties?: Record<string, Schema>;
  additionalProperties?: Schema;
  unevaluatedProperties?: Schema;
  minProperties?: number;
  maxProperties?: number;
  propertyNames?: Schema;
  dependentRequired?: Record<string, readonly string[]>;
  dependentSchemas?: Record<string, Schema>;
  dependencies?: Record<string, Schema | readonly string[]>;

  prefixItems?: readonly Schema[];
  items?: Schema | readonly Schema[];
  additionalItems?: Schema;
  unevaluatedItems?: Schema;
  contains?: Schema;
  minContains?: number;
  maxContains?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;

  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;
  multipleOf?: number;

  minLength?: number;
  maxLength?: number;
  pattern?: string;

  // `unknown` here would require named schema interfaces to declare an index signature.
  [key: string]: any;
}

export interface OutputUnit {
  keyword: string;
  keywordLocation: string;
  /** Canonical location of the keyword after resolving references, when known. */
  absoluteKeywordLocation?: string;
  instanceLocation: string;
  error: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: OutputUnit[];
}
