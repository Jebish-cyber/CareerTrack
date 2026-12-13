# Security Architecture & Practices

## 1. Authentication & Session Cookies
- **Password Hashing**: `User` hashes passwords with `bcryptjs` (salt rounds `12`) in a Mongoose `pre('save')` hook; `password` uses `select: false` and is stripped in `toJSON`.
- **JWT Storage**: Issued via `generateAccessToken(user._id)` containing only `{ id }` and stored in an `httpOnly` cookie (`token`).
  - Development: `secure: false`, `sameSite: 'lax'`.
  - Production (`NODE_ENV=production`): `secure: true`, `sameSite: 'none'` (required for cross-origin HTTPS requests with `trust proxy: 1`).
- **Rate Limiting**: `createRateLimiter` protects `/api/auth/register`, `/api/auth/login`, and `/api/extension/pair` (`AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS`), returning `429` with `RateLimit-*` and `Retry-After` headers.

## 2. Authorization & User Data Isolation
- Every protected route uses `protect` (`authMiddleware.js`), which verifies the JWT and loads the current user into `req.user` (never trusting client-supplied user IDs).
- All database queries and mutations for applications, saved jobs, Gmail connections, detected emails, automation settings, logs, reminders, and notifications filter strictly by `user: req.user._id`.

## 3. Gmail OAuth & Token Encryption
- **Minimum Scope**: Only `https://www.googleapis.com/auth/gmail.readonly` is requested.
- **CSRF State Protection**: `GmailOAuthState` stores a SHA-256 hash of a 24-byte random state with a 10-minute TTL and consumes it atomically (`usedAt: null -> Date`) on callback. Reconnect operations enforce email matching (`target.gmailEmail === profileEmail`).
- **Encryption at Rest**: OAuth access and refresh tokens are encrypted with **AES-256-GCM** (`tokenCrypto.js`) using a random 12-byte IV, auth tag, and `GMAIL_TOKEN_ENCRYPTION_KEY`. Encrypted columns have `select: false` and are excluded from JSON serialization.
- **Privacy**: Full email bodies are processed only in memory during classification (`gmailClassifier.js`) and never stored in MongoDB or logs.

## 4. Chrome Extension Token Security
- Pairing uses a one-time random code (`ExtensionPairingCode`, SHA-256 hashed, 10-minute TTL, atomically consumed).
- Extension tokens (`ct_ext_...`) are stored as SHA-256 hashes (`ExtensionToken`), scoped strictly to `saved-jobs:read` and `saved-jobs:write`, rejected on non-saved-jobs routes, and revocable anytime from Profile Settings or extension disconnect.
- Requests from `chrome-extension://*` origins are permitted by CORS only on `/api/saved-jobs`, `/api/extension/pair`, `/api/extension/status`, and `/api/extension/disconnect` with `credentials: false`.

## 5. Input Validation, Headers & Error Handling
- `validationMiddleware.js` validates request bodies, ObjectIds, dates, URLs (`http:`/`https:` only), IANA timezones, and rejects NoSQL operator keys (`$`, `[`, `]`) in query parameters.
- Request payload sizes are capped at `100kb`.
- `securityHeaders.js` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-DNS-Prefetch-Control: off`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`, and `Strict-Transport-Security` in production, while disabling `X-Powered-By`.
- `errorHandler.js` redacts MongoDB credentials and Bearer tokens, suppresses stack traces in production, and replaces unexpected 500 messages with `"Internal Server Error"`.
- `validateProductionEnv()` validates required production secrets at server startup so misconfigured deployments fail fast rather than falling back to weak defaults.
