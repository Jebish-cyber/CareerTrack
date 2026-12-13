# Gmail OAuth 2.0 Setup & Production Readiness

CareerTrack integrates with Gmail using the minimum read-only scope:

```
https://www.googleapis.com/auth/gmail.readonly
```

CareerTrack never requests `gmail.send` or `gmail.modify` and never sends emails on the user's behalf.

---

## 1. Google Cloud Console Configuration

1. Create or select a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **Gmail API** (`APIs & Services -> Library -> Gmail API`).
3. Configure **OAuth consent screen**:
   - User Type: **External** (for general Gmail accounts).
   - App name, support email, and developer contact email.
   - Scopes: add `https://www.googleapis.com/auth/gmail.readonly`.
   - Authorized domains: add your production frontend/backend domains (e.g. `vercel.app` / `onrender.com` or custom domain).
4. Create **OAuth 2.0 Client ID** (`Web application`):
   - **Authorized JavaScript origins**:
     - Local: `http://localhost:5173`
     - Production: `https://<your-frontend-domain>`
   - **Authorized redirect URIs**:
     - Local: `http://localhost:5000/api/gmail/callback`
     - Production: `https://<your-backend-domain>/api/gmail/callback`
5. Copy `Client ID` and `Client Secret` into backend environment variables:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REDIRECT_URI`

---

## 2. Token Encryption & Lifecycle

- Every OAuth authorization initiates a single-use random `state` token stored as a SHA-256 hash (`GmailOAuthState`, 10-minute TTL) bound to `req.user._id`, `operation` (`connect | add | reconnect`), and optional `targetConnection`.
- Access and refresh tokens are encrypted using **AES-256-GCM** (`backend/src/utils/tokenCrypto.js`) with a 12-byte random IV and `GMAIL_TOKEN_ENCRYPTION_KEY` (64 hex characters).
- Encrypted fields (`encryptedRefreshToken`, `encryptedAccessToken`) have `select: false` in Mongoose and are deleted in `toJSON`, so tokens are never sent to the frontend.
- `buildGoogleAuthUrl()` passes `access_type=offline` and `prompt=select_account consent` so users can connect multiple Gmail accounts and obtain refresh tokens cleanly.
- On disconnect (`DELETE /api/gmail/disconnect/:connectionId` or `/disconnect-all`), CareerTrack calls Google's token revocation endpoint (`https://oauth2.googleapis.com/revoke`) and removes stored credentials even if remote revocation fails.

---

## 3. Testing Mode vs. Public Verification

- **Testing Mode (Default)**: While the OAuth consent screen publishing status is **Testing**, only Gmail accounts explicitly added under **OAuth consent screen -> Test users** (up to 100 test users) can authorize CareerTrack. Refresh tokens issued to External apps in Testing mode may expire after 7 days.
- **Production / Public Users**: Because `gmail.readonly` is a **Restricted Scope** under Google's API Services User Data Policy:
  1. Publish the app to **In production** and submit Google's OAuth App Verification.
  2. Google verification typically requires a privacy policy URL, homepage ownership verification, a YouTube demo video showing the OAuth consent flow and read-only usage, and—for restricted scopes—a **CASA Tier 2 security assessment** (if serving public users beyond test-user limits).
  3. **Do not assume public users can connect until Google formally approves verification.**
