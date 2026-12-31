# CodeInsight

CodeInsight imports public GitHub repositories and statically reviews JavaScript, JSX, and Python. It stores coverage, findings, and deterministic quality scores in MongoDB. The React workspace provides repository browsing, analysis progress, report history, report comparison, PDF and JSON exports, and local rule-based explanations.

The static analysis and reporting workflow runs independently. The report UI can display a previously cached Gemini review. New Gemini requests are disabled by default and live Gemini is outside local verification.

## Run locally on Windows

Install Node.js 20.19+ or 22.12+, Python 3.12, and use a configured MongoDB Atlas database. From the project root, install dependencies once:

```powershell
npm --prefix backend ci
npm --prefix frontend ci
py -3.12 -m venv analysis-service\.venv
.\analysis-service\.venv\Scripts\python.exe -m pip install -r analysis-service\requirements.txt
```

Keep your existing local `.env` files. For a new setup, create the missing files locally with these settings.

| File | Settings |
| --- | --- |
| `backend/.env` | Set `MONGO_URI` to your Atlas connection URI for the `codeinsight` database. Generate a private `JWT_SECRET` and `ANALYSIS_SERVICE_KEY`. An optional `GITHUB_TOKEN` increases the GitHub API quota. |
| `analysis-service/.env` | Set `ANALYSIS_SERVICE_KEY` to the same value used by the backend. |
| `frontend/.env` | Optional for local development. Set `VITE_API_URL` only if you need to override the default local backend URL. Keep server credentials out of this file. |

Atlas Network Access must allow your current IP.

From the repository root, run:

```powershell
.\start-all.bat
```

Open http://localhost:5173. The launcher checks Flask at http://127.0.0.1:5001/health and Express at http://localhost:5000/api/health. To see service logs, start each service in its own PowerShell terminal from the indicated directory.

| Directory | Command |
| --- | --- |
| `analysis-service` | `.\.venv\Scripts\python.exe app.py` |
| `backend` | `npm run dev` |
| `frontend` | `npm run dev` |

## Review a repository

1. Sign in, open **Import repository**, and enter a direct public GitHub repository URL.
2. Preview and import the repository, then open its details to browse the file tree or refresh GitHub metadata.
3. Select a branch, check the commit and file exclusions, then select **Run Analysis** and **Start analysis**. The backend validates downloaded source before creating the job. The progress URL can reconnect to a running job after a reload.
4. Open the completed report to review coverage, category scores, finding details, and local explanations. Use **Your reports** for saved reports or choose two runs from the same repository in **Compare reports**.

The collector limits a run to 100 supported files, 200 KB per file, and 5 MB in total. The JavaScript worker uses application-owned rules, and the Python service uses AST, Radon, and Pyflakes. The analyzers inspect source without executing it. Reports store findings and metrics without storing entire source files. A score requires sufficient measured coverage and available category weights. Coverage, failures, and limitations are shown in the report. Comparisons suppress score deltas when coverage or score versions make the result unreliable.

Admins enter **Administration** from the dashboard. Server-side role checks protect user, repository, analysis, audit, usage, and system health endpoints. Suspension invalidates existing sessions. Admin suspension, reactivation, and cancellation require CSRF and produce audit records.

## Verification

Run these commands from the project root. The live workflow test requires Flask to be running and access to public GitHub and Atlas. It creates disposable accounts in `codeinsight_test`, imports real repositories, and cleans up the records it creates. It makes no Gemini requests.

```powershell
Push-Location backend
npm test
node scripts/test-live-workflows.mjs
Pop-Location
Push-Location analysis-service
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests
Pop-Location
npm --prefix frontend run build
```

The backend suite covers authentication, profile and password changes, CSRF, development CORS, ownership, repository management, analyzer behavior, scoring, and finding comparisons. The live test covers all admin API entry points, real GitHub imports, JavaScript and Python runs, MongoDB report persistence, exports, comparison, cancellation, and deletion. See [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) for results and verification limits.
## Features and technology

| Layer | Stack and responsibilities |
| --- | --- |
| Browser | React, React Router, Vite, Tailwind CSS, and Recharts. Account, repository, dashboard, report, comparison, and admin views. |
| API | Node.js and Express. Authenticated REST endpoints, GitHub API client, analysis scheduling, audit logs, and PDFKit exports. |
| Data | MongoDB Atlas and Mongoose. User accounts, imported repository metadata, analysis runs, reports, audit events, and optional cached AI reviews. |
| Static analysis | ESLint and Espree in a Node worker for JavaScript and JSX. Flask with AST, Radon, and Pyflakes for Python. |

## Architecture and folders

```mermaid
flowchart LR
  Browser[React browser] -->|Cookie and CSRF header| API[Express API]
  API -->|Metadata, trees, blobs| GitHub[GitHub REST API]
  API -->|Job and report persistence| Atlas[(MongoDB Atlas)]
  API --> JS[JavaScript and JSX worker]
  API -->|Bounded source and service key| Flask[Local Flask service]
  Flask --> Worker[Python static analyzer process]
```

- `frontend/src` contains routes, layouts, pages, reusable components, theme, and API calls.
- `backend/src` contains HTTP routes, controllers, middleware, models, and analysis services. Automated tests live in `backend/tests`.
- `analysis-service` contains the Flask boundary, analysis worker, Python rules, and tests.
- `docs` contains architecture notes, verified screenshots, and the resume and interview guide.
- `start-all.bat` launches the PowerShell startup script, which checks existing listeners and verifies each service before continuing.

## Environment variables

| Service | Variable | Purpose |
| --- | --- | --- |
| Express | `PORT`, `NODE_ENV` | Listener port and runtime mode. Production mode uses secure session cookies. |
| Express | `MONGO_URI` | Atlas connection string selecting `codeinsight`. |
| Express | `JWT_SECRET`, `JWT_EXPIRES_IN` | Session signing secret and expiry. |
| Express | `CLIENT_URL` | Browser origin used for credentialed CORS. |
| Express | `ANALYSIS_SERVICE_URL` | Local Flask service base URL. |
| Express and Flask | `ANALYSIS_SERVICE_KEY` | Shared private key authenticating analysis requests. |
| Express | `GITHUB_TOKEN` | Optional server-side credential for GitHub API quota. |
| Express | `ENABLE_GEMINI_REVIEWS`, `GEMINI_API_KEY` | Optional server-side opt-in and credential for new Gemini API reviews. The browser shows cached reviews independently. |
| Flask | `PORT` | Local Python service port. |
| Browser | `VITE_API_URL` | Express API base URL. Vite exposes this value publicly. |

## API reference

Paths in this table use the `/api` prefix. Account sessions use an HTTP-only cookie. Send the CSRF token header with protected writes. Admin routes also require the admin role.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Check API, Atlas, and local Python service. |
| POST | `/auth/register`, `/auth/login`, `/auth/logout` | Create an account, issue a session, or invalidate a session. |
| GET | `/auth/me` | Read the current account. |
| PATCH | `/users/profile`, `/users/change-password` | Change account details or password. |
| GET | `/dashboard/stats`, `/dashboard/activity`, `/dashboard/languages` | Read account-scoped statistics and chart data. |
| POST | `/github/preview`, `/repositories/import` | Preview or import public repository metadata. |
| GET | `/repositories`, `/repositories/:id`, `/repositories/:id/branches`, `/repositories/:id/tree` | Browse owned repositories, branches, and file trees. Pass `branch` as a query parameter to select a tree. |
| POST / PATCH / DELETE | `/repositories/:id/refresh`, `/repositories/:id/bookmark`, `/repositories/:id` | Refresh metadata, set a bookmark, or remove an import and its local reports. |
| POST | `/analysis/run` | Queue an analysis and return its ID. |
| GET | `/analysis/history`, `/analysis/:id/status`, `/analysis/:id` | Read history, poll progress, or load the report view. |
| POST | `/analysis/:id/cancel` | Cancel an owned active run from the progress screen. |
| DELETE | `/analysis/:id` | Cancel an active run or delete a terminal run and its report. |
| GET | `/reports/:id/pdf`, `/reports/:id/json` | Download exports using the analysis ID. |
| POST | `/reports/compare` | Compare two owned reports from the same repository using `firstId` and `secondId`. |
| GET | `/admin/stats`, `/admin/users`, `/admin/repositories`, `/admin/analyses` | Monitor usage, accounts, repositories, and jobs. |
| PATCH | `/admin/users/:id/suspend`, `/admin/users/:id/reactivate` | Manage account status. |
| POST | `/admin/analyses/:id/cancel` | Cancel an active job and record an audit event. |
| GET | `/admin/system-health`, `/admin/ai-usage`, `/admin/activity-logs` | Monitor dependencies, cached AI review counts, and administrative actions. |
| GET | `/ai/review/:analysisId` | Read a previously cached optional review. |

Flask exposes `GET /health` and authenticated `POST /api/analyze` on its local port. Express checks the service identity and shared key before reporting Python readiness. If a running Flask instance predates this check, restart that CodeInsight service before starting the backend.

## Known limitations

- Public GitHub imports depend on GitHub API quota and complete tree responses.
- Analysis coverage applies to supported JS, JSX, and Python files. Skipped or failed files reduce coverage. Scores and comparisons can be unavailable.
- The local scheduler tracks active jobs in the Express process. Interrupted jobs are recovered as failed on backend restart.
- Reports store up to 1,500 findings and both exports use those stored findings. The PDF displays the GitHub login confirmed for the current configured connection, when available. Saved analyses do not record historical GitHub credential identity.
- Deployment and live Gemini verification are outside this local completion pass.

See the [resume and interview guide](docs/RESUME_AND_INTERVIEW.md) for a project description, technical bullets, architecture walkthrough, and 30 questions.
 
## Screenshots

[Desktop landing page in dark mode](docs/screenshots/landing-desktop.png) and [mobile registration in light mode](docs/screenshots/registration-mobile.png), captured from the local app in Chrome.
