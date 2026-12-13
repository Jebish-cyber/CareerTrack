import crypto from 'node:crypto';
import env from '../config/env.js';
import AppError from './AppError.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

const resolveEncryptionKey = () => {
  const configured = (
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY ||
    env.gmailTokenEncryptionKey ||
    ''
  ).trim();

  if (configured) {
    if (/^[0-9a-f]{64}$/i.test(configured)) {
      return Buffer.from(configured, 'hex');
    }
    const base64Buf = Buffer.from(configured, 'base64');
    if (base64Buf.length === 32) {
      return base64Buf;
    }
    return crypto.createHash('sha256').update(configured).digest();
  }

  // Allow non-production fallback derived from JWT_SECRET only during local dev/testing
  const isProduction = env.nodeEnv === 'production' || process.env.NODE_ENV === 'production';
  const jwtFallback = (process.env.JWT_SECRET || env.jwtSecret || '').trim();
  if (!isProduction && jwtFallback) {
    return crypto.createHash('sha256').update(`gmail-token:${jwtFallback}`).digest();
  }

  throw new AppError(
    'GMAIL_TOKEN_ENCRYPTION_KEY environment variable is not configured.',
    500
  );
};

/**
 * Encrypts a sensitive OAuth token using AES-256-GCM.
 */
export const encryptToken = (plaintext) => {
  if (!plaintext) return '';
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypts an AES-256-GCM encrypted OAuth token.
 */
export const decryptToken = (ciphertext) => {
  if (!ciphertext) return '';
  const parts = String(ciphertext).split(':');
  if (parts.length !== 3) {
    throw new AppError('Stored Gmail credential is invalid or corrupted.', 500);
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = resolveEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
};
