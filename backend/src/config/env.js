import dotenv from 'dotenv';

dotenv.config();

const rawClientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
const clientOrigins = rawClientUrl
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const chromeExtensionIds = (process.env.CHROME_EXTENSION_IDS || '')
  .split(',')
  .map((id) => id.trim().toLowerCase())
  .filter((id) => /^[a-p]{32}$/.test(id));
const adminNotificationEmail = (
  process.env.ADMIN_NOTIFICATION_EMAIL || 'jebishj76@gmail.com'
)
  .trim()
  .toLowerCase();
const adminEmails = (process.env.ADMIN_EMAILS || adminNotificationEmail)
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || '',
  mongoTestUri: process.env.MONGO_TEST_URI || '',
  clientUrl: clientOrigins[0] || 'http://localhost:5173',
  clientOrigins,
  chromeExtensionIds,
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX) || 25,
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri:
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5000/api/gmail/callback',
  gmailTokenEncryptionKey: process.env.GMAIL_TOKEN_ENCRYPTION_KEY || '',
  adminNotificationEmail,
  adminEmails,
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpSecure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailFrom: process.env.EMAIL_FROM || process.env.SMTP_USER || '',
  gmailAccessRequestRateLimitWindowMs:
    Number(process.env.GMAIL_ACCESS_REQUEST_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  gmailAccessRequestRateLimitMax: Number(process.env.GMAIL_ACCESS_REQUEST_RATE_LIMIT_MAX) || 10,
  automationTickMs: Number(process.env.AUTOMATION_TICK_MS) || 60_000,
  automationSchedulerEnabled: process.env.AUTOMATION_SCHEDULER_ENABLED !== 'false',
};

const PLACEHOLDER_VALUES = new Set([
  'your_jwt_secret_here',
  'your_google_oauth_client_id_here',
  'your_google_oauth_client_secret_here',
  'replace_with_64_hex_char_encryption_key',
]);

/**
 * Validates required environment variables before starting the server in production mode.
 */
export const validateProductionEnv = () => {
  const activeNodeEnv = process.env.NODE_ENV || env.nodeEnv;
  if (activeNodeEnv !== 'production') {
    return;
  }

  const errors = [];
  const readEnv = (key, fallback) =>
    (Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : fallback) || '';

  const mongoUri = readEnv('MONGO_URI', env.mongoUri).trim();
  const jwtSecret = readEnv('JWT_SECRET', env.jwtSecret).trim();
  const encKey = readEnv('GMAIL_TOKEN_ENCRYPTION_KEY', env.gmailTokenEncryptionKey).trim();
  const clientUrl = readEnv('CLIENT_URL', env.clientUrl).trim();

  if (!mongoUri || !/^mongodb(\+srv)?:\/\//i.test(mongoUri) || mongoUri.includes('<username>')) {
    errors.push('MONGO_URI must be configured with a valid production MongoDB Atlas URI.');
  }

  if (!jwtSecret || jwtSecret.length < 32 || PLACEHOLDER_VALUES.has(jwtSecret)) {
    errors.push('JWT_SECRET must be set to a strong secret of at least 32 characters in production.');
  }

  if (!encKey || encKey.length < 32 || PLACEHOLDER_VALUES.has(encKey)) {
    errors.push(
      'GMAIL_TOKEN_ENCRYPTION_KEY must be set to a strong 64-hex-character key in production.'
    );
  }

  if (!clientUrl || /localhost|127\.0\.0\.1/i.test(clientUrl)) {
    errors.push('CLIENT_URL must be configured to your production HTTPS frontend origin.');
  }

  const googleId = readEnv('GOOGLE_CLIENT_ID', env.googleClientId).trim();
  const googleSecret = readEnv('GOOGLE_CLIENT_SECRET', env.googleClientSecret).trim();
  const googleRedirect = readEnv('GOOGLE_REDIRECT_URI', env.googleRedirectUri).trim();

  if (googleId || googleSecret) {
    if (!googleId || PLACEHOLDER_VALUES.has(googleId)) {
      errors.push('GOOGLE_CLIENT_ID is invalid or placeholder.');
    }
    if (!googleSecret || PLACEHOLDER_VALUES.has(googleSecret)) {
      errors.push('GOOGLE_CLIENT_SECRET is invalid or placeholder.');
    }
    if (!googleRedirect || !googleRedirect.startsWith('https://')) {
      errors.push('GOOGLE_REDIRECT_URI must use HTTPS in production when Google OAuth is enabled.');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Production environment validation failed:\n- ${errors.join('\n- ')}`);
  }
};

export default env;
