import worker from '../../../test-worker.js';
import { expect } from 'chai';
import { parseJwt } from '../src/parse.js';
import { createRsaJwt, createRsaKey, mockJwks } from './jwks-test-utils.js';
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
      expect(loads).to.equal(1);
    } finally {
      restoreFetch();
    }
  });
});

export default worker;
