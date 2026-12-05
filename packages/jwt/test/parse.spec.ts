import { expect } from 'chai';
import { base64url } from 'rfc4648';
import { algToHash, algs, mlDsaAlgs } from '../src/algs.js';
import { importKey } from '../src/jwks.js';
import { parseJwt } from '../src/parse.js';
import {
  InvalidJwtParseResult,
  InvalidJwtReasonCode,
  JwtHeader,
  JwtPayload
} from '../src/types.js';

const iss = 'https://test.com';
const aud = 'test-aud';
const sub = 'test-sub';
const kid = 'xyz';
const iat = Math.floor(new Date().getTime() / 1000);
const nbf = iat;

describe('parseJwt', () => {
  for (const alg of algs) {
    it(`parses a valid ${alg} JWT`, async () => {
      const kid = crypto.randomUUID();
      const exp = Math.floor(new Date().getTime() / 1000) + 10;
      const header: JwtHeader = { alg, typ: 'JWT', kid };
      const payload = { iss, aud, exp, sub, iat, nbf };
      const jwt = await createJwt(kid, alg, header, payload);
      const result = await parseJwt({ jwt, issuer: iss, audience: aud });
      expect(result.valid).to.equal(true);
      const restricted = await parseJwt({
        jwt,
        issuer: iss,
        audience: aud,
        algorithms: [alg]
      });
      expect(restricted.valid).to.equal(true);
    });
  }

  it('rejects an RSA JWT when only ML-DSA is permitted before resolving a key', async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const header: JwtHeader = { alg: 'RS256', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    let resolved = false;
    const result = await parseJwt({
      jwt,
      issuer: iss,
      audience: aud,
      algorithms: ['ML-DSA-65'],
      resolveKey: async () => {
        resolved = true;
        return null;
      }
    });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reason).to.include('not permitted');
    expect(resolved).to.equal(false);
  });

  it('rejects an RSA signature whose JWT algorithm specifies a different hash', async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const keyId = crypto.randomUUID();
    const jwt = await createJwt(
      keyId,
      'RS256',
      { alg: 'RS512', kid: keyId },
      { iss, aud, exp, sub, iat, nbf }
    );
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reason).to.equal(
      'Error verifying JWT signature.'
    );
  });

  it('rejects inherited object property names as algorithms', async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const jwt = await createJwt(
      kid,
      'RS256',
      { alg: 'constructor', kid },
      { iss, aud, exp, sub, iat, nbf }
    );
    const result = await parseJwt({
      jwt,
      issuer: iss,
      audience: aud,
      algorithms: ['constructor']
    });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reason).to.include(
      'Invalid JWT algorithm'
    );
  });

  it('rejects unexpected header algorithm', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'HS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('rejects unexpected type', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWS', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('accepts undefined type', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(true);
  });

  it('rejects invalid issuer', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss: 'https://nefarious.com', aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('supports array target issuer', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({
      jwt,
      issuer: ['https://example.com', iss],
      audience: aud
    });
    expect(result.valid).to.equal(true);
  });

  it('rejects when array target issuer is not matched', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss: 'https://nefarious.com', aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({
      jwt,
      issuer: ['https://example.com', iss],
      audience: aud
    });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('rejects non-string issuer', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 60;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss: 123 as any, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: 123 as any, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('accepts array audience', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', kid };
    const payload = { iss, aud: [aud, 'another-aud'], exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(true);
  });

  it('rejects invalid audience', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud: 'nefarious', exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('rejects non-string audience', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud: 123 as any, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: 123 as any });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('rejects empty array audience', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud: [], exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('rejects mixed array audience', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud: ['hello', 234422 as any], exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('rejects expired JWT', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) - 120;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Expired
    );
    expect((result as InvalidJwtParseResult).decoded?.payload.exp).to.equal(
      exp
    );
  });

  it('rejects non-number exp', async () => {
    const exp = String(Math.floor(new Date().getTime() / 1000) + 120) as any;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('allows for clock skew in exp', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) - 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(true);
  });

  it('nbf claim is optional', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    // const nbf = Math.floor(new Date().getTime() / 1000) - 10;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(true);
  });

  it('allows for clock skew in nbf', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const nbf = Math.floor(new Date().getTime() / 1000) + 5;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(true);
  });

  it('rejects jwt used to early (nbf)', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 10;
    const nbf = Math.floor(new Date().getTime() / 1000) + 120;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('allows for clock skew in iat', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 30;
    const iat = Math.floor(new Date().getTime() / 1000) + 20;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(true);
  });

  it('rejects future iat', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 120;
    const iat = Math.floor(new Date().getTime() / 1000) + 90;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const result = await parseJwt({ jwt, issuer: iss, audience: aud });
    expect(result.valid).to.equal(false);
    expect((result as InvalidJwtParseResult).reasonCode).to.equal(
      InvalidJwtReasonCode.Other
    );
  });

  it('uses configurable skew', async () => {
    const exp = Math.floor(new Date().getTime() / 1000) + 120;
    const iat = Math.floor(new Date().getTime() / 1000) + 90;
    const header: JwtHeader = { alg: 'RS256', typ: 'JWT', kid };
    const payload = { iss, aud, exp, sub, iat, nbf };
    const jwt = await createJwt(kid, 'RS256', header, payload);
    const skewMs = 120 * 1000; // 2 minutes
    const result = await parseJwt({ jwt, issuer: iss, audience: aud, skewMs });
    expect(result.valid).to.equal(true);
  });
});

let privateKey: Record<string, CryptoKey> = {};

async function createJwt(
  kid: string,
  alg: string,
  header: JwtHeader,
  payload: JwtPayload
): Promise<string> {
  const key = (privateKey[kid] ??= await generateKey(kid, alg));
  const encoder = new TextEncoder();
  const data =
    base64url.stringify(encoder.encode(JSON.stringify(header))) +
    '.' +
    base64url.stringify(encoder.encode(JSON.stringify(payload)));

  const signAlg: AlgorithmIdentifier = mlDsaAlgs.includes(alg)
    ? { name: alg }
    : 'RSASSA-PKCS1-v1_5';

  const signature = await crypto.subtle.sign(
    signAlg,
    key,
    encoder.encode(data)
  );

  return data + '.' + base64url.stringify(new Uint8Array(signature));
}

async function generateKey(kid: string, alg: string) {
  if (mlDsaAlgs.includes(alg)) {
    const keyPair = (await crypto.subtle.generateKey(
      { name: alg } as AlgorithmIdentifier,
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey!);
    await importKey(iss, { ...jwk, kid } as JsonWebKey);
    return keyPair.privateKey!;
  }

  const hash = algToHash[alg];
  if (!hash) {
    throw new TypeError(`Unsupported algorithm: ${alg}`);
  }
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
      hash: { name: hash }
    },
    true,
    ['sign', 'verify']
  );

  const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey!);
  await importKey(iss, { ...jwk, kid } as JsonWebKey);
  return keyPair.privateKey!;
}
