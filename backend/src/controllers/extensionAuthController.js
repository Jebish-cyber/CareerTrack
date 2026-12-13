import crypto from 'node:crypto';
import ExtensionPairingCode from '../models/ExtensionPairingCode.js';
import ExtensionToken from '../models/ExtensionToken.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import {
  EXTENSION_TOKEN_PREFIX,
  hashOpaqueToken,
} from '../middleware/extensionAuthMiddleware.js';

const PAIRING_TTL_MS = 5 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const generateReadablePairingCode = () => {
  const bytes = crypto.randomBytes(8);
  let raw = '';
  for (let i = 0; i < 8; i += 1) {
    raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `CT-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
};

const normalizePairingCode = (value = '') =>
  String(value).trim().toUpperCase().replace(/\s+/g, '');

/**
 * POST /api/extension/pair-code
 * Generates a short-lived, single-use pairing code for the currently authenticated web user.
 */
export const createPairingCode = async (req, res) => {
  const plainCode = generateReadablePairingCode();
  const codeHash = hashOpaqueToken(plainCode);
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);

  // Invalidate any previous unused codes for this user to keep pairing clean
  await ExtensionPairingCode.deleteMany({ user: req.user._id, usedAt: null });

  await ExtensionPairingCode.create({
    user: req.user._id,
    codeHash,
    expiresAt,
  });

  res.status(201).json({
    success: true,
    code: plainCode,
    expiresAt,
  });
};

/**
 * POST /api/extension/pair
 * Exchanges a one-time pairing code for a revocable, scoped extension token.
 */
export const exchangePairingCode = async (req, res, next) => {
  const { code, deviceName } = req.body;
  const normalizedCode = normalizePairingCode(code);
  const codeHash = hashOpaqueToken(normalizedCode);

  const pairingRecord = await ExtensionPairingCode.findOneAndUpdate(
    {
      codeHash,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (!pairingRecord) {
    return next(new AppError('Invalid or expired pairing code.', 401));
  }

  const user = await User.findById(pairingRecord.user);
  if (!user) {
    return next(new AppError('User associated with this pairing code no longer exists.', 401));
  }

  const rawToken = `${EXTENSION_TOKEN_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashOpaqueToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 14);

  const extToken = await ExtensionToken.create({
    user: user._id,
    name: deviceName || 'Chrome Extension',
    tokenHash,
    tokenPrefix,
    scopes: ['saved-jobs:read', 'saved-jobs:write'],
    lastUsedAt: new Date(),
  });

  res.status(201).json({
    success: true,
    message: 'Extension connected successfully.',
    token: rawToken,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
    },
    device: extToken.toJSON(),
  });
};

/**
 * GET /api/extension/status
 * Verifies the current extension token and returns connected user & device details.
 */
export const getExtensionStatus = (req, res) => {
  res.status(200).json({
    success: true,
    connected: true,
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
    },
    device: req.extensionToken.toJSON(),
  });
};

/**
 * POST /api/extension/disconnect
 * Revokes the current extension token from the extension itself.
 */
export const disconnectExtension = async (req, res) => {
  req.extensionToken.revokedAt = new Date();
  await req.extensionToken.save();

  res.status(200).json({
    success: true,
    message: 'Extension disconnected successfully.',
  });
};

/**
 * GET /api/extension/tokens
 * Lists active connected extension credentials for the authenticated web user.
 */
export const listExtensionTokens = async (req, res) => {
  const tokens = await ExtensionToken.find({
    user: req.user._id,
    revokedAt: null,
  }).sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    tokens,
  });
};

/**
 * DELETE /api/extension/tokens/:id
 * Revokes a connected extension credential belonging to the authenticated web user.
 */
export const revokeExtensionToken = async (req, res, next) => {
  const token = await ExtensionToken.findOneAndUpdate(
    {
      _id: req.params.id,
      user: req.user._id,
      revokedAt: null,
    },
    { $set: { revokedAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (!token) {
    return next(new AppError('Connected extension session not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Extension access revoked.',
  });
};
