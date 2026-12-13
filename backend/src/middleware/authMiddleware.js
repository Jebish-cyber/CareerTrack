import mongoose from 'mongoose';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { AUTH_COOKIE_NAME, verifyAccessToken } from '../utils/jwt.js';

/**
 * Extracts JWT from HTTP-only cookie or Authorization Bearer header.
 */
const extractToken = (req) => {
  if (req.cookies?.[AUTH_COOKIE_NAME]) {
    return req.cookies[AUTH_COOKIE_NAME];
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  return null;
};

/**
 * Protects private routes by verifying JWT and attaching the authenticated user.
 * Never trusts client-supplied user IDs.
 */
export const protect = async (req, _res, next) => {
  const token = extractToken(req);

  if (!token) {
    return next(new AppError('Authentication required. Please log in.', 401));
  }

  const decoded = verifyAccessToken(token);
  if (!decoded?.id || !mongoose.Types.ObjectId.isValid(decoded.id)) {
    return next(new AppError('Invalid authentication token.', 401));
  }

  const user = await User.findById(decoded.id);

  if (!user) {
    return next(
      new AppError('User associated with this token no longer exists.', 401)
    );
  }

  req.user = user;
  next();
};
