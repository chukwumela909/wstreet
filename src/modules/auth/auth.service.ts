import { userService, IUserDocument } from '../users';
import { sessionService, SessionWithToken } from '../sessions';
import { signAccessToken, TokenPair } from '../../utils/jwt';
import { verifyPassword } from '../../utils/password';
import { sendVerificationEmail, sendPasswordResetEmail } from '../../utils/email';
import { logger } from '../../utils/logger';

export interface AuthResult {
  user: IUserDocument;
  accessToken: string;
  expiresIn: number;
  session: SessionWithToken;
}

export interface RegisterResult {
  user: IUserDocument;
  verificationEmailSent: boolean;
}

class AuthService {
  async register(
    email: string,
    password: string
  ): Promise<RegisterResult> {
    // Create user with verification token
    const { user, verificationToken } = await userService.create({
      email,
      password,
    });

    // Send verification email
    let verificationEmailSent = false;
    if (verificationToken) {
      verificationEmailSent = await sendVerificationEmail(email, verificationToken);
    }

    logger.info({ userId: user._id.toString(), email }, 'User registered');

    return { user, verificationEmailSent };
  }

  async login(
    email: string,
    password: string,
    ipAddress: string,
    userAgent: string,
    deviceId?: string
  ): Promise<AuthResult | null> {
    // Find user with password hash
    const user = await userService.findByEmailWithSecrets(email);
    if (!user) {
      logger.warn({ email }, 'Login attempt for non-existent user');
      return null;
    }

    // Verify password
    if (!user.passwordHash) {
      logger.warn({ userId: user._id.toString() }, 'Login attempt without password (OAuth user)');
      return null;
    }

    const isValidPassword = await verifyPassword(password, user.passwordHash);
    if (!isValidPassword) {
      logger.warn({ userId: user._id.toString() }, 'Invalid password attempt');
      return null;
    }

    // Check if email is verified
    if (!user.emailVerified) {
      logger.warn({ userId: user._id.toString() }, 'Login attempt with unverified email');
      throw new Error('EMAIL_NOT_VERIFIED');
    }

    // Create session
    const session = await sessionService.create({
      userId: user._id.toString(),
      ipAddress,
      userAgent,
      deviceId,
    });

    // Issue access token
    const tokenPair = signAccessToken({
      userId: user._id.toString(),
      role: user.role,
      kycStatus: user.kycStatus,
      sessionId: session.session._id.toString(),
    });

    logger.info({ userId: user._id.toString(), sessionId: session.session._id.toString() }, 'User logged in');

    return {
      user,
      accessToken: tokenPair.accessToken,
      expiresIn: tokenPair.expiresIn,
      session,
    };
  }

  async refresh(
    refreshToken: string,
    ipAddress: string,
    userAgent: string
  ): Promise<{ user: IUserDocument; accessToken: string; expiresIn: number; session: SessionWithToken } | null> {
    // Find session by refresh token
    const oldSession = await sessionService.findByRefreshToken(refreshToken);
    if (!oldSession) {
      logger.warn('Refresh attempt with invalid token');
      return null;
    }

    // Rotate session (revoke old, create new)
    const newSession = await sessionService.rotate(
      oldSession._id.toString(),
      ipAddress,
      userAgent
    );
    if (!newSession) {
      logger.warn({ sessionId: oldSession._id.toString() }, 'Failed to rotate session');
      return null;
    }

    // Get user
    const user = await userService.findById(oldSession.userId.toString());
    if (!user) {
      logger.error({ userId: oldSession.userId.toString() }, 'User not found during refresh');
      await sessionService.revoke(newSession.session._id.toString());
      return null;
    }

    // Issue new access token
    const tokenPair = signAccessToken({
      userId: user._id.toString(),
      role: user.role,
      kycStatus: user.kycStatus,
      sessionId: newSession.session._id.toString(),
    });

    logger.info({ userId: user._id.toString(), sessionId: newSession.session._id.toString() }, 'Token refreshed');

    return {
      user,
      accessToken: tokenPair.accessToken,
      expiresIn: tokenPair.expiresIn,
      session: newSession,
    };
  }

  async logout(refreshToken: string): Promise<boolean> {
    const revoked = await sessionService.revokeByRefreshToken(refreshToken);
    if (revoked) {
      logger.info('User logged out');
    }
    return revoked;
  }

  async logoutAll(userId: string, currentSessionId?: string): Promise<number> {
    let revokedCount: number;
    
    if (currentSessionId) {
      // Keep current session, revoke all others
      revokedCount = await sessionService.revokeAllForUserExcept(userId, currentSessionId);
    } else {
      // Revoke all sessions
      revokedCount = await sessionService.revokeAllForUser(userId);
    }

    logger.info({ userId, revokedCount }, 'User logged out from all devices');
    return revokedCount;
  }

  async verifyEmail(token: string): Promise<IUserDocument | null> {
    const user = await userService.verifyEmail(token);
    if (user) {
      logger.info({ userId: user._id.toString() }, 'Email verified');
    }
    return user;
  }

  async resendVerificationEmail(email: string): Promise<boolean> {
    const user = await userService.findByEmail(email);
    if (!user) {
      // Don't reveal if user exists
      return true;
    }

    if (user.emailVerified) {
      // Email already verified
      return true;
    }

    const token = await userService.generateNewVerificationToken(user._id.toString());
    if (!token) {
      return false;
    }

    const sent = await sendVerificationEmail(email, token);
    if (sent) {
      logger.info({ userId: user._id.toString() }, 'Verification email resent');
    }
    return sent;
  }

  async forgotPassword(email: string): Promise<boolean> {
    const token = await userService.generatePasswordResetToken(email);
    if (!token) {
      // Don't reveal if user exists
      return true;
    }

    const sent = await sendPasswordResetEmail(email, token);
    if (sent) {
      logger.info({ email }, 'Password reset email sent');
    }
    return sent;
  }

  async resetPassword(token: string, newPassword: string): Promise<boolean> {
    const user = await userService.findByPasswordResetToken(token);
    if (!user) {
      return false;
    }

    const success = await userService.resetPassword(token, newPassword);
    if (success) {
      // Revoke all sessions for security
      await sessionService.revokeAllForUser(user._id.toString());
      logger.info({ userId: user._id.toString() }, 'Password reset and all sessions revoked');
    }
    return success;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentSessionId: string
  ): Promise<boolean> {
    const user = await userService.findByEmailWithSecrets(
      (await userService.findById(userId))?.email || ''
    );
    if (!user || !user.passwordHash) {
      return false;
    }

    const isValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValid) {
      return false;
    }

    const success = await userService.updatePassword(userId, newPassword);
    if (success) {
      // Revoke all other sessions
      await sessionService.revokeAllForUserExcept(userId, currentSessionId);
      logger.info({ userId }, 'Password changed and other sessions revoked');
    }
    return success;
  }
}

export const authService = new AuthService();
