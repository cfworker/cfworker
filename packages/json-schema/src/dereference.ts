import { encodePointer } from './pointer.js';
import {
  absoluteBases,
  Dialect,
  metadata,
  customKeywords,
  SchemaInfo,
  hasDynamicRef,
  retrievalAliases,
  rootDialect,
  SchemaLookup
} from './schema-lookup.js';
import { Schema, SchemaDraft } from './types.js';
import { byDraft, standardDialects } from './vocabulary.js';

const uriFragmentCharacter = /^[A-Za-z0-9._~!$&'()*+,;=:@/?-]$/;
const uriPercentEncoding = /^%[0-9A-Fa-f]{2}$/;
const uriUnreservedCharacter = /^[A-Za-z0-9._~-]$/;
const absoluteURI = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Normalizes a URI fragment for comparison as described by RFC 3986.
 *
 * JSON Pointer fragments use percent-encoding for characters outside the URI
 * fragment grammar (RFC 6901 section 6). Preserve encoded reserved characters,
 * normalize hexadecimal digits to uppercase, and decode encoded unreserved
 * characters. Encoding non-URI characters also retains compatibility with
 * schema references produced without the required percent-encoding.
 */
function normalizeURIFragment(fragment: string): string {
  let normalized = '';

  for (let index = 0; index < fragment.length;) {
    const character = fragment[index];
    const encoded = fragment.slice(index, index + 3);

    if (character === '%' && uriPercentEncoding.test(encoded)) {
      const decoded = String.fromCharCode(parseInt(encoded.slice(1), 16));
      normalized += uriUnreservedCharacter.test(decoded)
        ? decoded
        : encoded.toUpperCase();
      index += 3;
      continue;
    }

    const codePoint = String.fromCodePoint(fragment.codePointAt(index)!);
    normalized += uriFragmentCharacter.test(codePoint)
      ? codePoint
      : encodeURIComponent(codePoint);
    index += codePoint.length;
  }

  return normalized;
}

// With the "u" flag a surrogate pair is one code point, so this matches a
// surrogate only when it is not part of a pair.
const loneSurrogate = /[\ud800-\udfff]/gu;

function resolveURI(reference: string, baseURI: URL): URL {
  // URL replaces a lone surrogate with U+FFFD. Encode it first as
  // encodePointer does, so a reference can name a property with such a name.
  const url = new URL(
    reference.replace(loneSurrogate, encodePointer),
    baseURI.href
  );
  url.hash = url.hash ? normalizeURIFragment(url.hash.slice(1)) : '';
  return url;
}

// Document bases are fragment-free. Common local pointers and anchors
// can be appended directly when they need no URI normalization.
const simpleFragment = /^#[\w.$~/-]+$/;

export function resolveReference(reference: string, baseURI: URL): string {
  return simpleFragment.test(reference)
    ? baseURI.href + reference
    : resolveURI(reference, baseURI).href;
}

function declaredDialect(uri: string, baseURI: URL): Dialect | string {
  // Recognize built-in dialects with or without the trailing
  // empty fragment on the draft 4 and 7 meta-schema URIs.
  const standard = standardDialects.get(
    uri.endsWith('#') ? uri.slice(0, -1) : uri
  );
  if (standard) return standard;
  const resolved = resolveURI(uri, baseURI).href.replace(/#$/, '');
  return standardDialects.get(resolved) ?? resolved;
}

const schemaKeyword: Record<string, boolean> = {
  additionalItems: true,
  unevaluatedItems: true,
  items: true,
  contains: true,
  contentSchema: true,
  additionalProperties: true,
  unevaluatedProperties: true,
  propertyNames: true,
  not: true,
  if: true,
  then: true,
  else: true
};

const schemaArrayKeyword: Record<string, boolean> = {
  prefixItems: true,
  items: true,
  allOf: true,
  anyOf: true,
  oneOf: true
};

const schemaMapKeyword: Record<string, boolean> = {
  $defs: true,
  definitions: true,
  properties: true,
  patternProperties: true,
  dependencies: true,
  dependentSchemas: true
};

const ignoredKeyword: Record<string, boolean> = {
  id: true,
  $id: true,
  $ref: true,
  $schema: true,
  $anchor: true,
  $dynamicRef: true,
  $dynamicAnchor: true,
  $vocabulary: true,
  $comment: true,
  default: true,
  enum: true,
  const: true,
  required: true,
  dependentRequired: true,
  type: true,
  maximum: true,
  minimum: true,
  exclusiveMaximum: true,
  exclusiveMinimum: true,
  multipleOf: true,
  maxLength: true,
  minLength: true,
  pattern: true,
  format: true,
  maxItems: true,
  minItems: true,
  uniqueItems: true,
  maxProperties: true,
  minProperties: true
};

/**
 * Default base URI for schemas without an $id.
 * https://json-schema.org/draft/2019-09/json-schema-core.html#initial-base
 * https://tools.ietf.org/html/rfc3986#section-5.1
 */
export const initialBaseURI: URL =
  // @ts-ignore
  typeof self !== 'undefined' &&
  self.location &&
  self.location.origin !== 'null'
    ? //@ts-ignore
      new URL(self.location.origin + self.location.pathname + location.search)
    : new URL('https://github.com/cfworker');

export function dereference(
  schema: Schema,
  lookup: SchemaLookup,
  baseURI: URL = initialBaseURI,
  defaultDraft: SchemaDraft = '2020-12'
): void {
  // The first document selects a single dialect for this registry.
  if (!lookup[rootDialect]) {
    if (typeof schema === 'object' && schema.$schema) {
      const base =
        !absoluteURI.test(schema.$schema) && schema.$id
          ? resolveURI(schema.$id, baseURI)
          : baseURI;
      lookup[rootDialect] = declaredDialect(schema.$schema, base);
    } else {
      lookup[rootDialect] = byDraft[defaultDraft];
    }
  }
  // Only a document with its own identifier can need retrieval aliases.
  const idKeyword = lookup[rootDialect] === byDraft['4'] ? 'id' : '$id';
  const retrievalURI = baseURI.href;
  const id =
    baseURI !== initialBaseURI && typeof schema === 'object'
      ? schema[idKeyword]
      : undefined;
  const keys: string[] | undefined =
    id && id !== retrievalURI && lookup[retrievalURI] === undefined
      ? []
      : undefined;
  const canonicalURI = indexSchema(
    schema,
    lookup,
    baseURI,
    baseURI !== initialBaseURI,
    '',
    'schema',
    idKeyword,
    keys
  );

  // A nested resource may have claimed the retrieval URI during the walk.
  if (
    keys &&
    canonicalURI !== undefined &&
    canonicalURI !== retrievalURI &&
    lookup[retrievalURI] === undefined
  ) {
    registerAliases(lookup, keys, canonicalURI, retrievalURI);
  }
}

function registerAliases(
  lookup: SchemaLookup,
  keys: string[],
  canonicalURI: string,
  retrievalURI: string
) {
  const added = new Map<string, Schema>();
  const prefix = canonicalURI + '#';
  for (const key of keys) {
    if (key !== canonicalURI && !key.startsWith(prefix)) continue;
    const alias = retrievalURI + key.slice(canonicalURI.length);
    const target = lookup[key];
    if (target !== undefined && lookup[alias] === undefined) {
      lookup[alias] = target;
      added.set(alias, target);
    }
  }
  (lookup[retrievalAliases] ??= new Map()).set(retrievalURI, added);
}

function indexSchema(
  schema: Schema,
  lookup: SchemaLookup,
  baseURI: URL,
  hasAbsoluteBase: boolean,
  basePointer: string,
  mode: 'schema' | 'pointer' | 'alias',
  idKeyword: 'id' | '$id',
  keys?: string[]
): string | undefined {
  const retrieval = baseURI;
  let canonicalURI: string | undefined;
  if (schema && typeof schema === 'object' && !Array.isArray(schema)) {
    const id = schema[idKeyword];
    if (typeof id === 'string' && id && mode === 'schema') {
      const url = resolveURI(id, baseURI);
      if (url.hash.length > 1) {
        lookup[url.href] = schema;
        keys?.push(url.href);
      } else {
        url.hash = ''; // normalize hash https://url.spec.whatwg.org/#dom-url-hash
        if (basePointer === '') {
          // A real ID can supersede an alias, but two aliases cannot share a URI.
          if (
            url.href !== baseURI.href &&
            lookup[retrievalAliases]?.has(baseURI.href) &&
            lookup[baseURI.href] !== schema
          ) {
            throw new Error(`Duplicate retrieval URI "${baseURI.href}".`);
          }
          hasAbsoluteBase ||= absoluteURI.test(id);
          baseURI = url;
          canonicalURI = url.href;
        } else {
          // An embedded schema resource: index it under its own base URI.
          indexSchema(
            schema,
            lookup,
            baseURI,
            hasAbsoluteBase,
            '',
            'schema',
            idKeyword
          );
          // Then only add its JSON pointer URIs below the enclosing resource.
          // Its anchors and ids were resolved against its own base above;
          // resolving them again against the enclosing base would point the
          // enclosing resource's anchors at this schema.
          mode = 'alias';
        }
      }
    }
  } else if (schema !== true && schema !== false) {
    return;
  }

  // The second walk of an embedded resource only registers pointer aliases.
  // Reusing an object elsewhere is safe if its references keep the same base.
  const previous = typeof schema === 'object' && lookup[metadata]?.get(schema);
  if (previous && mode !== 'alias' && previous.base.href !== baseURI.href) {
    const label = (uri: URL) =>
      uri === initialBaseURI ? 'the implicit base' : `"${uri.href}"`;
    throw new Error(
      `Cannot use the same schema object under both ${label(previous.base)} and ${label(baseURI)}. Use a separate copy for each base URI.`
    );
  }

  // compute the schema's URI and add it to the mapping.
  const schemaURI = baseURI.href + (basePointer ? '#' + basePointer : '');
  if (mode === 'schema' && typeof schema === 'object' && schema.$schema) {
    const expected = lookup[rootDialect]!;
    const declared = declaredDialect(schema.$schema, baseURI);
    // A custom dialect's own meta-schema can be written in a standard dialect.
    const definingMeta =
      typeof declared === 'object' &&
      schema.$vocabulary &&
      (schemaURI === expected ||
        (basePointer === '' && retrieval.href === expected));
    if (declared !== expected && !definingMeta) {
      const name = (d: Dialect | string) =>
        typeof d === 'string' ? `"${d}"` : `draft ${d.draft}`;
      throw new Error(
        `Mixed schema dialects. Expected ${name(expected)} but found ${name(declared)}.`
      );
    }
  }

  // A canonical ID replaces a retrieval alias, but never another canonical ID.
  const aliases = basePointer === '' && lookup[retrievalAliases];
  if (aliases) {
    const added = aliases.get(schemaURI);
    if (added) {
      for (const [key, target] of added) {
        if (lookup[key] === target) delete lookup[key];
      }
      aliases.delete(schemaURI);
    }
  }
  const existing = lookup[schemaURI];
  if (existing !== undefined && existing !== schema) {
    // The implicit document base is an implementation detail. Reporting it
    // as a duplicate user-supplied ID makes the collision hard to diagnose.
    if (
      schemaURI === initialBaseURI.href &&
      (!hasAbsoluteBase ||
        !lookup[absoluteBases]?.has(
          typeof existing === 'object' ? existing : schemaURI
        ))
    ) {
      throw new Error(
        'Duplicate schema URI at the implicit base. Supply a distinct retrievalURI for the anonymous schema.'
      );
    }
    throw new Error(`Duplicate schema URI "${schemaURI}".`);
  }
  lookup[schemaURI] = schema;
  keys?.push(schemaURI);

  // Only report locations rooted at a real ID or retrieval URI. Boolean
  // schemas have a location too, even though they have no object identity.
  if (basePointer === '' && hasAbsoluteBase) {
    (lookup[absoluteBases] ??= new Set()).add(
      typeof schema === 'object' ? schema : schemaURI
    );
  }
  if (typeof schema === 'boolean') return;

  // Embedded resources are indexed a second time under their enclosing
  // JSON Pointer. Keep the context established at the canonical URI.
  if (!previous) {
    const info: SchemaInfo = { uri: schemaURI, base: baseURI };
    if (typeof schema.$ref === 'string') {
      info.ref = resolveReference(schema.$ref, baseURI);
    }
    if (schema.$recursiveRef) {
      info.recursiveRef = resolveReference(schema.$recursiveRef, baseURI);
    }
    if (typeof schema.$dynamicRef === 'string') {
      lookup[hasDynamicRef] = true;
      info.dynamicRef = resolveReference(schema.$dynamicRef, baseURI);
    }
    (lookup[metadata] ??= new WeakMap()).set(schema, info);
  }

  // if an $anchor is found, compute it's URI and add it to the mapping.
  if (schema.$anchor && mode === 'schema') {
    const uri = resolveReference('#' + schema.$anchor, baseURI);
    lookup[uri] = schema;
    keys?.push(uri);
  }

  // a $dynamicAnchor is also a plain anchor: $ref and a $dynamicRef that
  // finds no dynamic match resolve it like an $anchor.
  if (typeof schema.$dynamicAnchor === 'string' && mode === 'schema') {
    const uri = resolveReference('#' + schema.$dynamicAnchor, baseURI);
    lookup[uri] = schema;
    keys?.push(uri);
  }

  // process subschemas.
  for (let key in schema) {
    if (ignoredKeyword[key] === true) {
      continue;
    }
    const keyBase = `${basePointer}/${encodePointer(key)}`;
    const subSchema = schema[key];
    const kind = lookup[customKeywords]?.[key];
    if (Array.isArray(subSchema)) {
      if (schemaArrayKeyword[key] === true || kind === 'array') {
        const length = subSchema.length;
        for (let i = 0; i < length; i++) {
          indexSchema(
            subSchema[i],
            lookup,
            baseURI,
            hasAbsoluteBase,
            `${keyBase}/${i}`,
            mode,
            idKeyword,
            keys
          );
        }
      }
    } else if (schemaMapKeyword[key] === true || kind === 'map') {
      if (!subSchema || typeof subSchema !== 'object') continue;
      const entries = subSchema as Record<string, Schema>;
      for (const subKey in entries) {
        indexSchema(
          entries[subKey]!,
          lookup,
          baseURI,
          hasAbsoluteBase,
          `${keyBase}/${encodePointer(subKey)}`,
          mode,
          idKeyword,
          keys
        );
      }
    } else {
      // Keep JSON Pointer targets under unknown keywords, but don't let
      // identifiers or anchors anywhere inside them enter the lookup.
      indexSchema(
        subSchema as Schema,
        lookup,
        baseURI,
        hasAbsoluteBase,
        keyBase,
        mode === 'schema' && schemaKeyword[key] !== true && kind !== 'schema'
          ? 'pointer'
          : mode,
        idKeyword,
        keys
      );
    }
  }

  return canonicalURI;
}

// schema identification examples
// https://json-schema.org/draft/2019-09/json-schema-core.html#rfc.appendix.A
// $ref delegation
// https://github.com/json-schema-org/json-schema-spec/issues/514
// output format
// https://json-schema.org/draft/2019-09/json-schema-core.html#output
// JSON pointer
// https://tools.ietf.org/html/rfc6901
// JSON relative pointer
// https://tools.ietf.org/html/draft-handrews-relative-json-pointer-01
