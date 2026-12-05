import { algToHash, mlDsaAlgs } from './algs.js';
import { DecodedJwt } from './types.js';

/**
 * Verify the JWT's signature.
 * @param {DecodedJwt} decoded
 */
export async function verifyJwtSignature(
  decoded: DecodedJwt,
  key: CryptoKey
): Promise<boolean> {
  const alg = decoded.header.alg;
  const keyAlgName = key.algorithm.name;
  const encoder = new TextEncoder();
  const data = encoder.encode(`${decoded.raw.header}.${decoded.raw.payload}`);

  if (keyAlgName === 'RSASSA-PKCS1-v1_5') {
    if (!Object.hasOwn(algToHash, alg)) {
      throw new Error(
        `Unsupported JWT algorithm "${alg}": must be one of ${Object.keys(algToHash).join(', ')}.`
      );
    }
    const { hash } = key.algorithm as KeyAlgorithm & { hash: KeyAlgorithm };
    if (hash.name !== algToHash[alg]) {
      throw new Error(
        `JWT algorithm "${alg}" does not match key hash "${hash.name}".`
      );
    }
    return crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      Uint8Array.from(decoded.signature),
      data
    );
  } else if (mlDsaAlgs.includes(keyAlgName)) {
    if (alg !== keyAlgName) {
      throw new Error(
        `JWT algorithm "${alg}" does not match key algorithm "${keyAlgName}".`
      );
    }
    return crypto.subtle.verify(
      { name: keyAlgName },
      key,
      Uint8Array.from(decoded.signature),
      data
    );
  } else {
    throw new Error(`Unsupported key algorithm "${keyAlgName}".`);
  }
}
