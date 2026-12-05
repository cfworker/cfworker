import { base64url } from 'rfc4648';
import { DecodedJwt } from '../src/types.js';

export function mockJwks(
  issuer: string,
  getKeys: () => JsonWebKey[] | Promise<JsonWebKey[]>
): () => void {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url === `${issuer}/.well-known/openid-configuration`) {
      return Response.json({ issuer, jwks_uri: `${issuer}/jwks` });
    }
    if (url === `${issuer}/jwks`) {
      return Response.json({ keys: await getKeys() });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  return () => {
    globalThis.fetch = originalFetch;
  };
}

export async function createRsaKey(kid: string) {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256'
    },
    true,
    ['sign', 'verify']
  );
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid };
  return { jwk, privateKey };
}

export function createDecodedJwt(
  issuer: string,
  kid: string,
  alg = 'RS256'
): DecodedJwt {
  return {
    header: { alg, kid },
    payload: {
      iss: issuer,
      sub: 'test-subject',
      aud: 'test-audience',
      iat: 0,
      exp: 1
    },
    signature: new Uint8Array(),
    raw: { header: '', payload: '', signature: '' }
  };
}

export async function createRsaJwt(
  issuer: string,
  kid: string,
  privateKey: CryptoKey
): Promise<string> {
  const encoder = new TextEncoder();
  const header = base64url.stringify(
    encoder.encode(JSON.stringify({ alg: 'RS256', kid })),
    { pad: false }
  );
  const payload = base64url.stringify(
    encoder.encode(
      JSON.stringify({
        iss: issuer,
        sub: 'test-subject',
        aud: 'test-audience',
        exp: Math.floor(Date.now() / 1000) + 60
      })
    ),
    { pad: false }
  );
  const data = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    encoder.encode(data)
  );
  return `${data}.${base64url.stringify(new Uint8Array(signature), {
    pad: false
  })}`;
}
