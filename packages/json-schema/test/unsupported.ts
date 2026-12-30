// A case-level string is the exact schema loading error. At the example
// level, true expects a wrong validation result and a RegExp expects a throw.
type UnsupportedCases = Record<string, string | Record<string, true | RegExp>>;

const hostname: UnsupportedCases = {
  'validation of A-label (punycode) host names': {
    'invalid Punycode': true,
    'contains illegal char U+302E Hangul single dot tone mark': true,
    'Begins with a Spacing Combining Mark': true,
    'Begins with a Nonspacing Mark': true,
    'Begins with an Enclosing Mark': true,
    'Exceptions that are DISALLOWED, right-to-left chars': true,
    'Exceptions that are DISALLOWED, left-to-right chars': true,
    "MIDDLE DOT with no preceding 'l'": true,
    'MIDDLE DOT with nothing preceding': true,
    "MIDDLE DOT with no following 'l'": true,
    'MIDDLE DOT with nothing following': true,
    'Greek KERAIA not followed by Greek': true,
    'Greek KERAIA not followed by anything': true,
    'Hebrew GERESH not preceded by Hebrew': true,
    'Hebrew GERESH not preceded by anything': true,
    'Hebrew GERSHAYIM not preceded by Hebrew': true,
    'Hebrew GERSHAYIM not preceded by anything': true,
    'KATAKANA MIDDLE DOT with no Hiragana, Katakana, or Han': true,
    'KATAKANA MIDDLE DOT with no other characters': true,
    'Arabic-Indic digits mixed with Extended Arabic-Indic digits': true,
    'ZERO WIDTH JOINER not preceded by Virama': true,
    'ZERO WIDTH JOINER not preceded by anything': true,
    'contains "--" in the 3rd and 4th position': true
  }
};

const idnEmail: UnsupportedCases = {
  'validation of an internationalized e-mail addresses': {
    'an invalid e-mail/idn e-mail address': true,
    'a fullwidth commercial at is not a local-part separator': true,
    'a dot before the local part is not valid': true,
    'a dot after the local part is not valid': true,
    'two subsequent dots inside the local part are not valid': true,
    'an unquoted space in the local part is not valid': true,
    'two unquoted @ signs are not valid': true,
    'a comma in an unquoted local part is not valid': true,
    'a comment in the local part is not valid': true,
    'an unclosed double quote in the local part is not valid': true,
    'text after the closing double quote is not valid': true,
    'an unescaped double quote in an unquoted local part is not valid': true,
    'a tab in the local part is not valid': true,
    'local part is required': true,
    'an empty string is not valid': true,
    'a domain label starting with a hyphen is not valid': true,
    'a domain label ending with a hyphen is not valid': true,
    'a domain starting with a dot is not valid': true,
    'a domain ending with a dot is not valid': true,
    'two subsequent dots inside the domain are not valid': true,
    'a space in the domain is not valid': true,
    'a domain label starting with a combining mark is not valid': true,
    'domain is required': true,
    'a trailing line feed is not valid': true,
    'a trailing carriage return is not valid': true,
    'an octet greater than 255 in an address-literal is invalid': true
  }
};

const idnHostname: UnsupportedCases = {
  'validation of internationalized host names': {
    'illegal first char U+302E Hangul single dot tone mark': true,
    'contains illegal char U+302E Hangul single dot tone mark': true,
    'a single label of 64 characters is too long': true,
    'invalid label, correct Punycode': true,
    'invalid Punycode': true,
    'U-label contains "--" in the 3rd and 4th position': true,
    'U-label starts with a dash': true,
    'U-label ends with a dash': true,
    'U-label starts and ends with a dash': true,
    'Begins with a Spacing Combining Mark': true,
    'Begins with a Nonspacing Mark': true,
    'Begins with an Enclosing Mark': true,
    'Exceptions that are DISALLOWED, right-to-left chars': true,
    'Exceptions that are DISALLOWED, left-to-right chars': true,
    "MIDDLE DOT with no preceding 'l'": true,
    'MIDDLE DOT with nothing preceding': true,
    "MIDDLE DOT with no following 'l'": true,
    'MIDDLE DOT with nothing following': true,
    'Greek KERAIA not followed by Greek': true,
    'Greek KERAIA not followed by anything': true,
    'Hebrew GERESH not preceded by Hebrew': true,
    'Hebrew GERESH not preceded by anything': true,
    'Hebrew GERSHAYIM not preceded by Hebrew': true,
    'Hebrew GERSHAYIM not preceded by anything': true,
    'KATAKANA MIDDLE DOT with no Hiragana, Katakana, or Han': true,
    'KATAKANA MIDDLE DOT with no other characters': true,
    'Arabic-Indic digits mixed with Extended Arabic-Indic digits': true,
    'ZERO WIDTH JOINER not preceded by Virama': true,
    'ZERO WIDTH JOINER not preceded by anything': true,
    'empty string': true,
    'trailing newline is invalid': true,
    'leading space is invalid': true,
    'space inside a label is invalid': true,
    'a label of only Arabic-Indic digits is invalid': true,
    'zero width non-joiner must pass at every occurrence': true,
    'Bidi domain name with a digit-first label is invalid': true,
    'label starting with a digit before a right-to-left letter is invalid': true,
    'left-to-right label containing a right-to-left letter is invalid': true,
    'right-to-left label mixing both digit types is invalid': true,
    'A-label that decodes to a disallowed code point is invalid': true,
    'A-label that decodes to a Bidi rule violation is invalid': true,
    'a U-label whose A-label form is longer than 63 octets is invalid': true,
    'empty label between two dots is invalid': true,
    'a name longer than 253 characters is invalid': true,
    'A-label that decodes to only ASCII is invalid': true,
    'non-canonical Punycode that does not re-encode to itself is invalid': true
  },
  'validation of separators in internationalized host names': {
    'single dot': true,
    'single ideographic full stop': true,
    'single fullwidth full stop': true,
    'single halfwidth ideographic full stop': true,
    'leading dot': true,
    'leading ideographic full stop': true,
    'leading fullwidth full stop': true,
    'leading halfwidth ideographic full stop': true,
    'trailing dot': true,
    'trailing ideographic full stop': true,
    'trailing fullwidth full stop': true,
    'trailing halfwidth ideographic full stop': true
  }
};

const iri: UnsupportedCases = {
  'validation of IRIs': {
    'invalid percent-encoding with non-hex digits': true,
    'incomplete percent-encoding triplet': true,
    'lone percent sign is invalid': true,
    'an invalid IRI based on IPv6': true,
    'an invalid relative IRI Reference': true,
    'an invalid IRI': true,
    'an invalid IRI though valid IRI reference': true,
    'an IPv6 host whose embedded IPv4 has a leading zero is invalid': true,
    'a trailing newline after a valid IRI is invalid': true,
    'a private-use character (U+F0000) in a fragment is invalid': true,
    'non-ASCII character in scheme is invalid': true,
    'scheme starting with a digit is invalid': true,
    'invalid character in scheme': true,
    'non-numeric port is invalid': true,
    'more than one at-sign in the authority is invalid': true,
    'square brackets are not allowed in a path segment': true
  }
};

const iriReference: UnsupportedCases = {
  'validation of IRI References': {
    'an invalid IRI Reference': true,
    'an invalid IRI fragment': true,
    'an embedded IPv4 with a leading zero is invalid': true,
    'a private-use character (U+F0000) in a fragment is invalid': true,
    'a trailing newline after a valid IRI Reference is invalid': true,
    'invalid percent-encoding with non-hex digits': true,
    'incomplete percent-encoding triplet': true,
    'lone percent sign is invalid': true,
    'a non-numeric port in a network-path reference is invalid': true,
    'more than one at-sign in the authority is invalid': true,
    'a colon in the first segment of a relative-path reference': true
  }
};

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

const duplicateId =
  'Duplicate schema URI "https://localhost:1234/unknownKeyword/my_identifier.json".';
const unresolvedExample = /^Unresolved \$ref "#\/examples\/0"\./;
const nonSchemas: UnsupportedCases = {
  '$id inside an unknown keyword is not a real identifier ($defs)': duplicateId,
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

  'draft7/format-hostname': hostname,
  'draft2019-09/format-hostname': hostname,
  'draft2020-12/format-hostname': hostname,
  'draft7/format-idn-email': idnEmail,
  'draft2019-09/format-idn-email': idnEmail,
  'draft2020-12/format-idn-email': idnEmail,
  'draft7/format-idn-hostname': idnHostname,
  'draft2019-09/format-idn-hostname': idnHostname,
  'draft2020-12/format-idn-hostname': idnHostname,
  'draft7/format-iri': iri,
  'draft2019-09/format-iri': iri,
  'draft2020-12/format-iri': iri,
  'draft7/format-iri-reference': iriReference,
  'draft2019-09/format-iri-reference': iriReference,
  'draft2020-12/format-iri-reference': iriReference,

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

  'draft7/optional/non-schemas': {
    '$id inside an unknown keyword is not a real identifier': duplicateId
  },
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
  'draft2019-09/optional/cross-draft': {
    'refs to historic drafts are processed as historic drafts (7)': {
      'missing bar is valid': true
    }
  },
  'draft2020-12/optional/cross-draft': {
    'refs to historic drafts are processed as historic drafts (7)': {
      'missing bar is valid': true
    },
    'refs to historic drafts are processed as historic drafts (2019)': {
      'first item not a string is valid': true
    }
  },
  'draft4/optional/zero-terminated-floats': {
    'some languages do not distinguish between different types of numeric value':
      { 'a float is not an integer even without fractional part': true }
  },
  'draft2019-09/vocabulary': {
    'schema that uses custom metaschema with no validation vocabulary (recursive anchor)':
      { 'no validation: invalid number, but it still validates': true },
    '$schema after $defs still applies to $defs (recursive anchor)': {
      'no validation: invalid number, but it still validates': true
    }
  },
  'draft2020-12/vocabulary': {
    'schema that uses custom metaschema with no validation vocabulary': {
      'no validation: invalid number, but it still validates': true
    },
    '$schema after $defs still applies to $defs': {
      'no validation: invalid number, but it still validates': true
    }
  }
};
