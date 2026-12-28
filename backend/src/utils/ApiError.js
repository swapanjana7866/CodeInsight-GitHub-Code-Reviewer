export class ApiError extends Error { constructor(statusCode, message) { super(message); this.statusCode = statusCode; this.expose = statusCode < 600; } }
