# @cfworker/json-schema

## 5.1.0

### Minor Changes

- b6f3fb5: Add a `regExp` option that supplies the regular expression engine for `pattern` and `patternProperties`, such as a linear-time matcher for untrusted schemas. The default is still `new RegExp(pattern, 'u')`.

## 5.0.0

### Major Changes

- 54d9dda: Use named validation options. Replace positional drafts and `draft` with `defaultDraft`, a fallback when the root omits `$schema`. The default is 2020-12. Known formats are still checked by default.

  Each validator uses one dialect. Construction and `addSchema` reject conflicting `$schema` declarations. Convert linked schemas to one dialect before registration. Draft 4 uses `id` for schema identifiers. All other supported drafts use `$id`.

  Use `addSchema(schema, { retrievalURI })` to register a document without overriding its identifier. References can use either URI and resolve relative to the schema's own identifier. If `addSchema()` throws, discard the validator and start with a new instance.

  Validators keep metadata, custom formats and keyword registration local. Replace writes to the global `format` table with a shared `formats` option passed to each validator or `validate` call. Use `resolve` and `validateAt` in place of raw lookup arguments. See the JSON Schema README for the 4.x migration guide.

  For errors from a `false` schema, `keywordLocation` now reports the schema path. Use `instanceLocation` for the path to the invalid value.

## 4.6.2

### Patch Changes

- e489ac6: Accept index manipulation in the `relative-json-pointer` format, such as `0-1` or `0+1/name`.
- 88f300b: Accept a `uri` with an empty path after the scheme, such as `mailto:?to=a@example.com`.
- 71d9d84: Eliminate exponential and quadratic backtracking in the `url` format regular expression while keeping the matched language unchanged.

## 4.6.1

### Patch Changes

- ba7ee8c: Accept `?` in the `json-pointer-uri-fragment` format. RFC 3986 section 3.5 allows it in a fragment.

## 4.6.0

### Minor Changes

- 4b4af3e: An explicit draft once again overrides the root schema’s `$schema` in `Validator` and `validate`. This applies to both positional arguments and the `draft` option. Referenced resources can still declare their own draft.

  If you relied on `$schema` taking precedence in 4.4 or 4.5, omit the draft argument or option to keep that behavior.

## 4.5.0

### Minor Changes

- 97b0981: The new `ValidationOptions` interface lets you set `draft`, `shortCircuit`, and `formatAssertions` by name in `new Validator(schema, options)` and `validate(instance, schema, options)`. All fields are optional. Existing positional calls, defaults, and `$schema` precedence are unchanged.

  Set `formatAssertions` to `false` to treat `format` as an annotation. Custom dialects that declare the 2020-12 Format-Assertion vocabulary still enforce formats.

## 4.4.0

### Minor Changes

- 5d5211f: Honor `$vocabulary` in registered custom meta-schemas for drafts 2019-09 and 2020-12. Validation throws when a meta-schema requires an unsupported vocabulary.

### Patch Changes

- fa6e625: Use the draft declared in `$schema` or supplied to `Validator` or `validate` to select the applicable keywords. For example, drafts 4 and 7 now ignore `unevaluatedProperties`. References honor the target resource's draft, including references to subschemas by JSON Pointer.

## 4.3.0

### Minor Changes

- 824274b: Validate the `idn-email` format for email addresses with a Unicode local part, an internationalized domain, or both. The `email` format remains ASCII-only.
- 8124db9: Validate `idn-hostname` for Unicode and Punycode hostnames. Internationalized domains in `idn-email` now use the same checks for joiners and bidirectional text.
- 1f395b2: Validate the `iri` and `iri-reference` formats according to RFC 3987. Both accept internationalized identifiers, and `iri-reference` also accepts relative references.

### Patch Changes

- 6584bc2: Validate Punycode in the `hostname` format. Across all drafts, labels with hyphens in the third and fourth positions must be valid `xn--` labels.
- 75e7698: Ignore schema identifiers and anchors under unknown keywords so they cannot conflict with real schemas. JSON Pointer references into these objects still work. If a custom keyword contains a schema, register it with `schemaKeyword['x-schema'] = true` before creating the validator.

## 4.2.1

### Patch Changes

- 6007e7b: Restrict the `date-time` format separator to `T`, `t`, or an ASCII space (RFC 3339 section 5.6), rejecting tabs, newlines, and other whitespace characters.
- cbfc20a: Treat draft 4 and 7 `dependencies` keys as property names so a dependency named `id` no longer registers a spurious schema URI or prevents `$ref` resolution.
- 3d71f40: Correct the output of four errors: the keyword location of a `dependentRequired` error was `#/dependantRequired`, the `maxProperties` error said "does not have at least", the `exclusiveMinimum` error left out "or equal to", and the draft 4 `minimum` and `maximum` errors had two spaces before the limit.
- 7e4f12d: Do not throw a `URIError` for a property name with a lone surrogate, in an instance or in a schema. The lone surrogate is percent-encoded in the instance and schema locations as the three UTF-8 bytes of its code unit, so `\ud800` becomes `%ED%A0%80`.
- 5ec2a29: Resolve a draft 2019-09 `$recursiveRef` inside `anyOf`, `allOf` or `oneOf` to the outermost `$recursiveAnchor`, and treat it like `$ref` when its target has no `$recursiveAnchor`. Validating a schema against the 2019-09 meta-schema now also checks the subschemas in `items`.

## 4.2.0

### Minor Changes

- aad2b76: Support draft 2020-12 `$dynamicRef` and `$dynamicAnchor`. A schema retrieved from one URI that identifies itself with a different `$id` is now also found by its retrieval URI. Closes #150.

### Patch Changes

- 612e8d4: Reject a colon in the first segment of a relative-path `uri-reference` (such as `1:b`) and prevent a valid scheme from backtracking into a scheme-less path when its authority is invalid.

## 4.1.9

### Patch Changes

- 78074b7: Evaluate `unevaluatedProperties` and `unevaluatedItems` inside `anyOf`, `allOf`, `oneOf`, `then`, `else` and `dependentSchemas` against the annotations of that subschema only, so properties and items evaluated by a sibling `$ref` no longer count as evaluated there.
- 69cd257: Reject a leading zero in the IPv4 part of an IPv6 address literal in `uri` and `uri-reference` (`http://[::ffff:01.2.3.4]`).
- 3a4791e: Reject `"` in `uri-reference`, which RFC 3986 does not allow anywhere in a URI reference. The `uri` format already rejected it.

## 4.1.8

### Patch Changes

- 8864dd3: Require `//` before the authority in `uri` and `uri-reference`, so a value such as `http://example.com:abc/path` is no longer accepted by reading its host and port as path segments.

## 4.1.7

### Patch Changes

- 0a0b2a9: Resolve `$anchor` and fragment `$id` of an embedded schema resource against its own `$id` only, so it no longer replaces an anchor of the enclosing resource.

## 4.1.6

### Patch Changes

- 15254dc: Normalize URI fragments when resolving JSON Schema references.
- 7ad813e: Improve JSON Schema conformance for date, time, duration, email, hostname, URI template, UUID, and conditional annotations, and keep unsupported-test exceptions synchronized with the test suite.

## 4.1.5

### Patch Changes

- ffe1cbb: Remove unused dependencies, correct development dependency classifications, and
  ensure each package declares the tooling required to build and test it.

## 4.1.4

### Patch Changes

- 2ec889d: Remove obsolete declaration files that were shadowed by the TypeScript sources.

## 4.1.3

### Patch Changes

- 4dbbcbc: A declared property (or one matching `patternProperties`) that fails its own schema is no longer also reported by `additionalProperties`. Fixes #336.
- 72d2f31: Fix JSON Schema conformance for `contains` bounds, fractional `multipleOf`
  values, prototype-named properties, array/object equality, and
  `dependentRequired` schema traversal. Fixes #338.
- 48962e9: Modernize the build and test toolchain for Node.js 26 and TypeScript 7. Packages
  are now checked with stricter optional-property and indexed-access rules, and
  library builds produce both ESM and CommonJS output through tshy.

  Refresh runtime dependencies and harden dynamic input handling. This includes
  migrating Web's safe JSON parsing to `@hapi/bourne`, adopting cookie 2,
  rejecting malformed JWT structures and unsupported verification algorithms,
  storing JWKS keys in prototype-safe maps, rejecting undersized UUID byte
  arrays, avoiding shared UUID fallback state, and making schema, routing, and
  session lookups safer.

## 4.1.2

### Patch Changes

- 793b9f4: Allow the same schema object to be indexed by the same URI more than once while continuing to reject conflicting schemas with duplicate URIs.

## 4.1.1

### Patch Changes

- 4379518: Update dependencies

## 4.1.0

### Minor Changes

- 55975a6: Use strict date format validator

## 4.0.3

### Patch Changes

- 04a079e: Update dependencies

## 4.0.2

### Patch Changes

- b7b602d: Use tshy: Hybrid (CommonJS/ESM) TypeScript node package builder, to produce builds

## 4.0.1

### Patch Changes

- a72875c: Restore type:module

## 4.0.0

### Major Changes

- c6e2d7b: Remove package.type for better compatibility with esm and cjs

## 3.0.1

### Patch Changes

- e4f2167: Update dependencies

## 3.0.0

### Major Changes

- f7c148d: Add support for CommonJS by adding exports field to all packages. Thanks @dannyball710 !!

## 2.0.1

### Patch Changes

- 93a12c7: Don't include tsconfig.json in package #237 #261

## 2.0.0

### Major Changes

- 805c92f: Update all dependencies, use latest workers-types, deprecate cfworker dev in favor of wrangler

## 1.12.8

### Patch Changes

- f6c2f65: Use the `u` (Unicode) flag for regular expression patterns

## 1.12.7

### Patch Changes

- 6cd554e: Fix prefixItems type definition

## 1.12.6

### Patch Changes

- 576072a: Add support for `srcdoc` iframes to `json-schema`

## 1.12.5

### Patch Changes

- fc4c040: Update dependencies

## 1.12.4

### Patch Changes

- 1748ed6: Update dependencies

## 1.12.3

### Patch Changes

- 03090fb: Migrate from @cfworker/base64url and base64-arraybuffer to rfc4648

## 1.12.2

### Patch Changes

- 8a6a815: Upgrade to node 16.14.0

## 1.12.1

### Patch Changes

- d2390db: Update dependencies

## 1.12.0

### Minor Changes

- 5ed7223: Downgrade @cloudflare/workers-types to 2.2.2

## 1.11.0

### Minor Changes

- 122dcd9: Update @cloudflare/workers-types to 3.2.x and TypeScript to 4.5.x

## 1.10.2

### Patch Changes

- 390ce91: Update Typescript to 4.5.2
