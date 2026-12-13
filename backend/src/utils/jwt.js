import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import AppError from './AppError.js';

export const AUTH_COOKIE_NAME = 'token';

const ensureJwtSecret = () => {
  if (!env.jwtSecret) {
    throw new AppError('JWT_SECRET environment variable is not configured.', 500);
  }
  return env.jwtSecret;
};

/**
 * Parses duration strings like '7d', '24h', '30m', '60s' into milliseconds.
 */
const parseDurationToMs = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value * 1000;
  }

  const match = String(value || '7d')
    .trim()
    .match(/^(\d+)([smhd])$/i);

  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return amount * multipliers[unit];
};

/**
 * Generates a signed JWT access token containing only the user's database ID.
 */
export const generateAccessToken = (userId) => {
  const secret = ensureJwtSecret();
  return jwt.sign({ id: userId }, secret, {
    expiresIn: env.jwtExpiresIn,
  });
};

/**
 * Verifies a JWT access token and returns its decoded payload.
 */
export const verifyAccessToken = (token) => {
  const secret = ensureJwtSecret();
  return jwt.verify(token, secret);
};

/**
 * Returns secure HTTP-only cookie options for JWT storage.
 */
export const getAuthCookieOptions = () => {
  const isProduction = env.nodeEnv === 'production' || process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: parseDurationToMs(env.jwtExpiresIn),
    path: '/',
  };
};

/**
 * Returns matching cookie options for clearing the auth cookie on logout.
 */
export const getClearCookieOptions = () => {
  const { maxAge: _maxAge, ...baseOptions } = getAuthCookieOptions();
  return baseOptions;
};
