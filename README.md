# CareerTrack – Full-Stack Job Application Tracker

CareerTrack is a full-stack MERN job application tracking platform designed to help candidates manage their job search journey from application discovery to final offer.

It combines manual application management, analytics, browser-based job capture, multi-account Gmail synchronization, and automated reminders in one centralized platform.

---

## Table of Contents

1. [Overview](#overview)
2. [Key Features](#key-features)
3. [Technology Stack](#technology-stack)
4. [System Architecture](#system-architecture)
5. [Project Structure](#project-structure)
6. [Screenshots](#screenshots)
7. [Installation and Setup](#installation-and-setup)
8. [Environment Variables](#environment-variables)
9. [External Service Configuration](#external-service-configuration)
10. [Chrome Extension Setup](#chrome-extension-setup)
11. [Automation and Notifications](#automation-and-notifications)
12. [API Overview](#api-overview)
13. [Testing](#testing)
14. [Deployment](#deployment)
15. [Known Limitations](#known-limitations)
16. [Troubleshooting](#troubleshooting)

---

## 1. Overview

CareerTrack provides a centralized workspace for managing job applications and monitoring recruitment progress.

### Core Modules

- Authentication and user management
- Job application management
- Analytics dashboard
- Saved jobs and Chrome extension
- Gmail integration and email classification
- Automation management
- Interview and assessment reminders
- Notification center

## 2. Key Features

### 2.1 Authentication and Security

- JWT-based authentication using HTTP-only cookies.
- Secure password hashing using bcryptjs with 12 salt rounds.
- Cookie configuration:
  - Development: `SameSite=Lax`
  - Production: `SameSite=None; Secure`
- Strict user-level resource ownership using `req.user._id`.
- Rate limiting for authentication and extension pairing endpoints.

### 2.2 Job Application Management

- Complete CRUD operations for job applications.
- Application statuses:
  - Applied
  - Assessment
  - Interview
  - Offer
  - Rejected
- Search applications by relevant fields.
- Filter by status, job type, and date range.
- Sorting and pagination.
- Track upcoming interview and assessment dates.

### 2.3 Analytics Dashboard

- Total application count.
- Application status distribution chart.
- Application activity charts:
  - Last 7 days
  - Last 30 days
  - Last 6 months
- Upcoming interviews and assessments.
- Recently added applications.
- Quick inline application status updates.

### 2.4 Chrome Extension – Job Capture

Built using Chrome Manifest V3.

- Extract job details from LinkedIn and Naukri.
- Support JSON-LD `JobPosting` structured data from career websites.
- Manual job entry.
- Save jobs directly to CareerTrack.
- Scoped and revocable extension authentication tokens (`ct_ext_...`).
- Convert saved jobs into applications.
- Duplicate application protection.

### 2.5 Multi-Account Gmail Integration

- Connect multiple Gmail accounts simultaneously.
- Read-only Gmail access using `gmail.readonly`.
- AES-256-GCM encryption for OAuth tokens at rest.
- Synchronize individual Gmail accounts or all connected accounts.
- Bounded concurrency for multi-account synchronization.
- Classify recruitment emails from:
  - LinkedIn
  - Naukri
  - Internshala
  - ATS and company recruitment systems
- Detect interview invitations, assessments, rejections, and recruitment alerts.
- Review and edit detected emails before adding them to Applications.
- No automatic application creation from email detections.

### 2.6 Automation and Notifications

- Background Node.js scheduler.
- MongoDB-backed distributed scheduler locks.
- Configurable automatic Gmail synchronization.
- Timezone-aware interview and assessment reminders.
- Custom application follow-up reminders.
- Inactive application detection.
- Automation activity logs.
- Safe retry functionality.
- In-app notification center.
- Individual and bulk notification read/unread controls.

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 8, React Router 7 |
| Styling | Tailwind CSS 4 |
| API Communication | Axios |
| Charts | Recharts |
| Icons | Lucide Icons |
| Backend | Node.js, Express 5 |
| Database | MongoDB Atlas, Mongoose 9 |
| Authentication | JWT, bcryptjs, HTTP-only cookies |
| Email Integration | Google Gmail API, OAuth 2.0 |
| Browser Extension | Chrome Manifest V3 |
| Security | AES-256-GCM, CORS, Rate Limiting |
| Frontend Testing | Vitest, React Testing Library |
| Backend Testing | Node.js built-in test runner |
| Linting | Oxlint |
| Frontend Deployment | Vercel |
| Backend Deployment | Render |

---

## 4. AI-Assisted Development with Code0

CareerTrack was developed with assistance from **Code0 (CodeZero)**, an AI-powered engineering workspace that helps developers understand, plan, manage, and improve software projects.

Code0 was used throughout the development process to explore the existing codebase, understand dependencies, plan implementation tasks, assist with feature development, and review code changes.

### 4.1 How Code0 Was Used

The following activities were performed with Code0 during CareerTrack development:

**1. Codebase Understanding and Architecture Exploration**
- Explored the existing MERN project structure.
- Analyzed frontend and backend dependencies.
- Traced application flows between React components, Express routes, controllers, services, and MongoDB models.
- Used project context to understand existing implementations before making changes.

**2. Feature Planning and Implementation**
- Organized development into manageable implementation phases.
- Planned frontend and backend changes before implementation.
- Used Code0-assisted workflows to support the development of application management, Gmail integration, Chrome extension functionality, and automation features.
- Maintained consistency with the existing project architecture.

**3. Code Analysis and Change Management**
- Explored existing code and related dependencies before modifying functionality.
- Reviewed implementation changes across frontend and backend modules.
- Used Git history and change tracking to understand development progress.
- Maintained separate development changes for review before integration into the main branch.

**4. Testing and Independent Verification**
- Used the project's testing tools to validate implemented functionality.
- Independently verified backend APIs and frontend behavior.
- Checked application functionality after integrating changes.
- Used linting and production builds to identify potential issues.

**5. GitHub Integration and Documentation**
- Managed development changes through Git branches and commits.
- Integrated reviewed changes into the main branch through a GitHub pull request.
- Updated project documentation and screenshots to reflect the latest implementation.

### 4.2 Development Workflow

The overall Code0-assisted development workflow:

1. Understand the existing project and its architecture.
2. Identify requirements and plan implementation tasks.
3. Explore relevant files and dependencies.
4. Implement and refine features.
5. Review code changes and identify potential issues.
6. Run tests and independently verify functionality.
7. Commit changes and integrate reviewed work into GitHub.
8. Update documentation and project screenshots.

### 4.3 Development Tools

| Tool | Purpose |
|---|---|
| Code0 (CodeZero) | AI-assisted engineering workspace and project context |
| VS Code | Primary development environment |
| Git | Version control and change tracking |
| GitHub | Repository hosting and pull request management |
| Node.js Test Runner | Backend testing |
| Vitest | Frontend testing |
| Oxlint | Code quality and linting |

### 4.4 Repository Integration

Code0-assisted development changes were maintained separately for review before being integrated into the main repository.

- Repository: [CareerTrack on GitHub](https://github.com/Jebish-cyber/CareerTrack)
- Development branch: `code0/c-users-jenis-code0-plans-careertrack-backend-api-mongodb-re`
- Integration: GitHub Pull Request #1
- Final integration branch: `main`

**Important:** Code0 supported the engineering workflow, while implementation review, application testing, and final verification remained part of the development process.

## 5. Project Structure

```text
CareerTrack/
│
├── backend/
│   ├── server.js
│   ├── .env.example
│   ├── src/
│   │   ├── app.js
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   └── utils/
│   └── tests/
│
├── frontend/
│   ├── .env.example
│   ├── vercel.json
│   ├── vite.config.js
│   └── src/
│       ├── assets/
│       ├── components/
│       ├── context/
│       ├── layouts/
│       ├── pages/
│       ├── services/
│       └── test/
│
├── extension/
│   ├── manifest.json
│   ├── background/
│   ├── content/
│   ├── popup/
│   └── utils/
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API.md
│   ├── GMAIL_OAUTH.md
│   ├── CHROME_EXTENSION.md
│   └── DEPLOYMENT.md
│
└── render.yaml
```

---

## 6. Screenshots

Add screenshots from your deployed or local environment inside `docs/screenshots/`.

| Module | Screenshot |
|---|---|
| Dashboard | `docs/screenshots/dashboard.png` |
| Applications | `docs/screenshots/applications.png` |
| Gmail Integration | `docs/screenshots/gmail.png` |
| Automation | `docs/screenshots/automation.png` |
| Chrome Extension | `docs/screenshots/extension.png` |

Example:

```markdown
### Dashboard

![CareerTrack Dashboard](docs/screenshots/dashboard.png)
```

---

## 7. Installation and Setup

### Prerequisites

- Node.js 20+
- npm 10+
- MongoDB Atlas account or MongoDB connection URI
- Google Cloud OAuth 2.0 credentials (optional for Gmail integration)

### 7.1 Clone the Repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd CareerTrack
```

### 7.2 Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Configure the required environment variables in `backend/.env`.

Start the backend:

```bash
npm run dev
```

Backend URL:

```text
http://localhost:5000
```

Health check:

```text
http://localhost:5000/api/health
```

### 7.3 Frontend Setup

Open another terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Frontend URL:

```text
http://localhost:5173
```

---

## 8. Environment Variables

### 8.1 Backend Configuration

File: `backend/.env`

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Server port (default: 5000) |
| `NODE_ENV` | Yes | Development or production mode |
| `MONGO_URI` | Yes | MongoDB connection URI |
| `MONGO_TEST_URI` | No | Dedicated test database URI |
| `CLIENT_URL` | Yes | Allowed frontend CORS origins |
| `JWT_SECRET` | Yes | JWT signing secret |
| `JWT_EXPIRES_IN` | No | JWT lifetime (default: 7d) |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No | Authentication rate-limit window |
| `AUTH_RATE_LIMIT_MAX` | No | Maximum authentication requests |
| `GOOGLE_CLIENT_ID` | Gmail | Google OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | Gmail | Google OAuth Client Secret |
| `GOOGLE_REDIRECT_URI` | Gmail | OAuth callback URL |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | Gmail/Production | 64-character hexadecimal encryption key |
| `AUTOMATION_SCHEDULER_ENABLED` | No | Enable or disable background scheduler |
| `AUTOMATION_TICK_MS` | No | Scheduler interval (default: 60000 ms) |

### 8.2 Frontend Configuration

File: `frontend/.env`

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Yes | Backend API base URL ending in `/api` |

Example:

```env
VITE_API_URL=http://localhost:5000/api
```

---

## 9. External Service Configuration

### 9.1 MongoDB Atlas

1. Create a MongoDB Atlas cluster.
2. Create a database named `careertrack`.
3. Create a dedicated database user.
4. Configure Network Access.
5. Copy the MongoDB connection string.
6. Add it to `MONGO_URI`.

For detailed database configuration, see `docs/DATABASE.md`.

### 9.2 Google Gmail OAuth

1. Open Google Cloud Console.
2. Enable the Gmail API.
3. Configure the OAuth Consent Screen.
4. Add the following scope:

   `https://www.googleapis.com/auth/gmail.readonly`

5. If the application is in Testing mode, add Gmail accounts as test users.
6. Create an OAuth 2.0 Client ID using Web Application.
7. Configure the authorized JavaScript origin and redirect URI.
8. Add the Google credentials to backend environment variables.

Redirect URI example:

```text
https://<BACKEND_URL>/api/gmail/callback
```

For complete instructions, see `docs/GMAIL_OAUTH.md`.

---

## 10. Chrome Extension Setup

CareerTrack uses Chrome Manifest V3 for browser-based job capture.

### Installation

1. Open `chrome://extensions`.
2. Enable Developer Mode.
3. Click **Load unpacked**.
4. Select the project's `extension/` directory.
5. Sign in to CareerTrack.
6. Navigate to Profile Settings.
7. Generate a one-time pairing code.
8. Enter the pairing code in the extension popup.

The extension can then extract job details and save them directly to CareerTrack.

For local development and host permissions, see `docs/CHROME_EXTENSION.md`.

---

## 11. Automation and Notifications

### Automated Gmail Synchronization

- Configurable intervals from 15 minutes to 24 hours.
- Independent synchronization of connected Gmail accounts.
- Bounded concurrency of two accounts at a time.
- Newly detected recruitment emails are stored in Potential Applications.
- Users review detections before creating applications.

### Interview and Assessment Reminders

- Configurable reminder lead times from 1 to 168 hours.
- User-timezone-aware scheduling.
- Automatically cancels stale reminders when dates change or are removed.

### Application Follow-up Reminders

- Configurable inactivity intervals from 1 to 60 days.
- Custom follow-up dates.
- Excludes Rejected and Offer applications by default, unless configured otherwise.

### Notification Center

- Upcoming interview notifications.
- Upcoming assessment notifications.
- Application follow-up reminders.
- Newly detected recruitment confirmations.
- Gmail synchronization failure alerts.
- Individual and bulk read/unread management.

---

## 12. API Overview

All API endpoints are mounted under `/api`.

| Module | Endpoint | Functionality |
|---|---|---|
| Health | `GET /api/health` | Service and database health |
| Authentication | `/api/auth/*` | Register, login, logout, profile |
| Applications | `/api/applications/*` | CRUD and analytics |
| Extension | `/api/extension/*` | Pairing and extension authentication |
| Saved Jobs | `/api/saved-jobs/*` | Saved job management |
| Gmail | `/api/gmail/*` | OAuth, synchronization, email review |
| Automation | `/api/automation/*` | Settings, scheduler, activity logs, reminders |
| Notifications | `/api/notifications/*` | Notification management |

Detailed request and response documentation is available in `docs/API.md`.

---

## 13. Testing

### 13.1 Backend Testing

```bash
cd backend
npm test
```

Uses the Node.js built-in test runner:

```bash
node --test --test-concurrency=1 tests/*.test.js
```

A dedicated test database is required. The test server enforces the use of a database ending in `_test`.

### 13.2 Frontend Testing

```bash
cd frontend
npm test
```

### 13.3 Linting

```bash
cd frontend
npm run lint
```

### 13.4 Production Build

```bash
cd frontend
npm run build
```

---

## 14. Deployment

### Frontend – Vercel

- Deploy the `frontend/` directory.
- Configure `VITE_API_URL` with the production backend API URL.
- Use the existing `vercel.json` for SPA routing and security headers.

### Backend – Render

- Deploy the backend as an always-on Node.js Web Service.
- Configure production environment variables.
- Connect MongoDB Atlas.
- Configure Google OAuth redirect URLs.
- Ensure the scheduler is enabled.

**Important:** CareerTrack uses an in-process background scheduler. Deploying the backend to a sleeping serverless environment can interrupt scheduled tasks. Use an always-on Node.js host or replace the scheduler with an external cron service.

For complete instructions, see `docs/DEPLOYMENT.md`.

---

## 15. Known Limitations

1. The automation scheduler runs using an in-process `setInterval`, requiring an always-on Node.js instance.
2. Gmail OAuth in Google Cloud Testing mode restricts access to explicitly configured test users until verification is completed.
3. Some Google Workspace accounts may require administrator approval.
4. The Chrome extension contains placeholder production URLs that must be updated with the actual deployed frontend and backend domains.

---

## 16. Troubleshooting

| Issue | Possible Solution |
|---|---|
| 401 / Authentication cookies not persisting | Verify production cookie settings, HTTPS, and CORS configuration. |
| CORS blocked | Check `CLIENT_URL` and `VITE_API_URL`. |
| Google OAuth redirect mismatch | Verify `GOOGLE_REDIRECT_URI` against Google Cloud Console. |
| Gmail missing refresh token | Reconnect using the Reconnect or Connect Another Gmail option. |
| Backend startup failure | Check required production environment variables and startup logs. |

### Production Authentication Checklist

- Set `NODE_ENV=production`.
- Use HTTPS for frontend and backend.
- Configure `SameSite=None; Secure` cookies.
- Ensure `CLIENT_URL` exactly matches the frontend origin.
- Ensure `VITE_API_URL` points to the correct backend `/api` URL.

---

## Project Goal

CareerTrack aims to simplify job searching by bringing application tracking, job discovery, recruitment email monitoring, and follow-up automation into a single platform.

Instead of managing applications across spreadsheets, emails, and browser tabs, candidates can organize their entire recruitment journey in one place.

