import { once } from 'node:events';
import { createServer } from 'node:net';
import { createSocket } from 'node:dgram';
import { setTimeout as delay } from 'node:timers/promises';

export const backendService = 'codeinsight-backend';

export async function claimBackendLease(port) {
 const name = `${backendService}-${port}`;
 // A pathname socket can survive a crash. Use a kernel-owned loopback lease
 // on platforms without Windows named pipes or Linux abstract sockets.
 if (!['win32', 'linux'].includes(process.platform)) {
  const socket = createSocket('udp4');
  try {
   socket.bind({port,address:'127.0.0.1',exclusive:true});
   await once(socket,'listening');
   return socket;
  } catch (error) {
   socket.close();
   if (error.code === 'EADDRINUSE') return null;
   throw error;
  }
 }
 const address = process.platform === 'win32' ? `\\\\.\\pipe\\${name}`
  : `\0${name}`;
 const lease = createServer(socket => socket.end());
 lease.listen(address);
 try {
  await once(lease, 'listening');
  return lease;
 } catch (error) {
  if (error.code === 'EADDRINUSE') return null;
  throw error;
 }
}

async function probe(host, port) {
 try {
  const response = await fetch(`http://${host}:${port}/api/health`, {
   signal: AbortSignal.timeout(3500), redirect: 'error'
  });
  if (![200, 503].includes(response.status)) return null;
  const { data } = await response.json();
  // Recognize the old health response during upgrades from an already-running backend.
  const legacy = data?.backend === 'running' && ['connected', 'disconnected'].includes(data.mongodb)
   && ['connected', 'unavailable'].includes(data.python) && Number.isInteger(data.uptimeSeconds)
   && typeof data.timestamp === 'string';
  if (data?.service !== backendService && !legacy) return null;
  if (response.ok && data.backend === 'running' && data.mongodb === 'connected' && data.python === 'connected') return 'healthy';
  return data.backend === 'starting' ? 'starting' : 'degraded';
 } catch {
  return null;
 }
}

export async function backendHealth(port) {
 const results = await Promise.all([probe('127.0.0.1', port), probe('[::1]', port)]);
 return ['healthy', 'degraded', 'starting'].find(status => results.includes(status));
}

export async function reportExistingBackend(port, leaseHeld = false) {
 let status = await backendHealth(port);
 const deadline = Date.now() + 10000;
 while ((status === 'starting' || (!status && leaseHeld)) && Date.now() < deadline) {
  await delay(500);
  status = await backendHealth(port);
 }
 if (status === 'healthy') {
  console.log(`Reusing the healthy CodeInsight backend at http://localhost:${port}/api/health.`);
  return true;
 }
 if (status === 'degraded') {
  console.error(`CodeInsight on port ${port} failed its dependency health check. Check MongoDB and the Python analysis service in the existing backend terminal.`);
  return false;
 }
 if (status === 'starting' || leaseHeld) {
  console.error(`CodeInsight did not become healthy on port ${port} while waiting for startup or restart. Check the existing backend terminal.`);
  return false;
 }
 console.error(`Port ${port} is occupied by a listener that did not identify itself as CodeInsight. Run netstat -ano | findstr :${port} to find its PID, then close it manually if appropriate or inspect its terminal. No process was stopped.`);
 return false;
}
