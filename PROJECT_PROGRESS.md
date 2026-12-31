# CodeInsight progress

## Local completion audit, 2026-12-31

- [x] Checked repository URL validation, default branches, nested file discovery, exclusion counts, and source preflight. The explorer and new reports now expose exclusion counts.
- [x] Fixed Python readiness to check the service key and split requests by encoded JSON size. Missing aggregate metrics now stay unavailable while measured zero is preserved. Scoring formulas and thresholds were retained.
- [x] Checked authentication, cookies, CSRF, CORS, rate limits, session invalidation, report ownership, admin authorization, audit events, and interrupted-job recovery with automated tests.
- [x] Kept local review independent and made new Gemini requests opt-in on the backend. Cached reviews remain accessible. Live Gemini was outside verification.
- [ ] Exhaustive browser coverage of all signed-in screens and failure states remains open.

| Verification | Result |
| --- | --- |
| Backend suite | 53 passed |
| Python suite | 4 passed |
| Frontend production build | Passed |
| Windows startup | Default ports 5173/5000/5001, authenticated Flask readiness, duplicate backend exclusion, and startup after the test-owned backend exited passed with an isolated database. |
| Chrome mobile smoke | Registration at 390 px, dark/light themes, protected-route redirect, and five signed-in routes passed with local test responses. |
| Live JavaScript | `jonschlinkert/is-number`, branch `master`, 4 of 4 files, score 80.3, 18 findings |
| Live Python | `pallets/markupsafe`, branch `main`, 11 of 12 files, score 91.1, 89 findings. One empty file was skipped. |
| Live report workflow | GitHub import, tree, persistence, repeat analysis, PDF/JSON, history, comparison, ownership, cancellation, and admin operations passed in the Atlas test database. |

## Separate local and Gemini review views

- Local findings and explanations remain visible by default. PDF and JSON exports still use their existing endpoints.
- The separate Gemini AI Review panel starts collapsed. Opening it reads the saved review through the existing authenticated GET endpoint. It displays the summary, recommendations and generation date when present. Loading, unavailable and request-error messages stay inside the panel.
- Backend tests passed (40 of 40) and the Vite production build passed. Chrome checks with intercepted fixture responses covered dark desktop and light mobile layouts, local findings and explanations, the default collapsed state and deferred request, showing and hiding, cached content and date, empty and error states, retry, and both download buttons.
- The browser checks recorded only GET requests for Gemini review data. No live Gemini requests, stored fixture reviews, credential changes or deployment were made.

## Completion pass, 2026-12-24

- Added the account-scoped average security score and included partial reports in finished analysis statistics. The dashboard totals findings from run metadata and uses stored report aggregates for critical counts.
- Reports now show analyzed and skipped paths, coverage, scoring limitations, complexity, documentation and duplication metrics. Findings can be grouped, sorted, searched, filtered and inspected in a keyboard-accessible local explanation dialog.
- Comparison displays previous and current score bars, numeric deltas, categories and coverage. Fixed severity ordering for informational findings and added a regression test.
- Exposed repository language and sorting controls, analysis date and score filters, and audit target and sort filters. Admin endpoints continue to enforce roles server-side.
- Added an owner cancellation endpoint and progress-page action with CSRF and ownership checks. Completed reports are retained when cancellation arrives after completion.
- The UI clearly reports the Gemini pause and can show previously cached reviews. The Gemini integration and credentials were left unchanged.
- Removed numbers from marketing examples, expanded startup diagnostics, captured local screenshots, and added a resume and interview guide with 30 questions.

### Verification for this pass

| Check | Result |
| --- | --- |
| Node backend suite | 40 passed, including JavaScript/JSX analysis, sessions, password changes, CORS, CSRF, ownership, rate limiting, redaction, and severity ordering |
| Python suite | 4 passed, including source parsing without execution |
| Vite production build | Passed |
| Live Atlas, Flask, and GitHub integration | Real public JavaScript and Python imports, report persistence, score and category comparisons, file tree, admin filters and operations, owner cancellation and completed-report preservation, exports and deletion using disposable accounts |
| Chrome | Dark desktop, light mobile, tablet route protection, and fixture-based report, comparison, local explanation focus, and progress cancellation checks |
| Windows launcher | Confirmed existing services were healthy and reused them |

Browser evidence covers Chromium at three viewport sizes. JSX was verified using the automated analyzer fixture. Public GitHub service availability and repository limits still affect coverage. Deployment, other browser engines, and Gemini live requests are outside this verification.

## Local stabilization and verification, 2026-12-24

- Fixed the public health handler and made admin health report measured Atlas and Flask states. The Windows launcher reached healthy Python, Express, and Vite services.
- Added a separate analysis status request limit, job IDs in resumable progress URLs, and guards against simultaneous starts. Completion saves the analysis and report in one MongoDB transaction. Cancellation updates active jobs conditionally so a cancelled job cannot publish a report.
- Connected the Reports page to paginated saved reports, added finding search and severity filters, repaired score presentation and comparison coverage, and enabled older reports in the comparison picker. Missing scores display as unavailable, and numeric zero is preserved.
- Corrected admin navigation and enforced the role at every admin route. Added CSRF checks to suspension and reactivation, wired repository score filtering to the latest finished analysis, and added user and audit pagination and filters.
- Split large routes into lazy imports, removed unused placeholder pages, debounced and cancelled superseded list requests, and fixed file-tree expansion, preview invalidation, export button state, text wrapping, and logout navigation.
- Verified JWT sessions, bcrypt, HTTP-only cookies, development CORS, authentication rate limiting, CSRF, and ownership. New passwords respect bcrypt's 72-byte UTF-8 limit. Static analyzers parse repository source without executing it, with secrets and service credentials kept in the backend environment.

### Results

| Check | Result |
| --- | --- |
| Backend automated tests | 39 passed |
| Python tests | 4 passed |
| Vite production build | Passed, with no large-chunk warning |
| Live API workflow | Passed against public GitHub, local Flask, and Atlas `codeinsight_test`. JavaScript returned 18 findings and a score of 80.3. Python returned 89 findings and a score of 91.1. Verified duplicate-submission rejection, persisted reports, exports, comparison, role gates, admin operations, health, and cascading deletion. |
| Chrome at 390 px | Passed for account workflows, protected routes, repository import and file tree, JavaScript analysis, report history and findings, rule-based explanations, comparison and finding details, actual PDF/JSON downloads, and all seven admin pages. No console errors or warnings were recorded in this smoke test. |

Live verification uses disposable test accounts and source from real public repositories. The account and repository records created for testing are cleaned up. Admin mutations were exercised through the API. Browser coverage is a focused smoke test, with one browser and one viewport. Gemini remains on hold. No deployment or push was run.

## Earlier development notes

Updated 2026-12-23. Persistent administrative audit logging is implemented.

Created `backend/src/models/AdminAuditLog.js`, `backend/src/services/audit.service.js`, and `backend/tests/audit.test.js`. User suspension and reactivation now write sanitized audit records. `/api/admin/activity-logs` reads MongoDB records with newest-first pagination and administrator projection. Sensitive words are redacted and credentials/request bodies are not stored.

Verification: backend suite 34/34 passed, including audit sanitization and persistence. Frontend build and Python results remain from the previous run.

Updated continuation: finding-difference service is now integrated into POST /api/reports/compare with structured summaries and sanitized finding records. Node syntax checks pass for the comparison controller and diff service. Frontend comparison enhancements, AI modal/local fallback, and automated verification remain blocked by the environment's Windows spawn EPERM issue.

The AI explanation modal is now integrated into the analysis report finding list with per-finding selection, consent-gated requests, local explanations, and focus restoration. Local rule coverage was extended for duplicate code, credential exposure, missing documentation, and unused imports.
The advanced comparison page is now connected to `/dashboard/compare` through `App.jsx`. Added reusable comparison and initial admin repository filter/drawer/pagination components. Runtime build verification remains blocked by Windows spawn EPERM.
Admin repository and analysis pages now consume their real endpoints with loading/error/empty states, pagination, filters, repository details drawer, and protected cancellation confirmation. Activity logs, AI usage, and system health retain refreshable operational views.
Added advanced activity-log filters and expandable sanitized descriptions. System health now polls every 30 seconds, shows last-checked time and measured RSS memory. Remaining Phase 4 visual redesign is not started.
Phase 4 initial UI pass: landing feature messaging now reflects implemented capabilities rather than phase placeholders. Full design-system and page-by-page redesign remains incomplete.
Added reusable UI primitives (`Button`, `Card`, `LoadingSkeleton`, `EmptyState`, `PageHeader`) and a separate design stylesheet with accessible focus states, light/dark surface colors, shadows, and filter styling. Full landing/auth/dashboard redesign remains incomplete.
Reviewed landing and authentication pages; existing layouts already provide responsive navigation, theme toggle, split authentication panels, password visibility, validation, and loading states. No destructive rewrite was made. Additional full visual redesign remains outstanding.
Improved `DashboardLayout.jsx` with dynamic page titles based on the active route while preserving protected navigation, responsive drawer behavior, profile menu, theme toggle, and logout flow.
Completed a substantial landing-page redesign: responsive navigation, two-column hero, illustrative analysis dashboard preview, eight capability cards, four-step workflow, technology stack, CTA, footer, and responsive dark/light styling.
Completed a focused authentication redesign: split-screen branding panel with code preview, benefit lists, inline email/password validation, independent password visibility controls, password-strength feedback, confirmation validation, loading spinners, disabled submission, and preserved existing auth APIs/navigation.
Enhanced the main dashboard with personalized header actions, refresh and date-range activity selection, six real-data statistic cards including total/critical findings, language distribution, and improved recent repository/analysis sections. Dashboard stats/activity controllers now provide user-scoped finding totals and validated 7–90 day activity windows.
Repository management remains connected to real import, preview, bookmark, refresh, delete, details, tree, and analysis routes. The requested broader repository-card redesign and advanced backend filtering are still incomplete.
Added a dedicated real-time analysis progress page at `/dashboard/analysis/run/:id`, connected through `App.jsx`. It polls the authenticated status endpoint every three seconds, stops on terminal states, cancels obsolete requests, and displays actual lifecycle stages, progress, coverage, file counts, and errors.

Local completion pass: explicit analysis launch, comparison coverage safeguards and a health-aware Windows launcher were implemented. Verification: 16 isolated backend tests and 4 Python tests passed. The production frontend build passed with subprocess approval and a large-chunk warning. The full backend attempt was stopped without a result. Browser workflows and launcher startup remain unverified. Gemini remains on hold.
