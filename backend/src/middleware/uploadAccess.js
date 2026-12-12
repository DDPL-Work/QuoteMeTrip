/**
 * Access-Controlled Upload Retrieval Middleware (F-03 Security Hardening).
 *
 * Replaces raw `express.static('/uploads')` so that:
 * 1. Path traversal, null bytes, and dotfiles (e.g. `.gitkeep`) are strictly blocked.
 * 2. Private documents (registered in `AgencyDocument`) require authentication and
 *    ownership/admin authorization (admin or owning agency user only).
 * 3. Public media assets (travel-guide images, avatars, covers) continue to load
 *    with `X-Content-Type-Options: nosniff`.
 */
import path from 'node:path';
import { existsSync, statSync } from 'node:fs';
import { verifyAccessToken } from '../utils/jwt.js';
import { initModels } from '../db/models/index.js';

const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.svg',
  '.js',
  '.mjs',
  '.cjs',
  '.php',
  '.sh',
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
]);

async function defaultFindPrivateDocument(relativeUploadPath) {
  const models = initModels();
  const normalizedNoSlash = relativeUploadPath.replace(/^\/+/, '');
  if (models?.AgencyDocument) {
    const doc = await models.AgencyDocument.findOne({
      where: { filePath: [relativeUploadPath, normalizedNoSlash] },
      include: [
        {
          model: models.AgencyProfile,
          as: 'agency',
          attributes: ['id', 'userId'],
        },
      ],
    });
    if (doc) {
      return {
        id: doc.id,
        ownerUserId: doc.agency?.userId ?? null,
      };
    }
  }
  if (models?.Attachment) {
    const att = await models.Attachment.findOne({
      where: { fileUrl: [relativeUploadPath, normalizedNoSlash] },
    });
    if (att) {
      return {
        id: att.id,
        ownerUserId: att.uploadedByUserId ?? null,
      };
    }
  }
  return null;
}

export function createUploadAccessHandler({
  uploadsDir,
  findPrivateDocument = defaultFindPrivateDocument,
} = {}) {
  const resolvedRoot = path.resolve(uploadsDir);

  return async function handleUploadRequest(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(405).json({
        success: false,
        error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
      });
    }

    // Extract single filename segment (no subdirectories or traversal)
    const rawParam = (req.path || '').replace(/^\/+/, '');
    let decodedName;
    try {
      decodedName = decodeURIComponent(rawParam);
    } catch {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_PATH', message: 'Malformed file path.' },
      });
    }

    if (
      !decodedName ||
      decodedName.includes('\0') ||
      decodedName.includes('/') ||
      decodedName.includes('\\') ||
      decodedName.includes('..') ||
      decodedName.startsWith('.')
    ) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN_PATH', message: 'Access denied.' },
      });
    }

    const ext = path.extname(decodedName).toLowerCase();
    if (BLOCKED_UPLOAD_EXTENSIONS.has(ext)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN_FILE_TYPE', message: 'File type cannot be served directly.' },
      });
    }

    const fullPath = path.resolve(resolvedRoot, decodedName);
    if (!fullPath.startsWith(resolvedRoot + path.sep)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN_PATH', message: 'Path traversal attempt detected.' },
      });
    }

    const relativeUploadPath = `/uploads/${decodedName}`;

    try {
      const privateDoc = await findPrivateDocument(relativeUploadPath);
      if (privateDoc) {
        const header = req.get('authorization') || '';
        const [scheme, token] = header.split(' ');
        if (!token || !scheme || scheme.toLowerCase() !== 'bearer') {
          return res.status(401).json({
            success: false,
            error: {
              code: 'AUTH_UNAUTHORIZED',
              message: 'Authentication required to access private documents.',
            },
          });
        }

        let decoded;
        try {
          decoded = verifyAccessToken(token);
        } catch {
          return res.status(401).json({
            success: false,
            error: { code: 'AUTH_TOKEN_INVALID', message: 'Invalid or expired access token.' },
          });
        }

        const isAdmin = decoded.role === 'admin';
        const isAgencyOwner =
          decoded.role === 'agency' &&
          privateDoc.ownerUserId !== null &&
          Number(decoded.sub) === Number(privateDoc.ownerUserId);
        const isUploader =
          privateDoc.ownerUserId !== null &&
          Number(decoded.sub) === Number(privateDoc.ownerUserId);

        if (!isAdmin && !isAgencyOwner && !isUploader) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'AUTH_FORBIDDEN',
              message: 'You do not have permission to access this private document.',
            },
          });
        }
      }
    } catch (err) {
      return next(err);
    }

    if (!existsSync(fullPath) || !statSync(fullPath).isFile()) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'File not found.' },
      });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(fullPath, { dotfiles: 'deny' });
  };
}
