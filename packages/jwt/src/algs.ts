export const algToHash: Record<string, string> = {
  RS256: 'SHA-256',
  RS384: 'SHA-384',
  RS512: 'SHA-512'
};

export const mlDsaAlgs: string[] = ['ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87'];

export const algs: string[] = [...Object.keys(algToHash), ...mlDsaAlgs];
