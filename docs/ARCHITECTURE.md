# System Architecture

## 1. High-Level Components

CareerTrack is structured as three collaborating clients/services backed by MongoDB Atlas:

1. **Frontend SPA (`frontend/`)** — React 19 + Vite application served statically (Vercel). Communicates with the backend via Axios (`withCredentials: true`) using `VITE_API_URL`.
2. **Backend API & Scheduler (`backend/`)** — Express 5 server running on Node.js ESM. Serves REST endpoints under `/api` and runs the in-process `automationScheduler` on a configurable interval (`AUTOMATION_TICK_MS`, default `60000` ms).
3. **Chrome Extension (`extension/`)** — Manifest V3 extension that extracts job listings from active browser tabs and sends them to `/api/saved-jobs` using a revocable bearer token (`ct_ext_...`) obtained via one-time pairing codes.
4. **MongoDB Atlas** — Stores users, applications, saved jobs, extension credentials, Gmail connections, detected emails, automation settings/locks/logs, reminders, and notifications.
5. **Google OAuth 2.0 & Gmail API** — Read-only (`gmail.readonly`) integration for listing and fetching recruitment messages.

---

## 2. Request & Security Pipeline (`backend/src/app.js`)

Every HTTP request passes through:
1. `x-powered-by` disabled; `trust proxy` set to `1` when `NODE_ENV=production`.
2. `securityHeaders` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `X-DNS-Prefetch-Control`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`, and `Strict-Transport-Security` in production).
3. Dynamic `cors` allow-list:
   - Allows origins listed in `CLIENT_URL` (`env.clientOrigins`) with `credentials: true` and `GET, POST, PUT, PATCH, DELETE, OPTIONS`.
   - Allows `chrome-extension://*` origins **only** on `/api/saved-jobs`, `/api/extension/pair`, `/api/extension/status`, and `/api/extension/disconnect` with `credentials: false`.
   - Rejects all other browser origins.
4. `express.json({ limit: '100kb' })`, `express.urlencoded({ extended: true, limit: '100kb' })`, and `cookieParser()`.
5. Route-level rate limiters on `/api/auth/register`, `/api/auth/login`, and `/api/extension/pair`.
6. Authentication middleware (`protect` for web JWT cookies/bearer; `protectExtension` / `protectUserOrExtension` for scoped extension tokens).
7. Validation & sanitization middleware (`validationMiddleware.js`).
8. Centralized `notFound` and `errorHandler` (masks internal error details and stack traces in production; redacts MongoDB credentials and Bearer tokens).

---

## 3. Multi-Gmail Sync & Classification Flow

1. User clicks **Connect Gmail** or **Connect Another Gmail** (`GET /api/gmail/auth?mode=connect|add|reconnect`).
2. Backend creates a single-use SHA-256 hashed state in `GmailOAuthState` (10-minute TTL) tied to `req.user._id`, `operation`, and optional `targetConnection`.
3. Google redirects to `/api/gmail/callback` -> backend verifies and consumes state, exchanges code for tokens, fetches Gmail profile email, encrypts refresh/access tokens with AES-256-GCM (`tokenCrypto.js`), and upserts `GmailConnection` keyed by `(user, gmailEmail)`.
4. Sync (`POST /api/gmail/sync/:connectionId` or `POST /api/gmail/sync-all`) acquires an atomic DB lock (`syncInProgress`) on `GmailConnection`, refreshes expired access tokens automatically, fetches messages matching `DEFAULT_RECRUITMENT_QUERY`, and runs `classifyAndExtractEmail` (`gmailClassifier.js`) in memory without storing full email bodies.
5. Results are saved in `DetectedEmail` scoped to `(user, gmailConnection, gmailMessageId)`.
6. Users review **Potential Applications** in the UI and explicitly confirm (`POST /api/gmail/detected/:id/confirm`), which performs connection-scoped message/thread duplicate checks and user-scoped `(companyName, jobTitle, appliedDate)` duplicate checks before creating an `Application`.

---

## 4. Background Automation Scheduler Flow

1. After `connectDB()` succeeds in `server.js`, `startAutomationScheduler()` starts a periodic timer (`env.automationTickMs`, default 60s) if `env.automationSchedulerEnabled` is `true`.
2. Each `runAutomationTick()` acquires a MongoDB lock (`AutomationLock` key `scheduler:tick`) so overlapping ticks or multiple backend replicas do not run concurrently.
3. **Gmail Auto-Sync**: Queries `AutomationSettings` where `gmailAutoSyncEnabled: true` and `gmailSyncIntervalMinutes` has elapsed since `lastGmailAutoSyncAt`. Runs `runAutomatedGmailSyncForUser()` across users (concurrency limit 3) and across each user's Gmail accounts (concurrency limit 2), creating `AutomationLog` entries and deduplicated `Notification` alerts for new confirmations or sync failures.
4. **Reminders & Follow-ups**: Runs `runReminderChecksForUser()` to:
   - Cancel stale auto interview/assessment reminders whose application date changed, was cleared, or became `Rejected`.
   - Create upcoming interview/assessment `Reminder` documents and trigger `Notification` alerts once `now >= eventDate - hoursBefore`.
   - Create interval-based follow-up reminders for inactive active applications (excluding `Rejected`/`Offer` unless `includeRejectedOrOfferedFollowUp` is enabled) and trigger due custom follow-up notifications.
5. On `SIGINT` / `SIGTERM`, `stopAutomationScheduler()` stops the timer before closing HTTP and MongoDB connections.
