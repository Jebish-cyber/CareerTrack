import User from '../models/User.js';
import { isAdminUser } from '../middleware/authMiddleware.js';
import AppError from '../utils/AppError.js';
import {
  AUTH_COOKIE_NAME,
  generateAccessToken,
  getAuthCookieOptions,
  getClearCookieOptions,
} from '../utils/jwt.js';

const formatUserResponse = (user) => {
  const admin = isAdminUser(user);
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: admin ? 'admin' : user.role || 'user',
    isAdmin: admin,
    createdAt: user.createdAt,
  };
};

const sendAuthResponse = (res, user, statusCode, message) => {
  const token = generateAccessToken(user._id);

  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  res.status(statusCode).json({
    success: true,
    message,
    token,
    user: formatUserResponse(user),
  });
};

/**
 * POST /api/auth/register
 * Registers a new user, hashes password via User model hook, and sets auth cookie.
 */
export const register = async (req, res, next) => {
  const { name, email, password } = req.body;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return next(new AppError('An account with this email already exists.', 409));
  }

  const user = await User.create({ name, email, password });

  sendAuthResponse(res, user, 201, 'User registered successfully');
};

/**
 * POST /api/auth/login
 * Authenticates user credentials and issues a JWT in a secure HTTP-only cookie.
 */
export const login = async (req, res, next) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    return next(new AppError('Invalid email or password.', 401));
  }

  sendAuthResponse(res, user, 200, 'Logged in successfully');
};

/**
 * POST /api/auth/logout
 * Clears the HTTP-only authentication cookie.
 */
export const logout = (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions());

  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
};

/**
 * GET /api/auth/me
 * Protected route returning the currently authenticated user profile.
 */
export const getMe = (req, res) => {
  res.status(200).json({
    success: true,
    user: formatUserResponse(req.user),
  });
};

/**
 * PUT /api/auth/profile
 * Updates the currently authenticated user's name and email.
 */
export const updateProfile = async (req, res, next) => {
  const { name, email } = req.body;

  const existingUser = await User.findOne({
    email,
    _id: { $ne: req.user._id },
  });
  if (existingUser) {
    return next(new AppError('An account with this email already exists.', 409));
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { name, email } },
    { returnDocument: 'after', runValidators: true }
  );

  if (!updatedUser) {
    return next(new AppError('User not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    user: formatUserResponse(updatedUser),
  });
};
