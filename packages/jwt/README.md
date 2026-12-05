# cfworker/jwt

![](https://badgen.net/bundlephobia/minzip/@cfworker/jwt)
![](https://badgen.net/bundlephobia/min/@cfworker/jwt)
![](https://badgen.net/bundlephobia/dependency-count/@cfworker/jwt)
![](https://badgen.net/bundlephobia/tree-shaking/@cfworker/jwt)
![](https://badgen.net/npm/types/@cfworker/jwt?icon=typescript)

Tiny lib for decoding JWTs and verifying signatures, using native crypto APIs.

Currently supports RS256, RS384, RS512, ML-DSA-44, ML-DSA-65, and ML-DSA-87.

```js
const jwt = request.headers.get('Authorization');
const issuer = '...'; // Auth0 origin.
const audience = '...'; // Auth0 client id.

const result = await parseJwt({ jwt, issuer, audience });
if (!result.valid) {
  console.log(result.reason); // Invalid issuer/audience, expired, etc
} else {
  console.log(result.payload); // { iss, sub, aud, iat, exp, ...claims }
}
```

## ML-DSA (Post-Quantum Signatures)

ML-DSA-44, ML-DSA-65, and ML-DSA-87 ([RFC 9964](https://www.rfc-editor.org/rfc/rfc9964.html)) are supported via the native Web Crypto API. ML-DSA keys use JWK key type `AKP`.

**Runtime requirements:** On Cloudflare Workers, enable the
`webcrypto_modern_algorithms` compatibility flag. Other runtimes must support
ML-DSA and AKP JWK import in Web Crypto. On runtimes without ML-DSA support,
RSA keys in a mixed JWKS still work and ML-DSA-signed JWTs fail verification.

## Restricting accepted algorithms

By default, `parseJwt` accepts all supported algorithms. To enforce a specific
algorithm policy, pass an explicit allowlist:

```js
const result = await parseJwt({
  jwt,
  issuer,
  audience,
  algorithms: ['ML-DSA-65']
});
```

The JWT algorithm must also match the verification key, including the RSA hash.
RSA JWKs without an `alg` continue to default to RS256.
