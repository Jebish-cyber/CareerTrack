# Chrome Extension Guide (`extension/`)

CareerTrack Job Capture is a Chrome **Manifest V3** extension that extracts job details from LinkedIn, Naukri, JSON-LD `JobPosting` career pages, or manual input and saves them to CareerTrack's **Saved Jobs** queue.

---

## 1. Permissions & Security Model

In [extension/manifest.json](file:///D:/CareerTrack/extension/manifest.json):
- **`activeTab`**: Reads the current tab URL and DOM only when the user clicks the extension icon.
- **`scripting`**: Injects `utils/extractors.js` and `content/content.js` into the active tab on demand.
- **`storage`**: Persists the revocable extension bearer token (`ct_ext_...`), connected user summary, and optional API/Web URL overrides in `chrome.storage.local`.
- **`host_permissions`**: Scoped strictly to the CareerTrack backend API origin (`https://your-careertrack-api.onrender.com/*` in production template).

The extension **never** accesses CareerTrack's HTTP-only login cookie; it uses a one-time pairing code (`POST /api/extension/pair-code` -> `POST /api/extension/pair`) to receive a scoped token (`saved-jobs:read`, `saved-jobs:write`) that can be revoked anytime from **Profile Settings**.

---

## 2. Production Configuration

Before packaging or using against your deployed backend & frontend:
1. Update [extension/manifest.json](file:///D:/CareerTrack/extension/manifest.json):
   - Replace `"https://your-careertrack-api.onrender.com/*"` in `host_permissions` with your actual deployed backend origin (e.g. `"https://careertrack-api.onrender.com/*"`).
2. Update [extension/utils/api.js](file:///D:/CareerTrack/extension/utils/api.js):
   - Set `DEFAULT_API_BASE_URL` to `'https://<your-backend-domain>/api'`.
   - Set `DEFAULT_WEB_APP_URL` to `'https://<your-frontend-domain>'`.
3. Update fallback links in [extension/popup/popup.html](file:///D:/CareerTrack/extension/popup/popup.html) (`#open-profile-link` and `#open-saved-jobs-link`) to your production frontend URL.

---

## 3. Unpacked Installation (Local Development or Custom Deployment)

For local development against `http://localhost:5000`:
1. Temporarily include `"http://localhost:5000/*"` in `host_permissions` inside `extension/manifest.json` (and set `apiBaseUrl` / `webAppUrl` in `chrome.storage.local` or `extension/utils/api.js`).
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select `CareerTrack/extension`.
5. Sign in to CareerTrack web app -> **Profile Settings** -> **Generate Pairing Code**.
6. Click the CareerTrack extension icon, paste the `CT-XXXX-XXXX` code, and click **Connect Account**.

---

## 4. Usage & Verification Flow

1. Open any LinkedIn job, Naukri job, or company career page.
2. Click the **CareerTrack Job Capture** extension icon.
3. Review or edit pre-filled fields (`Company Name`, `Job Title`, `Location`, `Source Website`, `Job URL`, `Description`) and click **Save to CareerTrack**.
4. Open **Saved Jobs** in CareerTrack to view the listing and click **Convert to Application** (preserving the saved job record and preventing duplicate conversions).

---

## 5. Chrome Web Store Preparation Checklist

1. Replace placeholder URLs in `manifest.json`, `utils/api.js`, and `popup/popup.html` with verified production HTTPS domains.
2. Ensure `host_permissions` contains only your production HTTPS API origin (remove any `localhost` entries).
3. Verify `icons/icon16.png`, `icons/icon48.png`, and `icons/icon128.png` are present and valid.
4. Package the `extension/` directory into a `.zip` file (excluding any OS metadata like `.DS_Store`).
5. Prepare Chrome Web Store privacy disclosures explaining `activeTab`, `scripting`, `storage`, and single-purpose job-saving behavior.
6. **Do not publish** to Chrome Web Store until your production backend URL and privacy policy are live and verified.
