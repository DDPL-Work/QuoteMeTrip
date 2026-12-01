/**
 * Authentication routes (Phase 3).
 *
 *   POST /auth/register/traveller   Traveller registration (auto-login)
 *   POST /auth/register/agency      Agency registration (auto-login)
 *   POST /auth/login                Email + password login
 *   POST /auth/google               Traveller Google login
 *   POST /auth/refresh              Rotate refresh session
 *   POST /auth/logout               Revoke current refresh session
 *   POST /auth/logout-all           Revoke all sessions (authenticated)
 *   GET  /auth/me                   Current identity (authenticated)
 *
 * There is intentionally NO public admin registration endpoint.
 */
import { Router } from 'express';
import * as controller from './auth.controller.js';
import { authenticate, optionalAuthenticate } from '../../middleware/authenticate.js';
import {
  createAuthRateLimiter,
  createPasswordResetRateLimiter,
  createEmailVerificationRateLimiter,
  createRegistrationRateLimiter,
} from '../../middleware/rateLimiter.js';

const router = Router();

// Stricter limits on credential and token endpoints (configurable).
const sensitiveLimiter = createAuthRateLimiter();
const registrationLimiter = createRegistrationRateLimiter();
const passwordResetLimiter = createPasswordResetRateLimiter();
const emailVerificationLimiter = createEmailVerificationRateLimiter();

router.post('/register/traveller', registrationLimiter, controller.registerTraveller);
router.post('/register/agency', registrationLimiter, controller.registerAgency);
router.post('/login', sensitiveLimiter, controller.login);
router.post('/google', sensitiveLimiter, controller.googleLogin);
router.post('/refresh', sensitiveLimiter, controller.refresh);
router.post('/logout', controller.logout);
router.post('/logout-all', authenticate, controller.logoutAll);
router.get('/me', authenticate, controller.me);
router.post('/change-password', authenticate, sensitiveLimiter, controller.changePassword);
router.patch('/profile', authenticate, controller.updateProfile);
router.put('/profile', authenticate, controller.updateProfile);

// Password recovery flow (email OTP)
router.post('/forgot-password', passwordResetLimiter, controller.forgotPassword);
router.post('/verify-reset-otp', passwordResetLimiter, controller.verifyResetOtp);
router.post('/reset-password', passwordResetLimiter, controller.resetPassword);

// Email verification flow (Traveller & Agency registration OTP)
router.post(
  '/send-verification-otp',
  emailVerificationLimiter,
  optionalAuthenticate,
  controller.sendVerificationOtp,
);
router.post(
  '/verify-email',
  emailVerificationLimiter,
  optionalAuthenticate,
  controller.verifyEmail,
);
router.post(
  '/resend-verification',
  emailVerificationLimiter,
  optionalAuthenticate,
  controller.resendVerification,
);

export default router;
