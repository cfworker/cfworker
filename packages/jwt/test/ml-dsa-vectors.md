# ML-DSA JOSE examples

Public JWKs and compact JWS examples from the IETF COSE working group's
[ML-DSA example fixtures](https://github.com/cose-wg/draft-ietf-cose-dilithium/tree/1bd8f377f76173b3b6d67dbba3652fa30a6ef499/examples/jose/examples),
also published in [RFC 9964, Appendix A.1](https://www.rfc-editor.org/rfc/rfc9964.html#appendix-A.1).
The fixture contains only the public JWK parameters and the JWS; private key
material is intentionally omitted. The examples are JWS messages, not JWT claims,
so the tests exercise signature verification rather than JWT claim validation.
