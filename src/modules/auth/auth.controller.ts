import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';
import { getJWKS } from '../../config/keys';
import { config } from '../../config';
import { logger } from '../../utils/logger';
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} from './auth.validation';
import { ZodError } from 'zod';

// Helper to extract client info
function getClientInfo(req: Request) {
  const ipAddress = 
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown';
  
  const userAgent = req.headers['user-agent'] || 'unknown';
  const deviceId = req.headers['x-device-id'] as string | undefined;

  return { ipAddress, userAgent, deviceId };
}

// Helper to set refresh token cookie
function setRefreshTokenCookie(res: Response, token: string) {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: config.cookie.sameSite,
    domain: config.cookie.domain,
    maxAge: config.jwt.refreshTokenTTL * 1000,
    path: '/auth',
  });
}

// Helper to clear refresh token cookie
function clearRefreshTokenCookie(res: Response) {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: config.cookie.sameSite,
    domain: config.cookie.domain,
    path: '/auth',
  });
}

// Format validation errors
function formatValidationErrors(error: ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validatedData = registerSchema.parse(req.body);
    
    const result = await authService.register(
      validatedData.email,
      validatedData.password
    );

    res.status(201).json({
      success: true,
      message: 'Registration successful. Please check your email to verify your account.',
      data: {
        userId: result.user._id.toString(),
        email: result.user.email,
        emailVerified: result.user.emailVerified,
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: formatValidationErrors(error),
      });
      return;
    }

    if (error instanceof Error && error.message.includes('already exists')) {
      res.status(409).json({
        success: false,
        message: 'An account with this email already exists',
      });
      return;
    }

    next(error);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validatedData = loginSchema.parse(req.body);
    const { ipAddress, userAgent, deviceId } = getClientInfo(req);

    const result = await authService.login(
      validatedData.email,
      validatedData.password,
      ipAddress,
      userAgent,
      deviceId
    );

    if (!result) {
      res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
      return;
    }

    // Set refresh token as HTTP-only cookie
    setRefreshTokenCookie(res, result.session.refreshToken);

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        user: {
          id: result.user._id.toString(),
          email: result.user.email,
          role: result.user.role,
          kycStatus: result.user.kycStatus,
          emailVerified: result.user.emailVerified,
        },
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: formatValidationErrors(error),
      });
      return;
    }

    if (error instanceof Error && error.message === 'EMAIL_NOT_VERIFIED') {
      res.status(403).json({
        success: false,
        message: 'Please verify your email before logging in',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    next(error);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const refreshToken = req.cookies?.refreshToken;
    
    if (!refreshToken) {
      res.status(401).json({
        success: false,
        message: 'Refresh token not provided',
      });
      return;
    }

    const { ipAddress, userAgent } = getClientInfo(req);

    const result = await authService.refresh(refreshToken, ipAddress, userAgent);

    if (!result) {
      clearRefreshTokenCookie(res);
      res.status(401).json({
        success: false,
        message: 'Invalid or expired refresh token',
      });
      return;
    }

    // Set new refresh token cookie
    setRefreshTokenCookie(res, result.session.refreshToken);

    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (refreshToken) {
      await authService.logout(refreshToken);
    }

    clearRefreshTokenCookie(res);

    res.json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    next(error);
  }
}

export async function logoutAll(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // This endpoint requires authentication
    const userId = req.user?.sub;
    const sessionId = req.user?.sid;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
      return;
    }

    // Option to keep current session
    const keepCurrent = req.query['keepCurrent'] === 'true';

    const revokedCount = await authService.logoutAll(
      userId,
      keepCurrent ? sessionId : undefined
    );

    if (!keepCurrent) {
      clearRefreshTokenCookie(res);
    }

    res.json({
      success: true,
      message: `Logged out from ${revokedCount} device(s)`,
      data: {
        revokedSessions: revokedCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validatedData = verifyEmailSchema.parse(req.query);

    const user = await authService.verifyEmail(validatedData.token);

    if (!user) {
      res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token',
      });
      return;
    }

    res.json({
      success: true,
      message: 'Email verified successfully',
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: formatValidationErrors(error),
      });
      return;
    }

    next(error);
  }
}

export async function resendVerificationEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validatedData = resendVerificationSchema.parse(req.body);

    await authService.resendVerificationEmail(validatedData.email);

    // Always return success to prevent email enumeration
    res.json({
      success: true,
      message: 'If an account exists with this email, a verification link has been sent',
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: formatValidationErrors(error),
      });
      return;
    }

    next(error);
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validatedData = forgotPasswordSchema.parse(req.body);

    await authService.forgotPassword(validatedData.email);

    // Always return success to prevent email enumeration
    res.json({
      success: true,
      message: 'If an account exists with this email, a password reset link has been sent',
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: formatValidationErrors(error),
      });
      return;
    }

    next(error);
  }
}

export async function resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validatedData = resetPasswordSchema.parse(req.body);

    const success = await authService.resetPassword(
      validatedData.token,
      validatedData.password
    );

    if (!success) {
      res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token',
      });
      return;
    }

    res.json({
      success: true,
      message: 'Password reset successfully. Please login with your new password.',
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: formatValidationErrors(error),
      });
      return;
    }

    next(error);
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user?.sub;
    const sessionId = req.user?.sid;

    if (!userId || !sessionId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
      return;
    }

    const validatedData = changePasswordSchema.parse(req.body);

    const success = await authService.changePassword(
      userId,
      validatedData.currentPassword,
      validatedData.newPassword,
      sessionId
    );

    if (!success) {
      res.status(400).json({
        success: false,
        message: 'Current password is incorrect',
      });
      return;
    }

    res.json({
      success: true,
      message: 'Password changed successfully. Other sessions have been logged out.',
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: formatValidationErrors(error),
      });
      return;
    }

    next(error);
  }
}

export async function getJwks(_req: Request, res: Response): Promise<void> {
  const jwks = getJWKS();
  
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json(jwks);
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user?.sub;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
      return;
    }

    // Import userService here to avoid circular dependency
    const { userService } = await import('../users');
    const user = await userService.findById(userId);

    if (!user) {
      res.status(404).json({
        success: false,
        message: 'User not found',
      });
      return;
    }

    res.json({
      success: true,
      data: {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
        kycStatus: user.kycStatus,
        emailVerified: user.emailVerified,
        providers: user.providers.map((p) => p.provider),
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
}
