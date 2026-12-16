# Production Deployment Guide

Recommended production stack:
- **Database**: MongoDB Atlas
- **Backend API & Automation Scheduler**: Render Web Service (**always-on** Node.js host)
- **Frontend SPA**: Vercel

> **Important**: Because CareerTrack's automation scheduler uses an in-process timer (`startAutomationScheduler` in `backend/server.js`), deploy the backend to an **always-on** service (e.g. Render Starter/paid web service or VPS). Sleeping free tiers or serverless functions will pause background Gmail auto-sync and scheduled reminders.

---

## 1. MongoDB Atlas Production Setup

1. Create or select a production cluster in MongoDB Atlas.
2. Create a dedicated database user (e.g., `careertrack_prod`) with read/write privileges scoped to the `careertrack` production database (do not reuse admin/root credentials).
3. Configure **Network Access**:
   - Add your Render outbound IP addresses (or `0.0.0.0/0` only if dynamic outbound IPs are required, combined with TLS and strong credentials).
4. Enable **Automated Cloud Backups / Point-in-Time Recovery** per your Atlas tier.
5. Verify connection URI format:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/careertrack?retryWrites=true&w=majority`
6. Note: Mongoose models define all required unique and compound indexes (`User`, `Application`, `GmailConnection`, `DetectedEmail`, `AutomationLock`, `AutomationSettings`, `AutomationLog`, `Reminder`, `Notification`). `ensureGmailIndexes()` also safely reconciles multi-Gmail indexes without removing existing data.

---

## 2. Backend Deployment (Render)

A ready-to-use blueprint is included at [render.yaml](file:///D:/CareerTrack/render.yaml).

### Render Dashboard Settings
- **Service Type**: Web Service (Always-On)
- **Root Directory**: `backend`
- **Build Command**: `npm ci`
- **Start Command**: `npm start` (`node server.js`)
- **Health Check Path**: `/api/health`

### Required Backend Environment Variables on Render
| Key | Value / Guidance |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `5000` (or Render-injected `PORT`) |
| `MONGO_URI` | Production MongoDB Atlas URI |
| `CLIENT_URL` | Exact Vercel HTTPS origin, e.g. `https://<your-app>.vercel.app` (no trailing slash) |
| `JWT_SECRET` | Strong random secret (`>= 32` characters) |
| `JWT_EXPIRES_IN` | `7d` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | `900000` |
| `AUTH_RATE_LIMIT_MAX` | `25` |
| `GOOGLE_CLIENT_ID` | Google Cloud OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth Client Secret |
| `GOOGLE_REDIRECT_URI` | `https://<your-backend>.onrender.com/api/gmail/callback` |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | 64-hex-char AES-256-GCM key (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `AUTOMATION_SCHEDULER_ENABLED` | `true` |
| `AUTOMATION_TICK_MS` | `60000` |

Note: `validateProductionEnv()` runs at server startup and refuses to boot if `MONGO_URI`, `JWT_SECRET`, `GMAIL_TOKEN_ENCRYPTION_KEY`, `CLIENT_URL`, or partial Google OAuth settings are missing or left as placeholders.

---

## 3. Frontend Deployment (Vercel)

SPA routing and security headers are configured in [frontend/vercel.json](file:///D:/CareerTrack/frontend/vercel.json).

### Vercel Dashboard Settings
- **Framework Preset**: Vite
- **Root Directory**: `frontend`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`

### Required Frontend Environment Variables on Vercel
| Key | Value / Guidance |
| --- | --- |
| `VITE_API_URL` | `/api` (recommended on Vercel to use the same-origin proxy in `vercel.json` so HTTP-only cookies stay first-party on Mobile Safari) or `https://<your-backend>.onrender.com/api` |

---

## 4. Google Cloud Console Updates After Deployment

1. Add `https://<your-app>.vercel.app` to **Authorized JavaScript origins**.
2. Add `https://<your-backend>.onrender.com/api/gmail/callback` to **Authorized redirect URIs**.
3. Update `GOOGLE_REDIRECT_URI` on Render to match the exact callback URL.
4. Keep your test users listed while in Testing mode, or submit for Google OAuth verification before opening Gmail integration to public users.

---

## 5. Post-Deployment Verification Checklist

1. `GET https://<your-backend>.onrender.com/api/health` returns `200` with `database: "connected"`.
2. Register and log in on `https://<your-app>.vercel.app`; refresh `/dashboard` and verify session persists via HTTP-only cookie (`SameSite=None; Secure`).
3. Create, filter, edit, and delete an application; confirm dashboard stats update.
4. Connect two Gmail accounts, sync both, confirm a detected application, and disconnect one account.
5. Configure **Automation Settings** (`/automation`), run automation, verify reminders/logs/notifications, and check **Notification Bell** read/unread behavior.
6. Update and test Chrome extension pairing against your production URLs.
