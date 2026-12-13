# CareerTrack API Reference

Base URL: `<BACKEND_URL>/api`

All protected routes require either an authenticated HTTP-only `token` cookie (set on `/api/auth/login` or `/api/auth/register`) or `Authorization: Bearer <token>`. Extension routes require a scoped `ct_ext_...` bearer token.

---

## 1. Health

### `GET /api/health`
Public endpoint verifying API and MongoDB connectivity. Returns `200` when MongoDB is connected, `503` when degraded.

```json
{
  "success": true,
  "status": "ok",
  "message": "CareerTrack API is running",
  "environment": "production",
  "database": "connected",
  "uptimeSeconds": 124,
  "timestamp": "2026-12-13T15:00:00.000Z"
}
```

---

## 2. Authentication (`/api/auth`)

| Method | Path | Auth | Rate Limited | Description |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Yes | Register user (`name`, `email`, `password`) and set HTTP-only JWT cookie |
| `POST` | `/api/auth/login` | Public | Yes | Authenticate user (`email`, `password`) and set HTTP-only JWT cookie |
| `POST` | `/api/auth/logout` | Public | No | Clear JWT cookie |
| `GET` | `/api/auth/me` | JWT | No | Get authenticated user profile |
| `PUT` | `/api/auth/profile` | JWT | No | Update `name` and `email` |

Example login request (`POST /api/auth/login`):
```json
{
  "email": "jebish@example.com",
  "password": "Password123!"
}
```
Response (`200`):
```json
{
  "success": true,
  "message": "Logged in successfully",
  "token": "<jwt>",
  "user": {
    "id": "675c...",
    "name": "Jebish",
    "email": "jebish@example.com",
    "createdAt": "2026-12-13T10:00:00.000Z"
  }
}
```

---

## 3. Applications (`/api/applications`, JWT Protected)

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/applications` | Create application (`companyName`, `jobTitle`, `appliedDate`, optional `jobType`, `status`, `location`, `salary`, `jobLink`, `assessmentDate`, `interviewDate`, `notes`) |
| `GET` | `/api/applications` | List paginated applications (`?status=&jobType=&search=&companyName=&jobTitle=&startDate=&endDate=&sort=&page=&limit=`) |
| `GET` | `/api/applications/stats` | Dashboard metrics (`?range=7d|30d|6m`), `statusCounts`, `activity`, `upcomingInterviews`, `upcomingAssessments` |
| `GET` | `/api/applications/:id` | Get single application by ID |
| `PUT` | `/api/applications/:id` | Update application fields |
| `DELETE` | `/api/applications/:id` | Delete application |

---

## 4. Chrome Extension & Saved Jobs (`/api/extension`, `/api/saved-jobs`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/extension/pair-code` | JWT | Generate one-time pairing code (`CT-XXXX-XXXX`, 10m TTL) |
| `GET` | `/api/extension/tokens` | JWT | List active paired extension devices |
| `DELETE` | `/api/extension/tokens/:id` | JWT | Revoke an extension token |
| `POST` | `/api/extension/pair` | Public (Rate Limited) | Exchange `{ code, deviceName }` for scoped `ct_ext_...` token |
| `GET` | `/api/extension/status` | Extension Token | Verify extension connection & user info |
| `POST` | `/api/extension/disconnect` | Extension Token | Revoke current extension token |
| `POST` | `/api/saved-jobs` | JWT or Extension Token | Save a job listing (`companyName`, `jobTitle`, optional `location`, `description`, `jobUrl`, `sourceWebsite`, `capturedAt`) |
| `GET` | `/api/saved-jobs` | JWT or Extension Token | List saved jobs (`?search=`) |
| `GET` | `/api/saved-jobs/:id` | JWT or Extension Token | Get single saved job |
| `DELETE` | `/api/saved-jobs/:id` | JWT or Extension Token | Delete saved job |

---

## 5. Multi-Account Gmail Integration (`/api/gmail`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/gmail/auth` | JWT | Generate OAuth URL (`?mode=connect|add|reconnect&connectionId=...&redirect=true`) |
| `GET` | `/api/gmail/callback` | OAuth State | Google OAuth redirect handler (verifies CSRF state, stores AES-256-GCM encrypted tokens) |
| `GET` | `/api/gmail/status` | JWT | List all connected Gmail accounts (`accounts[]`), `totalAccounts`, `connectedCount`, and OAuth config status |
| `POST` | `/api/gmail/sync` | JWT | Sync specified `connectionId`, single account, or all accounts (`{ pageToken?, maxResults?, connectionId?, syncAll? }`) |
| `POST` | `/api/gmail/sync/:connectionId` | JWT | Sync a specific Gmail connection |
| `POST` | `/api/gmail/sync-all` | JWT | Sync all connected Gmail accounts with bounded concurrency |
| `GET` | `/api/gmail/detected` | JWT | List detected emails (`?reviewStatus=pending|confirmed|ignored|all&classification=...&connectionId=...`) |
| `POST` | `/api/gmail/detected/:id/confirm` | JWT | Confirm detected `application_confirmation` and create an `Application` (`{ companyName?, jobTitle?, applicationDate? }`) |
| `POST` | `/api/gmail/detected/:id/ignore` | JWT | Mark detected email as `ignored` |
| `DELETE` | `/api/gmail/disconnect` | JWT | Disconnect specific `?connectionId=...` or all connections |
| `DELETE` | `/api/gmail/disconnect/:connectionId` | JWT | Revoke token & delete a single Gmail connection |
| `DELETE` | `/api/gmail/disconnect-all` | JWT | Revoke tokens & delete all Gmail connections for user |

---

## 6. Automation & Notifications (`/api/automation`, `/api/notifications`, JWT Protected)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/automation/settings` | Get or initialize user automation settings |
| `PUT` | `/api/automation/settings` | Update auto-sync, reminder timings, follow-up interval, and `timezone` |
| `POST` | `/api/automation/run` | Trigger on-demand automation run (`{ scope: "all" | "gmail" | "reminders" }`) |
| `GET` | `/api/automation/logs` | Paginated automation logs (`?automationType=&status=&page=&limit=`) |
| `POST` | `/api/automation/logs/:id/retry` | Retry a failed retryable `gmail_sync` log |
| `GET` | `/api/automation/reminders` | List reminders (`?status=pending|completed|dismissed|cancelled|all&type=interview|assessment|followup|all`) |
| `POST` | `/api/automation/reminders` | Schedule custom follow-up reminder (`{ applicationId, dueAt, title?, message? }`) |
| `POST` | `/api/automation/reminders/:id/complete` | Mark reminder `completed` |
| `POST` | `/api/automation/reminders/:id/dismiss` | Mark reminder `dismissed` |
| `DELETE` | `/api/automation/reminders/:id` | Delete reminder |
| `GET` | `/api/notifications` | List notifications (`?unreadOnly=true|false&limit=`) and `unreadCount` |
| `PATCH` / `POST` | `/api/notifications/:id/read` | Mark single notification read |
| `PATCH` / `POST` | `/api/notifications/read-all` | Mark all notifications read |
| `DELETE` | `/api/notifications/:id` | Delete notification |
