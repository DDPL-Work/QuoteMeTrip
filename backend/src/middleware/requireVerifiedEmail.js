/**
 * Email verification enforcement middleware.
 *
 * Verifies that the authenticated user has verified their email address
 * in the authoritative database record before accessing sensitive business
 * operations (e.g. creating travel requests, submitting quotations, sending messages).
 *
 * Rejects unverified accounts with HTTP 403 and `AUTH_EMAIL_NOT_VERIFIED`.
 * Administrators bypass this check.
 */
import { AuthError } from '../utils/errors.js';
import { AUTH_ERROR_CODES } from '../modules/auth/auth.constants.js';
import { initModels } from '../db/models/index.js';

export async function requireVerifiedEmail(req, _res, next) {
  if (!req.user) {
    return next(
      new AuthError('Authentication required.', {
        statusCode: 401,
        code: AUTH_ERROR_CODES.UNAUTHORIZED,
      }),
    );
  }

  // Administrators bypass user email verification checks
  if (req.user.role === 'admin') {
    return next();
  }

  try {
    let isVerified = false;

    // Unit test injection hook: allows tests to supply authoritative state directly
    if (req.testUser) {
      if (req.testUser.status && req.testUser.status !== 'active') {
        return next(
          new AuthError('Account is inactive or not found.', {
            statusCode: 403,
            code: AUTH_ERROR_CODES.ACCOUNT_INACTIVE,
          }),
        );
      }
      isVerified = Boolean(req.testUser.isEmailVerified);
    } else {
      const registry = initModels();
      const user = await registry.User.findByPk(req.user.id, {
        attributes: ['id', 'status', 'isEmailVerified', 'role'],
      });

      if (!user || user.status !== 'active') {
        return next(
          new AuthError('Account is inactive or not found.', {
            statusCode: 403,
            code: AUTH_ERROR_CODES.ACCOUNT_INACTIVE,
          }),
        );
      }

      isVerified = Boolean(user.isEmailVerified);
    }

    if (!isVerified) {
      return next(
        new AuthError('Please verify your email address to access this feature.', {
          statusCode: 403,
          code: AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED,
          details: { isEmailVerified: false },
        }),
      );
    }

    req.user.isEmailVerified = true;
    return next();
  } catch (err) {
    return next(err);
  }
}

