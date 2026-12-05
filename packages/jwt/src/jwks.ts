import { algToHash, mlDsaAlgs } from './algs.js';
import { getIssuerMetadata } from './discovery.js';
import { DecodedJwt, JsonWebKeyset } from './types.js';

/**
 * Fetch a json web keyset.
 */
export async function getJwks(issuer: string): Promise<JsonWebKeyset> {
  const issuerMetadata = await getIssuerMetadata(issuer);

  let url;
  if (issuerMetadata.jwks_uri) {
    url = new URL(issuerMetadata.jwks_uri);
  } else {
    url = new URL(issuer);
    if (!url.pathname.endsWith('/')) {
      url.pathname += '/';
    }
    url.pathname += '.well-known/jwks.json';
  }

  const response = await fetch(url.href);
  if (!response.ok) {
    throw new Error(
      `Error loading jwks at ${url.href}. ${response.status} ${response.statusText}`
    );
  }
  return response.json();
}

const importedKeys = new Map<string, Map<string, CryptoKey>>();

async function importPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  if (jwk.kty === 'RSA') {
    // Preserve the RS256 default for RSA JWKs without an alg.
    const alg = jwk.alg ?? 'RS256';
    if (!Object.hasOwn(algToHash, alg)) {
      throw new Error(
        `Unsupported jwk Algorithm (alg) "${
          jwk.alg
        }": Full JWK was ${JSON.stringify(jwk)}`
      );
    }
    return crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: algToHash[alg]! },
      false,
      ['verify']
    );
  } else if (jwk.kty === 'AKP') {
    if (!jwk.alg || !mlDsaAlgs.includes(jwk.alg)) {
      throw new Error(
        `Unsupported jwk Algorithm (alg) "${
          jwk.alg
        }": Full JWK was ${JSON.stringify(jwk)}`
      );
    }
    return crypto.subtle.importKey('jwk', jwk, { name: jwk.alg }, false, [
      'verify'
    ]);
  } else {
    throw new Error(
      `Unsupported jwk key type (kty) "${
        jwk.kty
      }": Full JWK was ${JSON.stringify(jwk)}`
    );
  }
}

/**
 * Import and cache a JSON Web Key.
 * @param iss The issuer. Serves as the first-level cache key.
 * @param jwk The JSON Web Key to import.
 */
export async function importKey(iss: string, jwk: JsonWebKey): Promise<void> {
  const key = await importPublicKey(jwk);
  let issuerKeys = importedKeys.get(iss);
  if (!issuerKeys) {
    issuerKeys = new Map();
    importedKeys.set(iss, issuerKeys);
  }
  issuerKeys.set(jwk.kid ?? 'default', key);
}

/**
 * Get the CryptoKey associated with the JWT's issuer.
 */
export async function getKey(decoded: DecodedJwt): Promise<CryptoKey> {
  const {
    header: { kid = 'default' },
    payload: { iss }
  } = decoded;

  if (!importedKeys.has(iss)) {
    const jwks = await getJwks(iss);
    // Import independently so unsupported or malformed keys do not prevent
    // other keys in a mixed JWKS from being used.
    const results = await Promise.allSettled(
      jwks.keys.map(
        async jwk => [jwk.kid ?? 'default', await importPublicKey(jwk)] as const
      )
    );

    // Publish only after all imports settle. Do not share in-flight fetch
    // promises across Worker requests or overwrite keys cached concurrently.
    const issuerKeys = importedKeys.get(iss) ?? new Map<string, CryptoKey>();
    for (const result of results) {
      if (result.status === 'fulfilled') {
        const [kid, key] = result.value;
        if (!issuerKeys.has(kid)) {
          issuerKeys.set(kid, key);
        }
      }
    }
    // An entirely unsuccessful load must not poison the cache.
    if (issuerKeys.size > 0) {
      importedKeys.set(iss, issuerKeys);
    }
  }

  const issuerKeys = importedKeys.get(iss);
  const key = issuerKeys?.get(kid);

  if (!key) {
    throw new Error(`Error jwk not found. iss: ${iss}; kid: ${kid};`);
  }

  return key;
}
