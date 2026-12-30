// RFC 3492 sections 5 and 6. The caller bounds input to one DNS label
// and handles the "xn--" prefix separately.
const digits = 'abcdefghijklmnopqrstuvwxyz0123456789';

function threshold(k: number, bias: number): number {
  return Math.min(26, Math.max(1, k - bias));
}

function adaptBias(delta: number, size: number, first: boolean): number {
  delta = Math.floor(delta / (first ? 700 : 2));
  delta += Math.floor(delta / size);
  let bias = 0;
  while (delta > (35 * 26) / 2) {
    delta = Math.floor(delta / 35);
    bias += 36;
  }
  return bias + Math.floor((36 * delta) / (delta + 38));
}

// Return an empty string for a malformed A-label.
export function decodePunycode(input: string): string {
  const delimiter = input.lastIndexOf('-');
  if (delimiter === 0 || delimiter === input.length - 1) return '';

  const points: number[] = [];
  for (let i = 0; i < delimiter; i++) points.push(input.charCodeAt(i));

  let cursor = delimiter + 1;
  let point = 128;
  let index = 0;
  let bias = 72;
  while (cursor < input.length) {
    // Each variable-length integer advances the code point and the
    // position to insert it at. Bound the integer before it can overflow.
    const size = points.length + 1;
    const start = index;
    let weight = 1;
    for (let k = 36; ; k += 36) {
      if (cursor === input.length) return '';
      const digit = digits.indexOf(input[cursor++]!);
      if (digit < 0) return '';
      index += weight * digit;
      if (index >= (0x110000 - point) * size) return '';
      const t = threshold(k, bias);
      if (digit < t) break;
      weight *= 36 - t;
    }
    bias = adaptBias(index - start, size, start === 0);
    point += Math.floor(index / size);
    if (point >= 0xd800 && point <= 0xdfff) return '';
    index %= size;
    points.splice(index, 0, point);
    index++;
  }
  return String.fromCodePoint(...points);
}

export function encodePunycode(label: string): string {
  const points = Array.from(label, char => char.codePointAt(0)!);
  let output = label.replace(/[^\x00-\x7f]/gu, '');
  const basic = output.length;
  if (basic) output += '-';

  let handled = basic;
  let point = 128;
  let delta = 0;
  let bias = 72;
  while (handled < points.length) {
    // Visit non-ASCII code points in increasing order. Encode the
    // distance to each occurrence as a variable-length integer.
    let next = 0x110000;
    for (const cp of points) {
      if (cp >= point && cp < next) next = cp;
    }
    delta += (next - point) * (handled + 1);
    point = next;
    for (const cp of points) {
      if (cp < point) delta++;
      if (cp !== point) continue;
      let q = delta;
      for (let k = 36; ; k += 36) {
        const t = threshold(k, bias);
        if (q < t) break;
        output += digits[t + ((q - t) % (36 - t))];
        q = Math.floor((q - t) / (36 - t));
      }
      output += digits[q];
      bias = adaptBias(delta, handled + 1, handled === basic);
      delta = 0;
      handled++;
    }
    delta++;
    point++;
  }
  return output;
}
