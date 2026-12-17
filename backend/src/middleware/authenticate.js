/**
 * Authentication middleware (Phase 3).
 *
 * Verifies the Bearer access token and attaches the identity to the
 * request as `req.user = { id, role, tokenId }`.
 *
 * Strict-environment session validation:
 * - In `production` and `staging`, always verifies the active `User`
 *   record (`status === 'active'`) and the `AuthSession` record by
 *   primary key (`decoded.sid`, owned by `decoded.sub`, unrevoked,
 *   unexpired), failing closed if models or session are unavailable.
 * - In local/test environments, enforces database session validation
 *   when `AUTH_ENFORCE_SESSION_CHECK === 'true'`.
 *
 * Failures: 401 AUTH_UNAUTHORIZED (missing/inactive user),
 * AUTH_TOKEN_EXPIRED, AUTH_TOKEN_INVALID (malformed, tampered, wrong
 * token type, missing/invalid/revoked/expired session).
 */
import { AuthError } from '../utils/errors.js';
import { AUTH_ERROR_CODES } from '../modules/auth/auth.constants.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { initModels } from '../db/models/index.js';

function unauthorized(code, message) {
  return new AuthError(message, { statusCode: 401, code });
}

function defaultVerifySessionAndUser(decoded) {
  const nodeEnv = (process.env.NODE_ENV || '').trim().toLowerCase();
  const isStrictEnv = nodeEnv === 'staging' || nodeEnv === 'production';

  // Production and staging always enforce session validation.
  // Local/test environments enforce it only when explicitly enabled.
  if (!isStrictEnv && process.env.AUTH_ENFORCE_SESSION_CHECK !== 'true') {
    return null;
  }

  const models = initModels();
  if (!models?.sequelize || !models.User || !models.AuthSession) {
    throw new Error('Authentication session validation is unavailable.');
  }

  return (async () => {
    const user = await models.User.findByPk(decoded.sub, {
      attributes: ['id', 'status'],
    });

    const session = decoded.sid
      ? await models.AuthSession.findByPk(decoded.sid, {
          attributes: ['id', 'userId', 'revokedAt', 'expiresAt'],
        })
      : null;

    const validSession =
      session && String(session.userId) === String(decoded.sub) ? session : null;

    return {
      user,
      session: validSession,
      userRequired: true,
      sessionRequired: true,
    };
  })();
}

export function createAuthenticateMiddleware({ verifySessionAndUser = defaultVerifySessionAndUser } = {}) {
  return function authenticateMiddleware(req, _res, next) {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');

    if (!token || !scheme || scheme.toLowerCase() !== 'bearer') {
      return next(unauthorized(AUTH_ERROR_CODES.UNAUTHORIZED, 'Authentication required.'));
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch (err) {
      if (err && err.name === 'TokenExpiredError') {
        return next(unauthorized(AUTH_ERROR_CODES.TOKEN_EXPIRED, 'Access token has expired.'));
      }
      return next(unauthorized(AUTH_ERROR_CODES.TOKEN_INVALID, 'Invalid access token.'));
    }

    const applyCheck = (check) => {
      if (check) {
        if (check.userRequired && !check.user) {
          return next(unauthorized(AUTH_ERROR_CODES.UNAUTHORIZED, 'User account not found.'));
        }
        if (check.user && check.user.status && check.user.status !== 'active') {
          return next(unauthorized(AUTH_ERROR_CODES.UNAUTHORIZED, 'Account is suspended or inactive.'));
        }
        if (check.sessionRequired && !check.session) {
          return next(unauthorized(AUTH_ERROR_CODES.TOKEN_INVALID, 'Valid session is required.'));
        }
        if (check.session && (check.session.revokedAt || new Date(check.session.expiresAt) <= new Date())) {
          return next(unauthorized(AUTH_ERROR_CODES.TOKEN_INVALID, 'Session has been revoked or expired.'));
        }
      }
      req.user = { id: decoded.sub, role: decoded.role, tokenId: decoded.jti };
      return next();
    };

    try {
      const checkOrPromise = verifySessionAndUser(decoded);
      if (checkOrPromise && typeof checkOrPromise.then === 'function') {
        return checkOrPromise.then(applyCheck, next);
      }
      return applyCheck(checkOrPromise);
    } catch (err) {
      return next(err);
    }
  };
}

export const authenticate = createAuthenticateMiddleware();

export function optionalAuthenticate(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');

  if (!token || scheme.toLowerCase() !== 'bearer') {
    req.user = null;
    return next();
  }

  try {
    const decoded = verifyAccessToken(token);
    req.user = { id: decoded.sub, role: decoded.role, tokenId: decoded.jti };
  } catch {
    req.user = null;
  }
  return next();
}
