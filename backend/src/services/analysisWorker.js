import {parentPort,workerData} from 'node:worker_threads';
import {analyzeJavaScript} from './jsAnalyzer.service.js';
import {detectDuplicates} from './duplicate.service.js';
try{const results=[];for(const file of workerData.files){if(/\.(js|jsx)$/i.test(file.path))results.push({path:file.path,...await analyzeJavaScript(file.path,file.content)})}const duplicates=detectDuplicates(workerData.files);parentPort.postMessage({results,duplicates})}catch{parentPort.postMessage({error:'JavaScript analysis failed'})}
