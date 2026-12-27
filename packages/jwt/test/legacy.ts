import worker from '../../../test-worker.js';
import { expect } from 'chai';
import { getKey } from '../src/jwks.js';
import { parseJwt } from '../src/parse.js';
import {
  createDecodedJwt,
  createRsaJwt,
  createRsaKey,
  mockJwks
} from './jwks-test-utils.js';
import vectors from './ml-dsa-vectors.json';

describe('JWT verification without modern Web Crypto algorithms', () => {
  it('verifies RSA JWTs in a JWKS containing unsupported ML-DSA keys', async () => {
    const issuer = 'https://legacy.example.com';
    const { jwk, privateKey } = await createRsaKey('rsa');
    let loads = 0;
    const restoreFetch = mockJwks(issuer, () => {
      loads++;
      return [...vectors.map(vector => vector.jwk), jwk];
    });
    try {
      const jwt = await createRsaJwt(issuer, jwk.kid, privateKey);
      const options = { jwt, issuer, audience: 'test-audience' };
      expect((await parseJwt(options)).valid).to.equal(true);
      expect((await parseJwt(options)).valid).to.equal(true);
      for (const { jwk } of vectors) {
        let error: unknown;
        try {
          await getKey(createDecodedJwt(issuer, jwk.kid, jwk.alg));
        } catch (e) {
          error = e;
        }
        expect(error).to.be.instanceOf(Error);
        expect((error as Error).message).to.include('jwk not found');
      }
      expect(loads).to.equal(1);
    } finally {
      restoreFetch();
    }
  });
});

export default worker;
