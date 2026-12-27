import { algs } from './algs.js';
import { decodeJwt } from './decode.js';
import { getKey } from './jwks.js';
import { DecodedJwt, InvalidJwtReasonCode, JwtParseResult } from './types.js';
import { verifyJwtSignature } from './verify.js';

const defaultSkewMs = 60 * 1000;

export interface JwtParseOptions {
  /**
   * The JWT to parse.
   */
  jwt: string;

  /**
   * Permitted issuer(s) of the JWT. Used to validate the iss claim.
   * Note: if you're using the default resolveKey function, OIDC discovery will be used
   * to fetch the public key(s) for the issuer.
   */
  issuer: string | string[];

  /**
   * Expected audience of the JWT.
   */
  audience: string;

  /**
   * Permitted JWT signature algorithms. Defaults to all supported algorithms.
   */
  algorithms?: readonly string[];

  /**
   * Given a decoded (but not fully verified) JWT, resolve the public key that
   * should be used to verify the signature. Typical implementations will use
   * the "kid" claim to look up the key in a JWKS endpoint or other key store.
   * If the key cannot be resolved, the function should return null.
   * @param decoded The decoded (but not fully verified / unsafe) JWT.
   */
  resolveKey?: (decoded: DecodedJwt) => Promise<CryptoKey | null>;

  /**
   * The maximum skew in milliseconds to allow when validating iat, nbf, and exp claims.
   * Defaults to 60 seconds.
   */
  skewMs?: number;
}

/**
 * Parse a JWT.
 */
export async function parseJwt({
  jwt,
  issuer,
  audience,
  algorithms = algs,
  resolveKey = getKey,
  skewMs = defaultSkewMs
}: JwtParseOptions): Promise<JwtParseResult> {
  let decoded: DecodedJwt;
  try {
    decoded = decodeJwt(jwt);
  } catch {
    return {
      valid: false,
      reason: `Unable to decode JWT.`,
      reasonCode: InvalidJwtReasonCode.Other
    };
  }
  const { typ, alg } = decoded.header;
  if (typeof typ !== 'undefined' && typ !== 'JWT') {
    return {
      valid: false,
      reason: `Invalid JWT type ${JSON.stringify(typ)}. Expected "JWT".`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }
  if (!algs.includes(alg)) {
    return {
      valid: false,
      reason: `Invalid JWT algorithm ${JSON.stringify(
        alg
      )}. Supported: ${algs}.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }

  if (!algorithms.includes(alg)) {
    return {
      valid: false,
      reason: `JWT algorithm ${JSON.stringify(alg)} is not permitted.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }

  const { sub, aud, iss, iat, exp, nbf } = decoded.payload;
  if (typeof sub !== 'string') {
    return {
      valid: false,
      reason: `Subject claim (sub) is required and must be a string. Received ${JSON.stringify(
        sub
      )}.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }

  if (typeof aud === 'string') {
    if (aud !== audience) {
      return {
        valid: false,
        reason: `Invalid JWT audience claim (aud) ${JSON.stringify(
          aud
        )}. Expected "${audience}".`,
        reasonCode: InvalidJwtReasonCode.Other,
        decoded
      };
    }
  } else if (
    Array.isArray(aud) &&
    aud.length > 0 &&
    aud.every(a => typeof a === 'string')
  ) {
    if (!aud.includes(audience)) {
      return {
        valid: false,
        reason: `Invalid JWT audience claim array (aud) ${JSON.stringify(
          aud
        )}. Does not include "${audience}".`,
        reasonCode: InvalidJwtReasonCode.Other,
        decoded
      };
    }
  } else {
    return {
      valid: false,
      reason: `Invalid JWT audience claim (aud) ${JSON.stringify(
        aud
      )}. Expected a string or a non-empty array of strings.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }

  if (!(iss === issuer || (Array.isArray(issuer) && issuer.includes(iss)))) {
    return {
      valid: false,
      reason: `Invalid JWT issuer claim (iss) ${JSON.stringify(
        decoded.payload.iss
      )}. Expected ${JSON.stringify(issuer)}.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }

  if (typeof exp !== 'number') {
    return {
      valid: false,
      reason: `Invalid JWT expiry date claim (exp) ${JSON.stringify(
        exp
      )}. Expected number.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }
  const currentDate = new Date(Date.now());
  const expiryDate = new Date(0);
  expiryDate.setUTCSeconds(exp);
  const expired = expiryDate.getTime() <= currentDate.getTime() - skewMs;
  if (expired) {
    return {
      valid: false,
      reason: `JWT is expired. Expiry date: ${expiryDate}; Current date: ${currentDate};`,
      reasonCode: InvalidJwtReasonCode.Expired,
      decoded
    };
  }

  if (nbf !== undefined) {
    if (typeof nbf !== 'number') {
      return {
        valid: false,
        reason: `Invalid JWT not before date claim (nbf) ${JSON.stringify(
          nbf
        )}. Expected number.`,
        reasonCode: InvalidJwtReasonCode.Other,
        decoded
      };
    }
    const notBeforeDate = new Date(0);
    notBeforeDate.setUTCSeconds(nbf);
    const early = notBeforeDate.getTime() > currentDate.getTime() + skewMs;
    if (early) {
      return {
        valid: false,
        reason: `JWT cannot be used prior to not before date claim (nbf). Not before date: ${notBeforeDate}; Current date: ${currentDate};`,
        reasonCode: InvalidJwtReasonCode.Other,
        decoded
      };
    }
  }

  if (iat !== undefined) {
    if (typeof iat !== 'number') {
      return {
        valid: false,
        reason: `Invalid JWT issued at date claim (iat) ${JSON.stringify(
          iat
        )}. Expected number.`,
        reasonCode: InvalidJwtReasonCode.Other,
        decoded
      };
    }
    const issuedAtDate = new Date(0);
    issuedAtDate.setUTCSeconds(iat);
    const postIssued = issuedAtDate.getTime() > currentDate.getTime() + skewMs;
    if (postIssued) {
      return {
        valid: false,
        reason: `JWT issued at date claim (iat) is in the future. Issued at date: ${issuedAtDate}; Current date: ${currentDate};`,
        reasonCode: InvalidJwtReasonCode.Other,
        decoded
      };
    }
  }

  let key: CryptoKey | null;
  try {
    key = await resolveKey(decoded);
  } catch (e) {
    return {
      valid: false,
      reason: `Error retrieving public key to verify JWT signature: ${
        e instanceof Error ? e.message : e
      }`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }
  if (!key) {
    return {
      valid: false,
      reason: `Unable to resolve public key to verify JWT signature.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }
  let signatureValid: boolean;
  try {
    signatureValid = await verifyJwtSignature(decoded, key);
  } catch {
    return {
      valid: false,
      reason: `Error verifying JWT signature.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }
  if (!signatureValid) {
    return {
      valid: false,
      reason: `JWT signature is invalid.`,
      reasonCode: InvalidJwtReasonCode.Other,
      decoded
    };
  }
  const { header, payload } = decoded;
  return { valid: true, header, payload };
}
