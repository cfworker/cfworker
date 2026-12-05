import { expect } from 'chai';
import { getKey, importKey } from '../src/jwks.js';
import { parseJwt } from '../src/parse.js';
import {
  createDecodedJwt,
  createRsaJwt,
  createRsaKey,
  mockJwks
} from './jwks-test-utils.js';
import vectors from './ml-dsa-vectors.json';

describe('getKey', () => {
  let restoreFetch: (() => void) | undefined;

  afterEach(() => {
    restoreFetch?.();
    restoreFetch = undefined;
  });

  it('imports RSA and ML-DSA keys from a mixed JWKS', async () => {
    const issuer = 'https://mixed.example.com';
    const { jwk, privateKey } = await createRsaKey('rsa');
    let loads = 0;
    restoreFetch = mockJwks(issuer, () => {
      loads++;
      return [jwk, ...vectors.map(vector => vector.jwk)];
    });

    const jwt = await createRsaJwt(issuer, jwk.kid, privateKey);
    const result = await parseJwt({
      jwt,
      issuer,
      audience: 'test-audience'
    });
    expect(result.valid).to.equal(true);
    for (const { jwk } of vectors) {
      const key = await getKey(createDecodedJwt(issuer, jwk.kid, jwk.alg));
      expect(key.algorithm.name).to.equal(jwk.alg);
    }
    expect(loads).to.equal(1);
  });

  it('retries a JWKS when every key import failed', async () => {
    const issuer = 'https://retry.example.com';
    const { jwk, privateKey } = await createRsaKey('rsa');
    let loads = 0;
    restoreFetch = mockJwks(issuer, () => {
      loads++;
      return loads === 1 ? [{ kty: 'unsupported', kid: 'rsa' }] : [jwk];
    });
    const options = {
      jwt: await createRsaJwt(issuer, jwk.kid, privateKey),
      issuer,
      audience: 'test-audience'
    };
    expect((await parseJwt(options)).valid).to.equal(false);
    expect((await parseJwt(options)).valid).to.equal(true);
    expect(loads).to.equal(2);
  });

  it('does not overwrite cached keys when concurrent JWKS loads finish', async () => {
    const issuer = 'https://concurrent.example.com';
    const first = await createRsaKey('first');
    const second = await createRsaKey('second');
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>(resolve => {
      releaseFirst = resolve;
    });
    let firstStarted!: () => void;
    const started = new Promise<void>(resolve => {
      firstStarted = resolve;
    });
    let loads = 0;
    restoreFetch = mockJwks(issuer, async () => {
      if (++loads === 1) {
        firstStarted();
        await firstGate;
        return [first.jwk];
      }
      return [second.jwk];
    });

    const firstDecoded = createDecodedJwt(issuer, first.jwk.kid);
    const secondDecoded = createDecodedJwt(issuer, second.jwk.kid);
    const firstLookup = getKey(firstDecoded);
    await started;
    try {
      await getKey(secondDecoded);
    } finally {
      releaseFirst();
    }
    await firstLookup;
    await getKey(firstDecoded);
    await getKey(secondDecoded);
    expect(loads).to.equal(2);
  });

  it('preserves keys imported explicitly while fetching a JWKS', async () => {
    const issuer = 'https://manual.example.com';
    const fetched = await createRsaKey('fetched');
    const manual = await createRsaKey('manual');
    restoreFetch = mockJwks(issuer, async () => {
      await importKey(issuer, manual.jwk);
      return [fetched.jwk];
    });
    await getKey(createDecodedJwt(issuer, fetched.jwk.kid));
    await getKey(createDecodedJwt(issuer, manual.jwk.kid));
  });
});
