# CodeInsight resume and interview guide

## Resume project description

Built CodeInsight, a React, Express, MongoDB Atlas, and Python application that reviews public GitHub repositories. The application runs bounded static analysis for JavaScript, JSX, and Python, stores evidence-backed findings and quality scores, and lets users compare and export reports. It also provides a role-protected admin workspace for monitoring jobs, managing accounts, and reviewing audit events.

## Five technical resume bullets

- Built a React workspace for GitHub import, file browsing, resumable analysis progress, searchable findings, and PDF and JSON report exports.
- Integrated ESLint and Espree with a Node worker and Python AST, Radon, and Pyflakes with a local Flask service to inspect repository source without executing it.
- Persisted analysis lifecycle state and reports in MongoDB Atlas, publishing completion and its report in one transaction.
- Implemented HTTP-only JWT sessions, bcrypt password hashing, CSRF checks, ownership checks, rate limits, and administrator role checks with audit logging.
- Built coverage-aware report comparisons and verified real JavaScript and Python runs, report persistence, exports, and admin operations with disposable test accounts.

## Architecture and workflow

### Frontend

React Router separates guest, authenticated, and administrator screens. The auth provider restores the session through `/api/auth/me`. The API client sends cookies and adds the CSRF header to protected writes. Users preview a repository, import its metadata, and browse the file tree. Starting a review returns an analysis ID. The progress route keeps that ID in its URL and polls the owned job. Once processing finishes, the report shows quality and category scores, coverage, analyzed and skipped files, duplicate blocks, and filterable findings. The explanation dialog uses the selected finding's rule and persisted recommendation. The comparison picker limits current reports to the same repository as the baseline.

### Backend

Express validates input and authorizes each operation before controllers act on MongoDB or GitHub. The scheduler creates a pending analysis, fetches the repository commit and tree, and collects bounded supported source. A Node worker analyzes JavaScript and JSX. A local authenticated Flask endpoint submits Python data to a worker process for AST-based checks and metrics. The backend combines findings, coverage, and scores and commits a report and terminal job status together. The export endpoints read an owned report and serialize JSON or stream a PDF. The comparison endpoint reads two owned reports, checks repository and scoring compatibility, and classifies findings. The admin API queries application data and records administrative mutations in MongoDB.

## 30 project-specific interview questions and answers

1. **What user problem does CodeInsight solve?** It gives developers a repeatable review of a public repository, surfaces specific issues and evidence, and makes two reviews easy to compare.
2. **Why use both Express and Flask?** Express owns the web API and workflow. Flask exposes Python parsing and analysis tools through a small local service boundary.
3. **What is stored in MongoDB?** Users, imported repository metadata, analysis state, report evidence, optional cached AI reviews, and admin audit events.
4. **What is discarded after a run?** Complete source blobs are transient analyzer inputs. The report retains paths, findings, metrics, and commit metadata.
5. **How does GitHub import work?** The API validates a direct public GitHub repository URL, fetches metadata, and stores an import scoped to the account.
6. **How are duplicate imports handled?** Repository-level uniqueness is scoped to the user and repository identity. A second matching import receives a conflict response.
7. **What identifies the reviewed source?** A run records the GitHub commit SHA and collects source from its tree.
8. **How are larger repositories handled?** The collector bounds file count, per-file bytes, and total bytes. Coverage records skips and incomplete trees.
9. **How is JavaScript and JSX analyzed?** A Node worker uses application-provided ESLint rules and Espree parsing, with JSX grammar enabled.
10. **How is Python analyzed?** A Flask worker parses ASTs and uses Radon and Pyflakes for metrics and lint-style findings.
11. **How do you keep untrusted code from running?** The analyzers receive source text and parse it. They use application-owned configuration and avoid importing or running repository modules.
12. **Which lifecycle states are stored?** Pending, fetching, analyzing, scoring, completed, partially completed, failed, and cancelled.
13. **How can users resume progress after reload?** The frontend keeps the analysis ID in the progress URL and queries its ownership-protected status endpoint.
14. **How do you avoid double starts?** Client controls prevent repeat clicks and the backend reserves an account during scheduling and checks for in-flight jobs.
15. **What happens when an analysis is cancelled?** The backend conditionally changes active job state, signals the worker where available, and prevents a cancelled job from publishing a completed report.
16. **Why use a transaction for completion?** It coordinates the terminal analysis update with report creation so clients can see a consistent completed result.
17. **How is coverage computed?** The report records supported, downloaded, analyzed, failed, and skipped files. Coverage is successful analyses divided by the supported file count when that count exists.
18. **How is an unavailable score modeled?** It is persisted as null when the coverage or category evidence is insufficient. Numeric zero remains a valid computed score.
19. **What are the score categories?** Security, maintainability, code quality, complexity, and documentation. The scoring version and explanation record the method.
20. **What makes a report comparison valid?** Both reports must belong to the current user and repository. Numeric changes also require compatible score versions and adequate coverage.
21. **How are findings matched across runs?** The diff pairs findings by rule and source location with logic for line movement and duplicates, then surfaces unchanged, new, resolved, and severity-changed results.
22. **Why are some changes marked uncertain?** A file missing from an incomplete analysis could explain the absence of a finding, so the app avoids claiming resolution.
23. **How do PDF and JSON exports differ?** JSON contains stored structured evidence. The PDF presents a bounded summary suitable for reading and sharing.
24. **How is a user session protected?** The backend signs a JWT and stores it in an HTTP-only cookie. Passwords are hashed with bcrypt.
25. **Why are ownership and role checks separate concerns?** Account-scoped resources require an owner match. Operational endpoints require the administrator role.
26. **How do CSRF and CORS fit together?** CORS controls which browser origins can read credentialed responses. The CSRF header supplies proof for protected state changes.
27. **What is logged when an admin takes action?** Sanitized action, target, result, administrator identity, and timestamp persist for audit review.
28. **How does the app work during the Gemini pause?** Static analysis and reports use stored evidence. Finding explanations use local rules, and cached optional provider reviews have a separate label.
29. **How did you verify the project locally?** I ran the Node and Python suites, Vite production build, isolated GitHub-to-Atlas workflow, and Chrome checks at desktop, tablet, and mobile sizes.
30. **What would you change for multiple API instances?** Move scheduling and reservations into a durable shared queue with worker leases and idempotent writes, then extend operational tests for restart and failover.
