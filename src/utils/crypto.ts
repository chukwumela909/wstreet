import crypto from 'crypto';

// Generate a cryptographically secure random token
export function generateSecureToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

// Hash a token for storage (using SHA-256)
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Constant-time comparison to prevent timing attacks
export function secureCompare(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// Generate email verification token
export function generateEmailVerificationToken(): string {
  return generateSecureToken(32);
}

// Generate device ID if not provided
export function generateDeviceId(): string {
  return generateSecureToken(16);
}
