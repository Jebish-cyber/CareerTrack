import crypto from 'node:crypto';
import ExtensionToken from '../models/ExtensionToken.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { protect } from './authMiddleware.js';

export const EXTENSION_TOKEN_PREFIX = 'ct_ext_';

export const hashOpaqueToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken)).digest('hex');

const extractExtensionBearer = (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith(EXTENSION_TOKEN_PREFIX)) {
      return token;
    }
  }
  return null;
};

/**
 * Authenticates requests presenting a revocable scoped extension token (`ct_ext_...`).
 */
export const protectExtension = async (req, _res, next) => {
  const rawToken = extractExtensionBearer(req);
  if (!rawToken) {
    return next(new AppError('Extension authentication required.', 401));
  }

  const tokenHash = hashOpaqueToken(rawToken);
  const extToken = await ExtensionToken.findOne({
    tokenHash,
    revokedAt: null,
  });

  if (!extToken) {
    return next(new AppError('Invalid or revoked extension credential.', 401));
  }

  const requiredScope = req.method === 'GET' ? 'saved-jobs:read' : 'saved-jobs:write';
  if (!Array.isArray(extToken.scopes) || !extToken.scopes.includes(requiredScope)) {
    return next(new AppError('Extension credential lacks required scope.', 403));
  }

  const user = await User.findById(extToken.user);
  if (!user) {
    return next(new AppError('User associated with this credential no longer exists.', 401));
  }

  extToken.lastUsedAt = new Date();
  await extToken.save();

  req.user = user;
  req.extensionToken = extToken;
  return next();
};

/**
 * Allows either an authenticated web user (JWT cookie) or a scoped Chrome extension token.
 * Requests originating from chrome-extension:// must present an extension token (never cookies).
 */
export const protectUserOrExtension = async (req, res, next) => {
  const extBearer = extractExtensionBearer(req);
  if (extBearer) {
    return protectExtension(req, res, next);
  }

  const origin = req.headers.origin || '';
  if (origin.startsWith('chrome-extension://')) {
    return next(new AppError('Extension credential required for extension requests.', 401));
  }

  return protect(req, res, next);
};
