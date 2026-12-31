import { encodePointer } from './pointer.js';
import {
  Dialect,
  dialects,
  hasDynamicRef,
  retrievalAliases,
  SchemaLookup
} from './schema-lookup.js';
import { Schema } from './types.js';
import { standardDialects } from './vocabulary.js';

const uriFragmentCharacter = /^[A-Za-z0-9._~!$&'()*+,;=:@/?-]$/;
const uriPercentEncoding = /^%[0-9A-Fa-f]{2}$/;
const uriUnreservedCharacter = /^[A-Za-z0-9._~-]$/;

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

function indexDialect(uri: string, baseURI: URL): Dialect | string {
  // Resolve built-in dialects once per resource, including the trailing
  // empty fragment on the draft 4 and 7 meta-schema URIs.
  const standard = standardDialects.get(
    uri.endsWith('#') ? uri.slice(0, -1) : uri
  );
  if (standard) return standard;
  const resolved = resolveURI(uri, baseURI).href.replace(/#$/, '');
  return standardDialects.get(resolved) ?? resolved;
}

export const schemaKeyword: Record<string, boolean> = {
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

export const schemaArrayKeyword: Record<string, boolean> = {
  prefixItems: true,
  items: true,
  allOf: true,
  anyOf: true,
  oneOf: true
};

export const schemaMapKeyword: Record<string, boolean> = {
  $defs: true,
  definitions: true,
  properties: true,
  patternProperties: true,
  dependencies: true,
  dependentSchemas: true
};

export const ignoredKeyword: Record<string, boolean> = {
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
export let initialBaseURI: URL =
  // @ts-ignore
  typeof self !== 'undefined' &&
  self.location &&
  self.location.origin !== 'null'
    ? //@ts-ignore
      new URL(self.location.origin + self.location.pathname + location.search)
    : new URL('https://github.com/cfworker');

export function dereference(
  schema: Schema | boolean,
  lookup: Record<string, Schema | boolean> = Object.create(null),
  baseURI: URL = initialBaseURI,
  basePointer = '',
  registerIdentifiers = true
): Record<string, Schema | boolean> {
  // Only collect the keys of the document being retrieved. Embedded
  // resources contribute pointers here but have their own identifiers.
  const retrievalURI =
    basePointer === '' && baseURI !== initialBaseURI
      ? baseURI.href.split('#')[0]
      : undefined;
  const keys: string[] | undefined =
    retrievalURI !== undefined && lookup[retrievalURI] === undefined
      ? []
      : undefined;
  const canonicalURI = indexSchema(
    schema,
    lookup,
    baseURI,
    basePointer,
    registerIdentifiers,
    keys
  );

  // A nested resource may have claimed the retrieval URI during the walk.
  if (
    keys &&
    retrievalURI !== undefined &&
    canonicalURI !== undefined &&
    canonicalURI !== retrievalURI &&
    lookup[retrievalURI] === undefined
  ) {
    registerAliases(lookup, keys, canonicalURI, retrievalURI);
  }
  return lookup;
}

function registerAliases(
  lookup: SchemaLookup,
  keys: string[],
  canonicalURI: string,
  retrievalURI: string
) {
  let aliases = lookup[retrievalAliases];
  if (!aliases) {
    aliases = new Map();
    // Alias ownership is local to this lookup, even when lookups are spread.
    Object.defineProperty(lookup, retrievalAliases, { value: aliases });
  }
  const added = new Map<string, Schema | boolean>();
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
  aliases.set(retrievalURI, added);
}

function indexSchema(
  schema: Schema | boolean,
  lookup: SchemaLookup,
  baseURI: URL,
  basePointer: string,
  registerIdentifiers: boolean,
  keys?: string[],
  dialect?: Dialect | string
): string | undefined {
  let canonicalURI: string | undefined;
  if (schema && typeof schema === 'object' && !Array.isArray(schema)) {
    const id: string = schema.$id || schema['id'];
    if (id && registerIdentifiers) {
      const url = resolveURI(id, baseURI);
      if (url.hash.length > 1) {
        lookup[url.href] = schema;
        keys?.push(url.href);
      } else {
        url.hash = ''; // normalize hash https://url.spec.whatwg.org/#dom-url-hash
        if (basePointer === '') {
          baseURI = url;
          canonicalURI = url.href;
        } else {
          // An embedded schema resource: index it under its own base URI.
          indexSchema(schema, lookup, baseURI, '', true, undefined, dialect);
          // Then only add its JSON pointer URIs below the enclosing resource.
          // Its anchors and ids were resolved against its own base above;
          // resolving them again against the enclosing base would point the
          // enclosing resource's anchors at this schema.
          registerIdentifiers = false;
          dialect = undefined;
        }
      }
    }
  } else if (schema !== true && schema !== false) {
    return;
  }

  // compute the schema's URI and add it to the mapping.
  const schemaURI = baseURI.href + (basePointer ? '#' + basePointer : '');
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
  if (lookup[schemaURI] !== undefined && lookup[schemaURI] !== schema) {
    throw new Error(`Duplicate schema URI "${schemaURI}".`);
  }
  lookup[schemaURI] = schema;
  keys?.push(schemaURI);

  if (schema === true || schema === false) {
    return;
  }

  // Each resource inherits its enclosing dialect unless it declares its
  // own. Keep custom URIs since the meta-schema may be added later.
  if (basePointer === '' && schema.$schema) {
    // Subschemas share a declaration. A separate resource declaring the same
    // draft needs its own identity so a root override stops at its boundary.
    const declared = indexDialect(schema.$schema, baseURI);
    dialect = typeof declared === 'string' ? declared : { ...declared };
  }
  if (dialect) {
    (lookup[dialects] ??= new WeakMap()).set(schema, dialect);
  }

  // set the schema's absolute URI.
  if (schema.__absolute_uri__ === undefined) {
    Object.defineProperty(schema, '__absolute_uri__', {
      enumerable: false,
      value: schemaURI
    });
  }

  // if a $ref is found, resolve it's absolute URI.
  if (schema.$ref && schema.__absolute_ref__ === undefined) {
    const url = resolveURI(schema.$ref, baseURI);
    Object.defineProperty(schema, '__absolute_ref__', {
      enumerable: false,
      value: url.href
    });
  }

  // if a $recursiveRef is found, resolve it's absolute URI.
  if (schema.$recursiveRef && schema.__absolute_recursive_ref__ === undefined) {
    const url = resolveURI(schema.$recursiveRef, baseURI);
    Object.defineProperty(schema, '__absolute_recursive_ref__', {
      enumerable: false,
      value: url.href
    });
  }

  if (typeof schema.$dynamicRef === 'string') {
    // A previously indexed schema can be registered in a fresh lookup.
    lookup[hasDynamicRef] = true;
    if (schema.__absolute_dynamic_ref__ === undefined) {
      const url = resolveURI(schema.$dynamicRef, baseURI);
      Object.defineProperty(schema, '__absolute_dynamic_ref__', {
        enumerable: false,
        value: url.href
      });
    }
  }

  // if an $anchor is found, compute it's URI and add it to the mapping.
  if (schema.$anchor && registerIdentifiers) {
    const url = resolveURI('#' + schema.$anchor, baseURI);
    lookup[url.href] = schema;
    keys?.push(url.href);
  }

  // a $dynamicAnchor is also a plain anchor: $ref and a $dynamicRef that
  // finds no dynamic match resolve it like an $anchor.
  if (typeof schema.$dynamicAnchor === 'string' && registerIdentifiers) {
    const url = resolveURI('#' + schema.$dynamicAnchor, baseURI);
    lookup[url.href] = schema;
    keys?.push(url.href);
  }

  // process subschemas.
  for (let key in schema) {
    if (ignoredKeyword[key]) {
      continue;
    }
    const keyBase = `${basePointer}/${encodePointer(key)}`;
    const subSchema = schema[key];
    if (Array.isArray(subSchema)) {
      if (schemaArrayKeyword[key]) {
        const length = subSchema.length;
        for (let i = 0; i < length; i++) {
          indexSchema(
            subSchema[i],
            lookup,
            baseURI,
            `${keyBase}/${i}`,
            registerIdentifiers,
            keys,
            dialect
          );
        }
      }
    } else if (schemaMapKeyword[key]) {
      for (let subKey in subSchema) {
        indexSchema(
          subSchema[subKey],
          lookup,
          baseURI,
          `${keyBase}/${encodePointer(subKey)}`,
          registerIdentifiers,
          keys,
          dialect
        );
      }
    } else {
      // Keep JSON Pointer targets under unknown keywords, but don't let
      // identifiers or anchors anywhere inside them enter the lookup.
      indexSchema(
        subSchema,
        lookup,
        baseURI,
        keyBase,
        registerIdentifiers && schemaKeyword[key] === true,
        keys,
        dialect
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
