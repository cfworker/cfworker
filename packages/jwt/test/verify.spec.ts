import { expect } from 'chai';
import { DecodedJwt } from '../src/types.js';
import { verifyJwtSignature } from '../src/verify.js';

describe('verifyJwtSignature', () => {
  it('rejects keys using an unsupported algorithm', async () => {
    const key = {
      algorithm: { name: 'HMAC' }
    } as CryptoKey;

    const error = await getError(() =>
      verifyJwtSignature(createDecodedJwt('RS256'), key)
    );

    expect(error.message).to.equal('Unsupported key algorithm "HMAC".');
  });

  it('rejects unsupported JWT algorithms for RSA keys', async () => {
    const key = {
      algorithm: { name: 'RSASSA-PKCS1-v1_5' }
    } as CryptoKey;

    const error = await getError(() =>
      verifyJwtSignature(createDecodedJwt('HS256'), key)
    );

    expect(error.message).to.equal(
      'Unsupported JWT algorithm "HS256": must be one of RS256, RS384, RS512.'
    );
  });

  it('rejects ML-DSA JWT alg that does not match key algorithm', async () => {
    const key = {
      algorithm: { name: 'ML-DSA-44' }
    } as CryptoKey;

    const error = await getError(() =>
      verifyJwtSignature(createDecodedJwt('ML-DSA-65'), key)
    );

    expect(error.message).to.equal(
      'JWT algorithm "ML-DSA-65" does not match key algorithm "ML-DSA-44".'
    );
  });

  for (const alg of ['ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87']) {
    it(`verifies a valid ${alg} signature`, async function () {
      let keyPair: CryptoKeyPair;
      try {
        keyPair = (await crypto.subtle.generateKey(
          { name: alg } as AlgorithmIdentifier,
          false,
          ['sign', 'verify']
        )) as CryptoKeyPair;
      } catch {
        // Runtime does not support this ML-DSA variant; skip the test.
        this.skip();
        return;
      }

      const encoder = new TextEncoder();
      const rawHeader = 'header';
      const rawPayload = 'payload';
      const data = encoder.encode(`${rawHeader}.${rawPayload}`);

      const signatureBuffer = await crypto.subtle.sign(
        { name: alg },
        keyPair.privateKey,
        data
      );

      const decoded = createDecodedJwt(alg);
      decoded.raw.header = rawHeader;
      decoded.raw.payload = rawPayload;
      decoded.signature = new Uint8Array(signatureBuffer);

      const valid = await verifyJwtSignature(decoded, keyPair.publicKey);
      expect(valid).to.equal(true);
    });

    it(`rejects a tampered ${alg} signature`, async function () {
      let keyPair: CryptoKeyPair;
      try {
        keyPair = (await crypto.subtle.generateKey(
          { name: alg } as AlgorithmIdentifier,
          false,
          ['sign', 'verify']
        )) as CryptoKeyPair;
      } catch {
        // Runtime does not support this ML-DSA variant; skip the test.
        this.skip();
        return;
      }

      const encoder = new TextEncoder();
      const rawHeader = 'header';
      const rawPayload = 'payload';
      const data = encoder.encode(`${rawHeader}.${rawPayload}`);

      const signatureBuffer = await crypto.subtle.sign(
        { name: alg },
        keyPair.privateKey,
        data
      );

      // Tamper with the first byte of the signature
      const tamperedSignature = new Uint8Array(signatureBuffer);
      tamperedSignature[0] = (tamperedSignature[0]! ^ 0xff) & 0xff;

      const decoded = createDecodedJwt(alg);
      decoded.raw.header = rawHeader;
      decoded.raw.payload = rawPayload;
      decoded.signature = tamperedSignature;

      const valid = await verifyJwtSignature(decoded, keyPair.publicKey);
      expect(valid).to.equal(false);
    });
  }
});

function createDecodedJwt(alg: string): DecodedJwt {
  return {
    header: { alg, kid: 'test-key' },
    payload: {
      iss: 'https://example.com',
      sub: 'test-subject',
      aud: 'test-audience',
      iat: 0,
      exp: 1
    },
    signature: new Uint8Array(),
    raw: { header: '', payload: '', signature: '' }
  };
}

async function getError(action: () => Promise<unknown>): Promise<Error> {
  try {
    await action();
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected action to throw.');
}
