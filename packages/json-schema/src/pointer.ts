export function encodePointer(p: string): string {
  // encodeURI leaves "#" unchanged, but RFC 3986 does not allow it within a
  // fragment and RFC 6901 requires JSON Pointer data outside that grammar to
  // be percent-encoded.
  return encodeURITotal(escapePointer(p)).replace(/#/g, '%23');
}

export function escapePointer(p: string): string {
  return p.replace(/~/g, '~0').replace(/\//g, '~1');
}

// With the "u" flag a surrogate pair is one code point, so the first
// alternative matches a surrogate only when it is not part of a pair.
const loneSurrogateOrOtherText = /([\ud800-\udfff])|[^\ud800-\udfff]+/gu;

/**
 * encodeURI for a string that can hold a lone surrogate.
 *
 * A JSON string can hold one (RFC 8259 section 8.2), but UTF-8 has no
 * encoding for it and encodeURI throws a URIError. It is percent-encoded here
 * as the three bytes that the UTF-8 algorithm gives for its code unit, so
 * "\ud800" becomes "%ED%A0%80". This keeps a different pointer for each
 * different property name.
 */
function encodeURITotal(text: string): string {
  try {
    return encodeURI(text);
  } catch {
    return text.replace(loneSurrogateOrOtherText, (part, surrogate) =>
      surrogate ? encodeLoneSurrogate(surrogate) : encodeURI(part)
    );
  }
}

function encodeLoneSurrogate(surrogate: string): string {
  const code = surrogate.charCodeAt(0);
  const second = 0x80 | ((code >> 6) & 0x3f);
  const third = 0x80 | (code & 0x3f);
  return `%ED%${second.toString(16)}%${third.toString(16)}`.toUpperCase();
}
