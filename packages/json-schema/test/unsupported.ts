// A case-level string is the exact schema loading error. At the example
// level, true expects a wrong validation result and a RegExp expects a throw.
type UnsupportedCases = Record<string, string | Record<string, true | RegExp>>;

// JavaScript numbers round distinct JSON values to the same value in these cases.
const precision: UnsupportedCases = {
  'maximum integer comparison': { 'just above the maximum is invalid': true },
  'minimum integer comparison': { 'just below the minimum is invalid': true },
  'enum comparison with high precision': {
    'a slightly smaller decimal is invalid': true,
    'a slightly larger decimal is invalid': true
  },
  'uniqueItems comparison with high precision': {
    'distinct high-precision decimals are unique': true,
    'arrays containing distinct decimals are unique': true,
    'objects containing distinct decimals are unique': true
  }
};

const bignum: UnsupportedCases = {
  ...precision,
  'float comparison with high precision': {
    'below the exclusive maximum is valid': true
  },
  'float comparison with high precision on negative numbers': {
    'above the exclusive minimum is valid': true
  },
  'const comparison with high precision': {
    'a slightly smaller decimal is invalid': true,
    'a slightly larger decimal is invalid': true
  }
};

const unresolvedExample = /^Unresolved \$ref "#\/examples\/0"\./;
const nonSchemas: UnsupportedCases = {
  'reference internals of known non-applicator': {
    match: unresolvedExample,
    mismatch: unresolvedExample
  }
};

export const unsupportedTests: Record<string, UnsupportedCases> = {
  // Drafts 4 and 7 ignore id/$id beside $ref. We intentionally let it set
  // the base URI to keep dereferencing consistent across drafts and avoid
  // breaking schemas that rely on a root id to resolve a relative $ref.
  // https://github.com/cfworker/cfworker/pull/371#issuecomment-7807779928
  'draft4/id-legacy': {
    '$ref prevents a sibling id from changing the base uri': {
      '$ref resolves to /definitions/base_foo, data does not validate': true,
      '$ref resolves to /definitions/base_foo, data validates': true
    }
  },
  'draft7/id-legacy': {
    '$ref prevents a sibling $id from changing the base uri': {
      '$ref resolves to /definitions/base_foo, data does not validate': true,
      '$ref resolves to /definitions/base_foo, data validates': true
    }
  },

  // Apply IDNA rules consistently across drafts. Draft 4 allows reserved
  // labels such as ab--cd.example without checking for valid Punycode.
  'draft4/format-hostname': {
    'validation of host names without IDNA rules': {
      '"--" in the 3rd and 4th position is valid': true
    }
  },

  'draft4/optional/bignum': {
    ...precision,
    'float comparison with high precision (boolean)': {
      'below the exclusive maximum is valid': true
    },
    'float comparison with high precision on negative numbers (boolean)': {
      'above the exclusive minimum is valid': true
    }
  },
  'draft7/optional/bignum': bignum,
  'draft2019-09/optional/bignum': bignum,
  'draft2020-12/optional/bignum': bignum,

  'draft2019-09/optional/non-schemas': nonSchemas,
  'draft2020-12/optional/non-schemas': nonSchemas,

  'draft7/optional/content': {
    'validation of string-encoded content based on media type': {
      'an invalid JSON document': true
    },
    'validation of binary string-encoding': {
      'an invalid base64 string (% is not a valid character)': true
    },
    'validation of binary-encoded media type documents': {
      'a validly-encoded invalid JSON document': true,
      'an invalid base64 string that is valid JSON': true
    }
  },

  // A validator uses one dialect. Check that registration rejects the
  // conflicting declaration before any instance is evaluated.
  'draft7/optional/cross-draft': {
    'refs to future drafts are processed as future drafts (2019)':
      'Mixed schema dialects. Expected draft 7 but found draft 2019-09.',
    'refs to future drafts are processed as future drafts (2020)':
      'Mixed schema dialects. Expected draft 7 but found draft 2020-12.'
  },
  'draft2019-09/optional/cross-draft': {
    'refs to future drafts are processed as future drafts (2020)':
      'Mixed schema dialects. Expected draft 2019-09 but found draft 2020-12.',
    'refs to historic drafts are processed as historic drafts (7)':
      'Mixed schema dialects. Expected draft 2019-09 but found draft 7.'
  },
  'draft2020-12/optional/cross-draft': {
    'refs to historic drafts are processed as historic drafts (7)':
      'Mixed schema dialects. Expected draft 2020-12 but found draft 7.',
    'refs to historic drafts are processed as historic drafts (2019)':
      'Mixed schema dialects. Expected draft 2020-12 but found draft 2019-09.'
  },

  'draft4/optional/zero-terminated-floats': {
    'some languages do not distinguish between different types of numeric value':
      { 'a float is not an integer even without fractional part': true }
  }
};
