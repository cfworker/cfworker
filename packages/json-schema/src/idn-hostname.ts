import {
  arabicNumber,
  disallowed,
  europeanNumber,
  ignored,
  invalidLabelCharacter,
  joinsLeft,
  joinsRight,
  keepCase,
  neutral,
  nonspacing,
  rtl,
  separator,
  transparent,
  uppercase,
  virama
} from './idn-properties.js';
import { decodePunycode, encodePunycode } from './punycode.js';
import { ucs2length } from './ucs2-length.js';

// UTS #46 nontransitional mapping. Apply case mapping one code point at
// a time so that it is independent of context (e.g. Greek final sigma).
// idn-properties-gen.mjs checks the conversions against IdnaMappingTable.
function mapLabel(label: string): string {
  if (!/[^\x00-\x7f]/.test(label)) return label.toLowerCase();
  if (disallowed.test(label)) return '';
  let mapped = '';
  for (const char of label) {
    if (ignored.test(char)) continue;
    const normalized = char.normalize('NFKC');
    if (keepCase.test(char)) {
      mapped += normalized;
    } else {
      const upper = normalized.toUpperCase();
      mapped += uppercase.test(char) ? upper : upper.toLowerCase();
    }
  }
  return mapped.normalize('NFC');
}

// RFC 5892 Appendix A.1–A.2. Both join controls may follow a virama.
// Otherwise a non-joiner needs joining characters on both sides.
function validJoiners(label: string): boolean {
  const chars = Array.from(label);
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (char !== '\u200c' && char !== '\u200d') continue;
    if (i > 0 && virama.test(chars[i - 1]!)) continue;
    if (char === '\u200d') return false;
    let before = i - 1;
    let after = i + 1;
    while (before >= 0 && transparent.test(chars[before]!)) before--;
    while (after < chars.length && transparent.test(chars[after]!)) after++;
    if (
      before < 0 ||
      after === chars.length ||
      !joinsLeft.test(chars[before]!) ||
      !joinsRight.test(chars[after]!)
    ) {
      return false;
    }
  }
  return true;
}

// RFC 5892 Appendix A.3–A.9.
function validLabelContext(label: string): boolean {
  if (/(?<!l)\u00b7|\u00b7(?!l)/u.test(label)) return false;
  if (/\u0375(?!\p{Script=Greek})/u.test(label)) return false;
  if (/(?<!\p{Script=Hebrew})[\u05f3\u05f4]/u.test(label)) return false;
  if (
    label.includes('\u30fb') &&
    !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(label)
  ) {
    return false;
  }
  return !(/[\u0660-\u0669]/.test(label) && /[\u06f0-\u06f9]/.test(label));
}

function bidiClass(char: string) {
  if (rtl.test(char)) return 'R';
  if (arabicNumber.test(char)) return 'AN';
  if (europeanNumber.test(char)) return 'EN';
  if (nonspacing.test(char)) return 'NSM';
  if (neutral.test(char)) return 'neutral';
  return 'L';
}

// RFC 5893 section 2. Within the label alphabet R and AL have the
// same constraints. Trailing nonspacing marks don't count for the end.
function validBidiLabel(label: string): boolean {
  const classes = Array.from(label, bidiClass);
  while (classes.at(-1) === 'NSM') classes.pop();
  const last = classes.at(-1);
  if (classes[0] === 'R') {
    return (
      !classes.includes('L') &&
      !(classes.includes('AN') && classes.includes('EN')) &&
      (last === 'R' || last === 'AN' || last === 'EN')
    );
  }
  return (
    classes[0] === 'L' &&
    !classes.includes('R') &&
    !classes.includes('AN') &&
    (last === 'L' || last === 'EN')
  );
}

export function idnHostname(input: string): boolean {
  // At most 127 nonempty labels fit within 253 octets.
  const labels = input.split(separator, 128);
  if (labels.length > 127) return false;

  let length = labels.length - 1;
  let bidi = false;
  for (let i = 0; i < labels.length; i++) {
    const mapped = mapLabel(labels[i]!);
    const encoded = mapped.startsWith('xn--');
    let label = mapped;
    if (encoded) {
      if (!/^[a-z0-9-]{5,63}$/.test(mapped)) return false;
      label = decodePunycode(mapped.slice(4));
      if (label.normalize('NFC') !== label) return false;
    }

    // Check Unicode input and existing A-labels in the same form. Each
    // code point costs at least one octet, even after Punycode encoding.
    if (
      !label ||
      ucs2length(label) > 63 ||
      invalidLabelCharacter.test(label) ||
      /^[-\p{M}]|-$|^..--/u.test(label) ||
      !validLabelContext(label) ||
      (/[\u200c\u200d]/.test(label) && !validJoiners(label))
    ) {
      return false;
    }
    const ascii = /[^\x00-\x7f]/.test(label)
      ? 'xn--' + encodePunycode(label)
      : label;
    if (encoded && ascii !== mapped) return false;
    length += ascii.length;
    if (ascii.length > 63 || length > 253) return false;

    labels[i] = label;
    if (rtl.test(label) || arabicNumber.test(label)) bidi = true;
  }

  // One right-to-left label makes the bidi rules apply to every label.
  return !bidi || labels.every(validBidiLabel);
}
