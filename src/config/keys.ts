import crypto from 'crypto';
import { config } from './index';

// Parse the public key to extract key ID (kid)
function getKeyId(publicKey: string): string {
  const hash = crypto.createHash('sha256').update(publicKey).digest('hex');
  return hash.substring(0, 16);
}

export const keys = {
  privateKey: config.jwt.privateKey,
  publicKey: config.jwt.publicKey,
  keyId: getKeyId(config.jwt.publicKey),
  algorithm: 'RS256' as const,
};

// JWKS key type
interface JWKSKey {
  kty?: string;
  n?: string;
  e?: string;
  kid: string;
  use: string;
  alg: string;
  [key: string]: unknown;
}

// Generate JWKS format for public key distribution
export function getJWKS(): { keys: JWKSKey[] } {
  const publicKeyObject = crypto.createPublicKey(keys.publicKey);
  const jwk = publicKeyObject.export({ format: 'jwk' });
  
  return {
    keys: [
      {
        ...jwk,
        kid: keys.keyId,
        use: 'sig',
        alg: keys.algorithm,
      },
    ],
  };
}
