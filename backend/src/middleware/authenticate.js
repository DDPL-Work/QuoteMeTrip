/**
 * Authentication middleware (Phase 3).
 *
 * Verifies the Bearer access token and attaches the identity to the
 * request as `req.user = { id, role, tokenId }`. No database lookup
 * happens here — account status is enforced at login/refresh time,
 * keeping per-request overhead to a single JWT verification.
 *
 * Failures: 401 AUTH_UNAUTHORIZED (missing), AUTH_TOKEN_EXPIRED,
 * AUTH_TOKEN_INVALID (malformed, tampered, or wrong token type).
 */
import { AuthError } from '../utils/errors.js';
import { AUTH_ERROR_CODES } from '../modules/auth/auth.constants.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { initModels } from '../db/models/index.js';

function unauthorized(code, message) {
  return new AuthError(message, { statusCode: 401, code });
}

function defaultVerifySessionAndUser(decoded) {
  if (process.env.AUTH_ENFORCE_SESSION_CHECK === 'false') {
    return null;
  }
  const nodeEnv = (process.env.NODE_ENV || '').trim().toLowerCase();
  const isStrictEnv = nodeEnv === 'staging' || nodeEnv === 'production';
  if (!isStrictEnv && process.env.AUTH_ENFORCE_SESSION_CHECK !== 'true') {
    return null;
  }
  const models = initModels();
  if (!models?.sequelize) {
    return null;
  }
  return (async () => {
    const user = models.User
      ? await models.User.findByPk(decoded.sub, { attributes: ['id', 'status'] })
      : null;
    const session =
      models.AuthSession && decoded.jti
        ? await models.AuthSession.findOne({
            where: { tokenId: decoded.jti, userId: decoded.sub },
            attributes: ['id', 'revokedAt', 'expiresAt'],
          })
        : null;
    return { user, session };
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
        if (check.user && check.user.status && check.user.status !== 'active') {
          return next(unauthorized(AUTH_ERROR_CODES.UNAUTHORIZED, 'Account is suspended or inactive.'));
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
