# Database Schema & Indexes (MongoDB Atlas + Mongoose)

Every user-owned collection stores a `user` `ObjectId` referencing `User`, and all backend queries filter strictly by `req.user._id`.

---

## Collections Overview

### 1. `users` (`User.js`)
- Fields: `name`, `email` (lowercase, trimmed), `password` (`select: false`, bcrypt hashed with 12 salt rounds).
- Indexes: `{ email: 1 }` (`unique: true`).

### 2. `applications` (`Application.js`)
- Fields: `user`, `companyName`, `jobTitle`, `jobType` (`Full-time | Internship | Part-time | Contract`), `location`, `salary`, `jobLink`, `appliedDate`, `assessmentDate`, `interviewDate`, `status` (`Applied | Assessment | Interview | Offer | Rejected`), `notes`, `source` (`manual | extension | gmail`), `gmailConnection`, `gmailAccountEmail`, `gmailMessageId`, `gmailThreadId`.
- Indexes:
  - `{ user: 1, appliedDate: -1 }`
  - `{ user: 1, status: 1 }`
  - `{ user: 1, assessmentDate: 1 }`
  - `{ user: 1, interviewDate: 1 }`
  - `{ user: 1, gmailConnection: 1, gmailMessageId: 1 }` (`unique: true`, `partialFilterExpression: { gmailMessageId: { $type: 'string' } }`)

### 3. `savedjobs` (`SavedJob.js`)
- Fields: `user`, `companyName`, `jobTitle`, `location`, `description`, `jobUrl`, `sourceWebsite`, `capturedAt`.
- Indexes: `{ user: 1, capturedAt: -1 }`, `{ user: 1, jobUrl: 1 }` (`unique: true`, partial on non-empty `jobUrl`).

### 4. `extensionpairingcodes` & `extensiontokens`
- `ExtensionPairingCode`: `user`, `codeHash` (`unique: true`), `expiresAt` (TTL `{ expires: 0 }`), `usedAt`.
- `ExtensionToken`: `user`, `tokenHash` (`unique: true`), `scopes` (`['saved-jobs:read', 'saved-jobs:write']`), `deviceName`, `lastUsedAt`, `revokedAt`.

### 5. `gmailconnections` (`GmailConnection.js`)
- Fields: `user`, `gmailEmail` (lowercase), `encryptedRefreshToken` (`select: false`), `encryptedAccessToken` (`select: false`), `accessTokenExpiresAt`, `scope`, `status` (`connected | expired | revoked`), `lastSyncedAt`, `lastSyncPageToken`, `lastSyncError`, `lastSyncErrorAt`, `syncInProgress`, `syncStartedAt`.
- Indexes:
  - `{ user: 1, gmailEmail: 1 }` (`unique: true`)
  - `{ user: 1, createdAt: 1 }`

### 6. `gmailoauthstates` (`GmailOAuthState.js`)
- Fields: `user`, `stateHash` (`unique: true`), `operation` (`connect | add | reconnect`), `targetConnection`, `expiresAt` (TTL `{ expires: 0 }`), `usedAt`.

### 7. `detectedemails` (`DetectedEmail.js`)
- Fields: `user`, `gmailConnection`, `gmailAccountEmail`, `gmailMessageId`, `gmailThreadId`, `subject`, `senderEmail`, `senderName`, `snippet`, `receivedAt`, `companyName`, `jobTitle`, `applicationDate`, `classification` (`application_confirmation | interview_invitation | assessment_invitation | rejection | other_recruitment`), `confidence` (`high | medium | low`), `reviewStatus` (`pending | confirmed | ignored`), `confirmedApplication`.
- Indexes:
  - `{ user: 1, gmailConnection: 1, gmailMessageId: 1 }` (`unique: true`)
  - `{ user: 1, reviewStatus: 1, receivedAt: -1 }`
  - `{ user: 1, gmailConnection: 1, reviewStatus: 1, receivedAt: -1 }`

### 8. `automationsettings` (`AutomationSettings.js`)
- Fields: `user` (`unique: true`), `gmailAutoSyncEnabled`, `gmailSyncIntervalMinutes`, `lastGmailAutoSyncAt`, `interviewReminderEnabled`, `interviewReminderHoursBefore`, `assessmentReminderEnabled`, `assessmentReminderHoursBefore`, `followUpReminderEnabled`, `followUpIntervalDays`, `includeRejectedOrOfferedFollowUp`, `timezone`.

### 9. `automationlocks` (`AutomationLock.js`)
- Fields: `key` (`unique: true`), `owner`, `lockedUntil` (indexed), `expiresAt` (TTL `{ expires: 0 }`).

### 10. `automationlogs` (`AutomationLog.js`)
- Fields: `user`, `automationType`, `trigger`, `status`, `gmailConnection`, `gmailAccountEmail`, `emailsProcessed`, `newDetections`, `remindersCreated`, `notificationsCreated`, `message`, `errorMessage`, `retryable`, `retriedFromLog`, `startedAt`, `completedAt`, `durationMs`.
- Indexes: `{ user: 1, createdAt: -1 }`, `{ user: 1, automationType: 1, status: 1, createdAt: -1 }`.

### 11. `reminders` (`Reminder.js`)
- Fields: `user`, `application`, `type` (`interview | assessment | followup`), `source` (`auto | custom`), `title`, `message`, `eventDate`, `dueAt`, `timezone`, `status` (`pending | completed | dismissed | cancelled`), `dedupeKey`, `notifiedAt`, `completedAt`, `dismissedAt`.
- Indexes:
  - `{ user: 1, dedupeKey: 1 }` (`unique: true`)
  - `{ user: 1, status: 1, dueAt: 1 }`
  - `{ user: 1, application: 1, type: 1 }`

### 12. `notifications` (`Notification.js`)
- Fields: `user`, `type` (`upcoming_interview | upcoming_assessment | followup_reminder | new_application_confirmation | gmail_sync_failure`), `title`, `message`, `relatedApplication`, `relatedDetectedEmail`, `relatedReminder`, `relatedConnection`, `link`, `dedupeKey`, `isRead`, `readAt`.
- Indexes:
  - `{ user: 1, dedupeKey: 1 }` (`unique: true`)
  - `{ user: 1, isRead: 1, createdAt: -1 }`
