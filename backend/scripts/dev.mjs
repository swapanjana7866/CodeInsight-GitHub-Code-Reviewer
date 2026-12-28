import { fork } from 'node:child_process';
import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { backendHealth, claimBackendLease, reportExistingBackend } from '../src/config/backend-lifecycle.js';

const inheritedEnv = {...process.env};
const { getBackendPort } = await import('../src/config/env.js');
const port = getBackendPort();
const root = new URL('../', import.meta.url);
const entry = fileURLToPath(new URL('server.js', root));

function watchBackend(lease) {
 let current;
 let debounce;
 let stopping = false;
 let restarting = false;
 let queued = false;
 const watchers = [];

 function launch() {
  const child = fork(entry, ['--managed'], {
   cwd: fileURLToPath(root), windowsHide: true, env: {...inheritedEnv, PORT:String(port)}
  });
  const run = {child, stopping:false};
  current = run;
  run.exited = new Promise(resolve => {
   child.once('error', error => {
    console.error(`Could not start the backend child process (${error.code || error.name}).`);
    resolve(1);
   });
   child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
  void run.exited.then(code => {
   if (current === run) current = undefined;
   if (run.stopping || stopping) return;
   if (code === 0 || code === 2) {
    if (code === 2) process.exitCode = 1;
    void shutdown();
   }
   else console.warn('Backend stopped. The development runner is waiting for a file change.');
  });
 }

 async function stopChild() {
  const run = current;
  if (!run) return;
  if (run.stopping) return run.exited;
  run.stopping = true;
  if (run.child.connected) run.child.send('shutdown', () => {});
  const deadline = setTimeout(() => {
   console.warn('Backend shutdown timed out. Stopping the child process owned by this development runner.');
   run.child.kill();
  }, 30000);
  try {
   await run.exited;
  } finally {
   clearTimeout(deadline);
  }
 }

 async function restart() {
  if (stopping) return;
  if (restarting) {
   queued = true;
   return;
  }
  restarting = true;
  try {
   console.log('Backend files changed. Restarting CodeInsight...');
   await stopChild();
   if (!stopping) launch();
  } finally {
   restarting = false;
   if (queued) {
    queued = false;
    scheduleRestart();
   }
  }
 }

 function scheduleRestart() {
  if (stopping) return;
  clearTimeout(debounce);
  debounce = setTimeout(() => void restart().catch(fail), 200);
 }

 async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearTimeout(debounce);
  for (const watcher of watchers) watcher.close();
  await stopChild();
  await new Promise(resolve => lease.close(resolve));
  if (process.connected) process.disconnect();
 }

 function fail(error) {
  console.error(`Backend development runner failed (${error.code || error.name}).`);
  process.exitCode = 1;
  void shutdown();
 }

 process.on('SIGINT', shutdown);
 process.on('SIGTERM', shutdown);
 if (process.connected) {
  process.on('message', message => { if (message === 'shutdown') void shutdown(); });
  process.on('disconnect', shutdown);
 }
 try {
  watchers.push(watch(new URL('src/', root), {recursive:true}, scheduleRestart));
  watchers.push(watch(root, (_event, filename) => {
   if (['server.js', '.env', 'package.json'].includes(filename)) scheduleRestart();
  }));
  for (const watcher of watchers) watcher.on('error', fail);
  launch();
 } catch (error) {
  fail(error);
 }
}

const lease = await claimBackendLease(port);
if (!lease) {
 if (!await reportExistingBackend(port, true)) process.exitCode = 1;
} else if (await backendHealth(port)) {
 try {
  if (!await reportExistingBackend(port)) process.exitCode = 1;
 } finally {
  await new Promise(resolve => lease.close(resolve));
 }
} else {
 watchBackend(lease);
}
