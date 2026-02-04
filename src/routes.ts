import { Router } from 'express';
import * as authController from './modules/auth/auth.controller';
import { authenticate } from './middlewares/authenticate';
import { strictRateLimiter, passwordRateLimiter } from './middlewares/rateLimiter';

const router = Router();

// ============================================
// Public Auth Routes
// ============================================

// Registration
router.post('/auth/register', strictRateLimiter, authController.register);

// Login
router.post('/auth/login', strictRateLimiter, authController.login);

// Token refresh
router.post('/auth/refresh', authController.refresh);

// Logout (single session)
router.post('/auth/logout', authController.logout);

// Email verification
router.get('/auth/verify-email', authController.verifyEmail);

// Resend verification email
router.post('/auth/resend-verification', strictRateLimiter, authController.resendVerificationEmail);

// Forgot password
router.post('/auth/forgot-password', passwordRateLimiter, authController.forgotPassword);

// Reset password
router.post('/auth/reset-password', passwordRateLimiter, authController.resetPassword);

// JWKS endpoint for downstream services
router.get('/auth/.well-known/jwks.json', authController.getJwks);

// ============================================
// Protected Auth Routes (require authentication)
// ============================================

// Logout from all devices
router.post('/auth/logout-all', authenticate, authController.logoutAll);

// Change password
router.post('/auth/change-password', authenticate, passwordRateLimiter, authController.changePassword);

// Get current user
router.get('/auth/me', authenticate, authController.me);

// ============================================
// Health Check
// ============================================

router.get('/health', (req, res) => {
  res.json({
    success: true,
    service: 'auth-service',
    timestamp: new Date().toISOString(),
  });
});

export default router;
