# CodeInsight architecture

The [README architecture diagram](../README.md#architecture-and-folders) shows the services and API boundaries. The [resume and interview guide](RESUME_AND_INTERVIEW.md#architecture-and-workflow) traces authenticated browser requests, source collection, analyzers, persistence, comparison, and exports.

Analysis state lives in MongoDB. Active worker reservations and cancellation signals live in the local Express process. This version supports the single-instance Windows launcher. After an interruption, startup recovery marks in-flight work as failed.

GitHub source collection uses public repository metadata and bounded tree and blob requests. The isolated analyzers use static parsing and app-owned rules. Authentication, ownership, and CSRF protect user changes. Admin roles and audit events cover administrative actions. Flask requires a shared service key for analyzer requests.
