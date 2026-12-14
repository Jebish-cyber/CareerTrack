# CareerTrack Job Capture (Chrome Extension)

CareerTrack Job Capture is a Manifest V3 extension that captures a job listing from the current tab, lets the user review or edit the extracted fields, and saves the listing to CareerTrack Saved Jobs. It supports LinkedIn, Naukri, JSON-LD `JobPosting` pages, generic career pages, and manual entry.

## Production endpoints

The production package is configured for:

- API: `https://careertrack-yuht.onrender.com/api`
- Web app: `https://careertrack-lilac.vercel.app`

`extension/manifest.json` grants host access only to the backend origin. The service worker initializes production URLs and migrates known old localhost/placeholder defaults while preserving custom URL overrides already stored by a user.

## Permissions and data handling

The manifest requests only:

- `activeTab`: access to the current tab after the user invokes the extension action.
- `scripting`: inject the local extractor scripts into that tab only after the user opens the popup.
- `storage`: store the extension bearer token, connected-user summary, and endpoint settings in `chrome.storage.local`.
- Backend `host_permissions`: make HTTPS API requests to the CareerTrack backend. No job-board host permissions are requested; extraction is initiated on demand by the user.

The extension does not request `tabs`, `cookies`, `webRequest`, `history`, or broad website host permissions. It never uses the website's HTTP-only session cookie and contains no remotely hosted executable code. The extension sends the fields shown in its popup (company, job title, location, source, job URL, description, and capture time) to the CareerTrack backend when the user saves.

Pairing begins in the signed-in web app's **Profile Settings**, where the user generates a short-lived, single-use code. The extension exchanges it at `POST /api/extension/pair` for a token scoped to saved-job access. The backend stores only a hash of this token. The extension keeps the raw token locally in `chrome.storage.local`; treat it as a credential for that browser profile. Users can revoke access from Profile Settings or use **Disconnect** in the extension.

## Backend CORS allow-list

The backend permits extension-origin requests only on the extension's required API paths and only for IDs listed in its `CHROME_EXTENSION_IDS` environment setting. An empty setting allows no extension origins. Do not configure a wildcard or broad origin rule.

After Chrome Web Store assigns the extension ID:

1. Copy the ID shown in the Chrome Web Store developer dashboard.
2. Set Render's `CHROME_EXTENSION_IDS` environment value to that exact ID. Multiple IDs can be comma-separated; add an unpacked development ID only when it is needed for testing.
3. Redeploy the backend and test pairing, status, save, and disconnect with the installed extension.

An unpacked extension can have a different ID than the Web Store version. Configure its exact ID temporarily if testing it against the deployed API, then remove it when no longer needed. Do not add `chrome-extension://*` or allow arbitrary origins.

## Install and use

### Install from the Chrome Web Store

Once the listing has passed review and is published, open its Web Store page and choose **Add to Chrome**. Sign in to CareerTrack in the browser, open **Profile Settings**, generate a pairing code, click the extension icon, enter the code, and choose **Connect Account**.

### Load unpacked for development

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the repository's `extension` folder.
3. Copy the unpacked extension ID from the extension details page.
4. If testing against the deployed backend, temporarily include that exact ID in Render's comma-separated `CHROME_EXTENSION_IDS` setting and redeploy. Otherwise the backend intentionally rejects its CORS origin.
5. Sign in to CareerTrack, create a pairing code in **Profile Settings**, and enter it in the extension popup.

To capture a job, open a LinkedIn, Naukri, or career-site listing and click the extension icon. Review/edit the detected fields and click **Save to CareerTrack**. If the page cannot be parsed, enter the company and job title manually. Open **Saved Jobs** in CareerTrack to review or convert the saved listing to an application. Repeated URLs (or matching company/title when no URL is supplied) are rejected as duplicates.

## Automated coverage and live-service limitations

`frontend/src/test/extension.test.js` covers extraction fixtures, popup pairing and saving, duplicate/error feedback, the production manifest/endpoints, install-time URL migration, and local credential clearing. `backend/tests/savedJobsAndExtension.test.js` covers pairing, one-time code use, token scope/revocation, CRUD, duplicate handling, and user isolation; `backend/tests/security.test.js` covers the exact extension-origin CORS allow-list.

These automated tests use local fixtures, mocks, and the isolated backend test database. They do not prove the deployed backend is reachable from Chrome, do not exercise a live Chrome profile or real job-board markup, and do not verify OAuth/production credentials. Perform those checks manually after configuring the actual extension ID. LinkedIn and Naukri markup can change, so extraction may need future selector updates.

## Chrome Web Store readiness checklist

- Confirm the deployed endpoints and backend extension-ID allow-list are correct.
- Test install, pairing, extracting, manual correction, saving, duplicate feedback, Saved Jobs review/conversion, and revocation in Chrome.
- Provide a clear single-purpose description and support contact.
- Complete the Web Store privacy and data-use disclosures. Explain the job listing fields sent to the backend, local storage of the extension credential, purpose, retention/deletion practices, and links to the privacy policy.
- Prepare accurate screenshots, icons, listing text, and any required privacy-policy/support URLs.
- Review the current [Chrome Web Store Program Policies](https://developer.chrome.com/docs/webstore/program-policies/policies/) and [extension permissions guidance](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions/); store review and compliance are determined by Google, not this repository's tests.
- Remove any temporary unpacked test IDs from Render's `CHROME_EXTENSION_IDS` value when they are no longer needed.

Do not include `.env` files, API credentials, user tokens, or generated test artifacts in the package. The extension directory contains the runtime package; repository tests and backend/frontend files are outside it.

## Create the final ZIP on Windows

From the repository root in PowerShell, create the archive with the extension files at the ZIP root:

```powershell
Compress-Archive -Path .\extension\* -DestinationPath .\CareerTrack-Job-Capture.zip -Force
```

Before uploading, inspect the archive and confirm that `manifest.json` is at its root, the popup/background/content/utils files and icons are present, there are no `.env`, secrets, tokens, localhost runtime defaults, or unrelated project files, and `host_permissions` contains only the production API host. The generated ZIP should be uploaded manually in the Chrome Web Store developer dashboard; this project does not publish it.
