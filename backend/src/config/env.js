import 'dotenv/config';
export class EnvironmentError extends Error {}

export function getBackendPort() {
 const port = Number(process.env.PORT || 5000);
 if (!Number.isInteger(port) || port < 1 || port > 65535) throw new EnvironmentError('PORT must be an integer from 1 to 65535');
 return port;
}

export function getEnvironment() {
 const required = ['MONGO_URI','JWT_SECRET','ANALYSIS_SERVICE_KEY'];
 const missing = required.filter(k => !process.env[k] || /<|>|PLACEHOLDER/i.test(process.env[k]));
 if (missing.length) throw new EnvironmentError(`Missing or placeholder environment variables: ${missing.join(', ')}`);
 const mongoUri = process.env.MONGO_URI;
 if (!mongoUri.startsWith('mongodb+srv://')) throw new EnvironmentError('MONGO_URI must use MongoDB Atlas');
 let atlasUrl;
 try {
  atlasUrl = new URL(mongoUri);
 } catch {
  throw new EnvironmentError('MONGO_URI is not a valid Atlas connection URL');
 }
 if (atlasUrl.pathname !== '/codeinsight') throw new EnvironmentError('MONGO_URI must select codeinsight');
 return {port:getBackendPort(), mongoUri};
}
