# CareerTrack

CareerTrack is a full-stack MERN job application tracker built to help candidates organize their job search from discovery through offer—combining manual tracking, dashboard analytics, a Chrome extension for one-click job saving, multi-account read-only Gmail synchronization, and background reminders/notifications.

---

## Key Features

- **Authentication & User Isolation**: JWT-based authentication stored in HTTP-only cookies (`SameSite=Lax` in dev, `SameSite=None; Secure` in production), bcrypt password hashing (`bcryptjs`, 12 salt rounds), and strict `req.user._id` ownership checks on every resource.
- **Job Application Tracker**: Full CRUD for applications (`Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`), search, status/job-type/date-range filters, sorting, pagination, and upcoming interview/assessment date tracking.
- **Analytics Dashboard**: Total applications, status distribution chart, 7-day / 30-day / 6-month activity chart, upcoming interviews & assessments panel, recent applications, and quick inline status updates.
- **Chrome Extension (Manifest V3)**: Extracts job details (LinkedIn, Naukri, JSON-LD `JobPosting` career pages, or manual entry) and saves them to CareerTrack Saved Jobs using a revocable, scoped extension token (`ct_ext_...`). Users can convert saved jobs into applications with duplicate protection.
- **Multi-Account Gmail Integration (Read-Only)**: Connect multiple Gmail accounts simultaneously (`gmail.readonly` scope only), encrypt OAuth tokens at rest using AES-256-GCM, sync individual accounts or all accounts with bounded concurrency, classify confirmations (LinkedIn, Naukri, Internshala, ATS/company systems) vs. interviews/assessments/rejections/alerts, and review/edit before adding to Applications.
- **Automation & Notifications**: Background Node.js scheduler with MongoDB-backed distributed locks (`AutomationLock`) supporting configurable Gmail auto-sync intervals, timezone-aware interview/assessment reminders, interval-based and custom application follow-up reminders, activity logs with safe retry, and an in-app notification center.

---

## Technology Stack

- **Frontend**: React 19, Vite 8, React Router 7, Tailwind CSS 4, Axios, Recharts, Lucide Icons, Vitest + Testing Library, Oxlint
- **Backend**: Node.js (ESM), Express 5, Mongoose 9, MongoDB Atlas, `jsonwebtoken`, `bcryptjs`, `cookie-parser`, `cors`, `dotenv`, Node built-in test runner (`node --test`)
- **Browser Extension**: Chrome Manifest V3 (`activeTab`, `scripting`, `storage`)

---

## Architecture Overview

```
┌────────────────────────┐       HTTPS + Cookies / CORS       ┌─────────────────────────────┐
│  React + Vite Frontend │ ◄──────────────────────────────────► │  Express 5 API (Node.js)    │
│  (Vercel / Static CDN) │                                      │  (Render Always-On Host)    │
└────────────────────────┘                                      │                             │
                                                                │  • JWT Auth & Rate Limiter  │
┌────────────────────────┐       HTTPS + Bearer ct_ext_...      │  • Gmail OAuth & Classifier │
│  Chrome Extension MV3  │ ───────────────────────────────────► │  • Automation Scheduler     │
│  (Saved Jobs Capture)  │                                      └──────────────┬──────────────┘
└────────────────────────┘                                                     │
                                                                   ┌───────────┴───────────┐
                                                                   ▼                       ▼
                                                        ┌────────────────────┐   ┌──────────────────┐
                                                        │   MongoDB Atlas    │   │ Google Gmail API │
                                                        │ (Primary Data & DB │   │ (gmail.readonly) │
                                                        │  Locks / Indexes)  │   └──────────────────┘
                                                        └────────────────────┘
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed request flows.

---

## Project Folder Structure

```
CareerTrack/
├── backend/
│   ├── server.js                  # Entry point, env validation, DB connect, scheduler lifecycle
│   ├── .env.example               # Backend environment variable template
│   ├── src/
│   │   ├── app.js                 # Express app, security headers, CORS, JSON parser, routes
│   │   ├── config/                # db.js, env.js
│   │   ├── controllers/           # Route handlers (auth, applications, gmail, automation, etc.)
│   │   ├── middleware/            # auth, extensionAuth, rateLimiter, securityHeaders, validation
│   │   ├── models/                # Mongoose schemas & indexes
│   │   ├── routes/                # Express routers mounted under /api
│   │   ├── services/              # gmailService, gmailSyncService, automationService, scheduler
│   │   └── utils/                 # AppError, jwt, tokenCrypto, gmailClassifier, url
│   └── tests/                     # Node test runner suites (unit + integration)
├── frontend/
│   ├── .env.example               # Frontend environment variable template
│   ├── vercel.json                # Vercel SPA rewrite & security headers
│   ├── vite.config.js             # Vite + Rolldown code splitting + Vitest config
│   └── src/
│       ├── components/            # Reusable UI, layout (Navbar, Sidebar, NotificationBell), charts
│       ├── context/               # AuthContext, ToastContext
│       ├── layouts/               # AuthLayout, DashboardLayout
│       ├── pages/                 # Dashboard, Applications, SavedJobs, Gmail, Automation, Profile
│       ├── services/              # Axios API client and resource service wrappers
│       └── test/                  # Vitest + React Testing Library suites
├── extension/
│   ├── manifest.json              # Chrome Manifest V3 definition
│   ├── background/                # Service worker
│   ├── content/                   # Active tab extraction script
│   ├── popup/                     # Popup UI (pairing & job capture)
│   └── utils/                     # Extractors & extension API client
├── docs/                          # Technical documentation
└── render.yaml                    # Render deployment blueprint for always-on backend
```

---

## Screenshots

> _Add screenshots from your deployed or local environment in `docs/screenshots/` and link them below._

- **Dashboard Overview**: _[Placeholder: Dashboard analytics, status chart, and upcoming interviews]_
- **Applications & Filters**: _[Placeholder: Applications table, search, and filters]_
- **Multi-Gmail Integration**: _[Placeholder: Connected Gmail account cards and email review queue]_
- **Automation & Notifications**: _[Placeholder: Automation settings, reminders, activity logs, and notification bell]_
- **Chrome Extension Popup**: _[Placeholder: One-click job capture popup]_

---

## Local Installation & Setup

### Prerequisites
- Node.js 20+ (tested on Node.js v24)
- npm 10+
- A MongoDB Atlas cluster (or MongoDB URI)
- Google Cloud OAuth 2.0 credentials (optional unless testing Gmail sync)

### 1. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` with your `MONGO_URI`, `JWT_SECRET`, and optional Google OAuth & `GMAIL_TOKEN_ENCRYPTION_KEY` values, then start the backend:

```bash
npm run dev
```

Backend runs at `http://localhost:5000` (health check: `http://localhost:5000/api/health`).

### 2. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Frontend runs at `http://localhost:5173`.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No (default `5000`) | HTTP server port |
| `NODE_ENV` | Yes (`development` / `production`) | Runtime mode; enables production validation, HSTS, secure cookies, and error masking |
| `MONGO_URI` | Yes | MongoDB Atlas connection URI |
| `MONGO_TEST_URI` | No | Dedicated test database URI (defaults to `<db>_test` in `testServer.js`) |
| `CLIENT_URL` | Yes | Comma-separated allowed frontend CORS origin(s), e.g. `http://localhost:5173` |
| `JWT_SECRET` | Yes | Strong secret (`>= 32` chars in production) for signing JWTs |
| `JWT_EXPIRES_IN` | No (default `7d`) | JWT and cookie lifetime |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No (default `900000`) | Rate-limit window in ms |
| `AUTH_RATE_LIMIT_MAX` | No (default `25`) | Max auth/pairing requests per IP per window |
| `GOOGLE_CLIENT_ID` | For Gmail | Google Cloud OAuth 2.0 Client ID |
| `GOOGLE_CLIENT_SECRET` | For Gmail | Google Cloud OAuth 2.0 Client Secret |
| `GOOGLE_REDIRECT_URI` | For Gmail | OAuth callback URL (`http://localhost:5000/api/gmail/callback` locally) |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | Yes in prod / Gmail | 64-hex-character key for AES-256-GCM token encryption |
| `AUTOMATION_SCHEDULER_ENABLED` | No (default `true`) | Set `false` to disable background timer |
| `AUTOMATION_TICK_MS` | No (default `60000`) | Background scheduler tick interval in ms |

### Frontend (`frontend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Yes | Backend API base URL ending in `/api` (e.g. `http://localhost:5000/api` locally or `https://<backend-domain>/api` in production) |

---

## MongoDB Atlas Setup

1. Create a MongoDB Atlas cluster and a database (e.g., `careertrack`).
2. Create a dedicated database user with **Read and write to any database** (or scoped to `careertrack` and `careertrack_test`).
3. Configure Network Access (allow your Render outbound IPs or `0.0.0.0/0` if Render dynamic IPs are used, paired with strong credentials and TLS).
4. Paste the connection string into `MONGO_URI`. See [docs/DATABASE.md](docs/DATABASE.md) for full schema and index details.

---

## Google Gmail OAuth Setup

1. In Google Cloud Console, enable the **Gmail API**.
2. Configure the OAuth Consent Screen and add `https://www.googleapis.com/auth/gmail.readonly` scope.
3. While in **Testing** publishing status, add your test Gmail accounts under **Test users**.
4. Create an **OAuth 2.0 Client ID** (Web application):
   - Authorized JavaScript origin: your frontend URL
   - Authorized redirect URI: `<BACKEND_URL>/api/gmail/callback`
5. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and a 64-hex-char `GMAIL_TOKEN_ENCRYPTION_KEY`.

See [docs/GMAIL_OAUTH.md](docs/GMAIL_OAUTH.md) for details and public verification requirements.

---

## Chrome Extension Installation & Pairing

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. For local development against `http://localhost:5000`, review [docs/CHROME_EXTENSION.md](docs/CHROME_EXTENSION.md) for local host permissions and `chrome.storage.local` configuration.
4. Sign in to CareerTrack, go to **Profile Settings**, generate a one-time pairing code (`CT-...`), and paste it into the extension popup.

---

## Automated Sync, Reminders & Notifications

- **Automated Gmail Sync**: Users can toggle background Gmail sync per interval (`15m` to `24h`) in **Automation Management** (`/automation`). All connected Gmail accounts sync independently with bounded concurrency (`2` accounts at a time), storing new detections in **Potential Applications** for user review without ever auto-creating applications.
- **Reminders & Follow-ups**: Generates upcoming interview and assessment reminders using configured lead times (`1–168` hours) and user timezone, cancels stale reminders when dates change or are cleared, and flags inactive applications for follow-up (`1–60` days, excluding `Rejected`/`Offer` unless enabled). Custom follow-up dates are also supported.
- **Notifications**: Unread badge and dropdown in the top navbar surface upcoming interviews, upcoming assessments, follow-up reminders, newly detected confirmations, and Gmail sync failures, with per-item and bulk read/unread controls.

---

## API Overview

All API routes are mounted under `/api`. Full request/response documentation is in [docs/API.md](docs/API.md):
- `GET /api/health` — Database and service health check
- `/api/auth/*` — Register, login, logout, current user, profile update
- `/api/applications/*` — CRUD and `/stats` analytics
- `/api/extension/*` & `/api/saved-jobs/*` — Pairing codes, scoped extension tokens, saved job capture
- `/api/gmail/*` — Multi-account OAuth, status, single/all sync, detected email review (`confirm` / `ignore`), single/all disconnect
- `/api/automation/*` — Automation settings, manual run, activity logs, retry, reminders
- `/api/notifications/*` — List, mark read, mark all read, delete

---

## Testing Instructions

### Backend Tests
```bash
cd backend
npm test
```
Runs `node --test --test-concurrency=1 tests/*.test.js` (requires `MONGO_URI` or `MONGO_TEST_URI`; `testServer.js` enforces running against a `*_test` database).

### Frontend Tests, Lint & Build
```bash
cd frontend
npm test
npm run lint
npm run build
```

---

## Deployment Instructions

Deploy the backend to an **always-on** Node.js host (such as Render Web Services using `render.yaml`) so the in-process automation scheduler runs reliably, and deploy the frontend to **Vercel** (using `frontend/vercel.json`). Do not deploy the backend scheduler to sleeping serverless functions without replacing the timer with an external cron.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for step-by-step instructions and environment checklists.

---

## Known Limitations

- The automation scheduler runs in-process on a `setInterval` (`AUTOMATION_TICK_MS`); an always-on Node.js instance is required.
- Gmail OAuth in Google Cloud **Testing** mode restricts sign-in to explicitly listed test users until Google completes app verification for `gmail.readonly`.
- Google Workspace / Gmail accounts with stricter organization policies may require Workspace admin approval.
- The Chrome extension defaults to production placeholder URLs (`your-careertrack-api.onrender.com` / `your-careertrack-app.vercel.app`) until updated with your deployed domains.

---

## Troubleshooting Guide

- **401 / Auth cookies not persisting in production**: Ensure `NODE_ENV=production` on the backend (sets `SameSite=None; Secure`), both frontend and backend use `https://`, and `CLIENT_URL` exactly matches the frontend origin without a trailing slash.
- **CORS blocked**: Verify `CLIENT_URL` includes your deployed frontend origin (comma-separated if multiple) and `VITE_API_URL` points to the backend `/api` URL.
- **Google OAuth `redirect_uri_mismatch`**: Ensure `GOOGLE_REDIRECT_URI` in backend env exactly matches the Authorized Redirect URI in Google Cloud Console (`/api/gmail/callback`).
- **Gmail `missing_refresh_token`**: Reconnect using the **Reconnect** / **Connect Another Gmail** button (CareerTrack sends `prompt=select_account consent` and `access_type=offline`).
- **Production startup exits immediately**: Check startup logs for `validateProductionEnv()` messages (`JWT_SECRET`, `GMAIL_TOKEN_ENCRYPTION_KEY`, `MONGO_URI`, or `CLIENT_URL` missing or set to placeholders).
