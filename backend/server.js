import { once } from 'node:events';
import { createServer } from 'node:http';
import { backendHealth, backendService, claimBackendLease, reportExistingBackend } from './src/config/backend-lifecycle.js';

function logFailure(phase, error, EnvironmentError, port) {
 const types = ['Error', 'TypeError', 'RangeError', 'SyntaxError', 'MongoParseError',
  'MongoServerError', 'MongoServerSelectionError', 'MongoNetworkError'];
 const codes = ['EADDRINUSE', 'EACCES', 'EPERM', 'ENOTFOUND', 'ENODATA', 'ECONNREFUSED',
  'ETIMEDOUT', 'ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND', 'ERR_DLOPEN_FAILED', 'ERR_INVALID_URL'];
 const type = types.includes(error?.name) ? error.name : 'UnknownError';
 const code = typeof error?.code === 'number' || codes.includes(error?.code) ? error.code : undefined;
 const details = [type, code].filter(value => value !== undefined).join(', ');
 let hint = '';
 if (EnvironmentError && error instanceof EnvironmentError) hint = error.message;
 else if (code === 'EADDRINUSE') hint = `Port ${port} is already in use.`;
 else if (error?.syscall === 'querySrv') hint = 'Atlas DNS SRV lookup failed.';
 else if (type === 'MongoServerSelectionError') hint = 'Check Atlas availability, DNS, and the Atlas Network Access allowlist.';
 console.error(`Backend failure during ${phase} (${details}).${hint ? ` ${hint}` : ''}`);
}

let phase = 'loading environment configuration';
let EnvironmentError;
let port;
let lease;
let server;
let listenerReady;
let readyApp;
let database;
let stopAnalysisJobs;
let stopping = false;
let shutdownPromise;

const managed = process.argv.includes('--managed') && process.connected;
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
if (managed) {
 process.on('message', message => { if (message === 'shutdown') shutdown(); });
 process.on('disconnect', shutdown);
}

async function start() {
 const environment = await import('./src/config/env.js');
 EnvironmentError = environment.EnvironmentError;
 phase = 'validating the HTTP port';
 port = environment.getBackendPort();
 if (process.argv.includes('--check-existing')) {
  if (!await reportExistingBackend(port)) process.exitCode = 1;
  return;
 }
 if (!managed) {
  phase = 'claiming the backend instance';
  lease = await claimBackendLease(port);
  if (!lease) {
   if (!await reportExistingBackend(port, true)) process.exitCode = 1;
   return;
  }
 }
 if (stopping) return;

 phase = 'starting the HTTP listener';
 server = createServer((request, response) => {
  if (readyApp && !stopping) {
   readyApp(request, response);
   return;
  }
  response.writeHead(503, {'Content-Type':'application/json',Connection:'close'});
  response.end(JSON.stringify({success:false,data:{service:backendService,backend:'starting'},error:'CodeInsight is starting or restarting.'}));
 });
 server.listen(port);
 listenerReady = once(server, 'listening');
 try {
  await listenerReady;
 } catch (error) {
  if (error.code !== 'EADDRINUSE') throw error;
  if (!await reportExistingBackend(port)) process.exitCode = managed ? 2 : 1;
  return;
 }
 server.on('error', error => {
  logFailure('HTTP listener operation', error, undefined, port);
  process.exitCode = 1;
  shutdown();
 });
 if (stopping) return;

 phase = 'validating environment configuration';
 const env = environment.getEnvironment();
 phase = 'loading backend modules';
 database = await import('./src/config/db.js');
 const { default: app } = await import('./src/app.js');
 const analysis = await import('./src/services/analysis.service.js');
 stopAnalysisJobs = analysis.stopAnalysisJobs;
 if (stopping) return;

 phase = 'connecting to MongoDB Atlas';
 await database.connectDatabase(env.mongoUri);
 if (stopping) return;
 console.log('MongoDB Atlas connected to codeinsight');

 phase = 'recovering interrupted analysis jobs';
 await analysis.recoverInterruptedJobs();
 if (stopping) return;
 readyApp = app;
 const health = await backendHealth(port);
 if (stopping) return;
 if (health === 'healthy') {
  console.log(`CodeInsight backend is ready at http://localhost:${port}/api/health`);
 } else {
  console.warn(`CodeInsight opened port ${port}, but its health check failed. Check MongoDB and the Python analysis service.`);
 }
}

function closeHttp() {
 if (!server?.listening) return Promise.resolve();
 return new Promise(resolve => {
  const deadline = setTimeout(() => server.closeAllConnections(), 5000);
  server.close(() => {
   clearTimeout(deadline);
   resolve();
  });
 });
}

function shutdown() {
 if (shutdownPromise) return shutdownPromise;
 stopping = true;
 shutdownPromise = (async () => {
  await listenerReady?.catch(() => {});
  const httpClosed = closeHttp();
  await startup.catch(() => {});
  await httpClosed;
  try {
   try {
    await stopAnalysisJobs?.();
   } finally {
    await database?.disconnectDatabase();
   }
   if (readyApp) console.log('CodeInsight HTTP listener and MongoDB connection closed.');
  } catch (error) {
   logFailure('backend shutdown', error);
   process.exitCode = 1;
  } finally {
   if (lease) await new Promise(resolve => lease.close(resolve));
   if (managed && process.connected) process.disconnect();
  }
 })();
 return shutdownPromise;
}

const startup = start();
try {
 await startup;
 if (!readyApp || stopping) await shutdown();
} catch (error) {
 logFailure(phase, error, EnvironmentError, port);
 process.exitCode = 1;
 await shutdown();
}
