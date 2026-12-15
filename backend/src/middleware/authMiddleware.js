import mongoose from 'mongoose';
import env from '../config/env.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { AUTH_COOKIE_NAME, verifyAccessToken } from '../utils/jwt.js';

export const getConfiguredAdminEmails = () => {
  const raw =
    process.env.ADMIN_EMAILS !== undefined
      ? process.env.ADMIN_EMAILS
      : process.env.ADMIN_NOTIFICATION_EMAIL !== undefined
      ? process.env.ADMIN_NOTIFICATION_EMAIL
      : env.adminEmails.join(',');

  return String(raw || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
};

export const isAdminUser = (user) => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return false;
  return getConfiguredAdminEmails().includes(email);
};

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

/**
 * Restricts route access to authorized administrators.
 * Must be placed after `protect`.
 */
export const requireAdmin = (req, _res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required. Please log in.', 401));
  }

  if (!isAdminUser(req.user)) {
    return next(new AppError('Administrator access required.', 403));
  }

  next();
};
