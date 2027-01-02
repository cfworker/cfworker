import { absoluteBases, metadata, SchemaLookup } from './schema-lookup.js';
import { OutputUnit, Schema } from './types.js';

function absoluteLocation(
  lookup: SchemaLookup,
  target: Schema,
  ref?: string
): string | undefined {
  const bases = lookup[absoluteBases];
  if (!bases) return;
  if (typeof target === 'object') {
    const info = lookup[metadata]?.get(target);
    const root = info && lookup[info.base.href];
    if (!info || typeof root !== 'object' || !bases.has(root)) return;
    // A shared object can have several pointers in the same document.
    // Keep the requested path while resolving retrieval aliases to the canonical ID.
    if (ref && ref !== info.uri) {
      const hash = ref.indexOf('#/');
      if (hash !== -1 && lookup[ref.slice(0, hash)] === root) {
        return info.base.href + ref.slice(hash);
      }
    }
    return info.uri;
  }
  const pointer = ref;
  if (!pointer) return;
  const hash = pointer.indexOf('#');
  if (hash === -1) return bases.has(pointer) ? pointer : undefined;
  // A boolean has no identity. Its nearest enclosing schema may have
  // its own $id even if the reference used the outer document's pointer.
  let end = pointer.lastIndexOf('/');
  while (end > hash + 1) {
    const parentPointer = pointer.slice(0, end);
    const parent = lookup[parentPointer];
    if (typeof parent === 'object') {
      const uri = absoluteLocation(lookup, parent, parentPointer);
      return uri && (uri.includes('#') ? uri : uri + '#') + pointer.slice(end);
    }
    end = pointer.lastIndexOf('/', end - 1);
  }
  const root = lookup[pointer.slice(0, hash)];
  const base = typeof root === 'object' && absoluteLocation(lookup, root);
  return base ? base + pointer.slice(hash) : undefined;
}

// Resolve paths when leaving a resource or reference. Inner resources have
// already filled in their own locations, including dynamically selected ones.
export function locateErrors(
  errors: OutputUnit[],
  schemaLocation: string,
  lookup: SchemaLookup,
  target: Schema,
  ref?: string
): string | undefined {
  const uri = absoluteLocation(lookup, target, ref);
  if (!uri) return;
  const prefix =
    typeof target === 'object' && !uri.includes('#') ? uri + '#' : uri;
  let anonymousRef: string | undefined;
  for (const error of errors) {
    if (error.absoluteKeywordLocation !== undefined) continue;
    // Skip the whole anonymous subtree, including nested references.
    if (anonymousRef && error.keywordLocation.startsWith(anonymousRef)) {
      continue;
    }
    // A reference without an absolute target must not inherit its caller's URI.
    if (
      error.keyword === '$ref' ||
      error.keyword === '$recursiveRef' ||
      error.keyword === '$dynamicRef'
    ) {
      anonymousRef = error.keywordLocation + '/';
      continue;
    }
    error.absoluteKeywordLocation =
      prefix + error.keywordLocation.slice(schemaLocation.length);
  }
  return uri;
}

export function referenceError(
  keyword: string,
  keywordLocation: string,
  instanceLocation: string,
  target: Schema,
  ref: string,
  lookup: SchemaLookup,
  errors: OutputUnit[]
): OutputUnit {
  const error: OutputUnit = {
    instanceLocation,
    keyword,
    keywordLocation,
    error: 'A subschema had errors.'
  };
  const uri = locateErrors(errors, keywordLocation, lookup, target, ref);
  if (uri) error.absoluteKeywordLocation = uri;
  return error;
}
