import jwt, { JwtPayload, SignOptions, VerifyOptions } from 'jsonwebtoken';
import { config } from '../config';
import { keys } from '../config/keys';

export interface AccessTokenPayload {
  sub: string;          // user ID
  role: string;
  kyc: string;
  sid: string;          // session ID
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface TokenPair {
  accessToken: string;
  expiresIn: number;
}

export function signAccessToken(payload: {
  userId: string;
  role: string;
  kycStatus: string;
  sessionId: string;
}): TokenPair {
  const now = Math.floor(Date.now() / 1000);
  const expiresIn = config.jwt.accessTokenTTL;

  const tokenPayload: Omit<AccessTokenPayload, 'iat' | 'exp'> = {
    sub: payload.userId,
    role: payload.role,
    kyc: payload.kycStatus,
    sid: payload.sessionId,
    iss: config.jwt.issuer,
    aud: config.jwt.audience,
  };

  const signOptions: SignOptions = {
    algorithm: keys.algorithm,
    expiresIn,
    keyid: keys.keyId,
  };

  const accessToken = jwt.sign(tokenPayload, keys.privateKey, signOptions);

  return {
    accessToken,
    expiresIn,
  };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const verifyOptions: VerifyOptions = {
    algorithms: [keys.algorithm],
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
    complete: false,
  };

  const payload = jwt.verify(token, keys.publicKey, verifyOptions) as AccessTokenPayload;
  return payload;
}

export function decodeToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.decode(token, { complete: true });
    return decoded?.payload as JwtPayload || null;
  } catch {
    return null;
  }
}
