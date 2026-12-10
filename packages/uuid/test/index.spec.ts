import { expect } from 'chai';
import { parseUuid, uuid } from '../src/index.js';

describe('uuid', () => {
  it('generates a uuid', () => {
    const value = uuid();
    expect(value).to.match(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
  });

  it('rejects byte arrays that are too short', () => {
    expect(() => uuid(new Uint8Array(15))).to.throw(
      TypeError,
      'UUID byte array must contain at least 16 bytes'
    );
  });

  it('parses a uuid', () => {
    const value = parseUuid('76a65416-a8ae-4eae-94ca-7dd75823a9ea');

    expect(value).to.eql(
      new Uint8Array([
        118, 166, 84, 22, 168, 174, 78, 174, 148, 202, 125, 215, 88, 35, 169,
        234
      ])
    );
  });

  it('parses the RFC 9562 test vectors', () => {
    for (const value of [
      'C232AB00-9414-11EC-B3C8-9F6BDECED846', // A.1, version 1
      '5df41881-3aed-3515-88a7-2f4a814cf09e', // A.2, version 3
      '919108f7-52d1-4320-9bac-f847db4148a8', // A.3, version 4
      '2ed6657d-e927-568b-95e1-2665a8aea6a2', // A.4, version 5
      '1EC9414C-232A-6B00-B3C8-9F6BDECED846', // A.5, version 6
      '017F22E2-79B0-7CC3-98C4-DC0C0C07398F', // A.6, version 7
      '2489E9AD-2EE2-8E00-8EC9-32D5F69181C0', // B.1, version 8
      '5c146b14-3c52-8afd-938a-375d0df1fbf6', // B.2, version 8
      '00000000-0000-0000-0000-000000000000', // 5.9, Nil
      'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF' // 5.10, Max
    ]) {
      const hex = value.replaceAll('-', '');
      const bytes = new Uint8Array(16);
      for (let i = 0; i < 16; i++) {
        bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      }
      expect(parseUuid(value), value).to.eql(bytes);
    }
  });

  it('rejects unused and reserved versions and other variants', () => {
    const invalid = [
      '00000000-0000-0000-0000-000000000001',
      'ffffffff-ffff-ffff-ffff-fffffffffffe'
    ];
    // RFC 9562 4.2: version 0 is unused and 9 to f are reserved.
    for (const version of '09abcdef') {
      invalid.push(`017f22e2-79b0-${version}cc3-98c4-dc0c0c07398f`);
    }
    // RFC 9562 4.1: the variant nibble must be 8, 9, a or b.
    for (const variant of '01234567cdef') {
      invalid.push(`017f22e2-79b0-7cc3-${variant}8c4-dc0c0c07398f`);
    }
    for (const value of invalid) {
      expect(() => parseUuid(value), value).to.throw(TypeError, 'Invalid uuid');
    }
  });
});
