import mongoose from 'mongoose';
import axios from 'axios';
import {Worker} from 'node:worker_threads';
import Analysis from '../models/Analysis.js';
import Report from '../models/Report.js';
import Repository from '../models/Repository.js';
import {fetchMetadata,collectSourceFiles,githubGet,inspectBranch} from './github.service.js';
import {ApiError} from '../utils/ApiError.js';
import {scoreAnalysis} from './scoring.service.js';
const active=new Map();
const starting=new Map();
const shutdownSignal=new AbortController();
export const working=['pending','fetching','analyzing','scoring'];
const safeError=(error,fallback='Analysis failed; check service availability and retry')=>error instanceof ApiError?error.message:fallback;
function check(signal){if(signal?.aborted)throw new ApiError(504,'Analysis timed out or was cancelled')}
function jsAnalyze(files,signal){return new Promise((resolve,reject)=>{const worker=new Worker(new URL('./analysisWorker.js',import.meta.url),{workerData:{files},env:{},resourceLimits:{maxOldGenerationSizeMb:256,stackSizeMb:4}});let settled=false;const end=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);worker.terminate().catch(()=>{});error?reject(error):resolve(value)};const abort=()=>end(new ApiError(504,'Analysis timed out or was cancelled'));const timer=setTimeout(()=>end(new ApiError(504,'JavaScript analyzer timed out')),30000);signal?.addEventListener('abort',abort,{once:true});worker.on('message',m=>m.error?end(new ApiError(502,m.error)):end(null,m));worker.on('error',()=>end(new ApiError(502,'JavaScript analyzer failed')));worker.on('exit',()=>end(new ApiError(502,'JavaScript analyzer stopped before returning results')))})}
async function pythonAnalyze(files,signal){if(!files.length)return {results:[]};const url=process.env.ANALYSIS_SERVICE_URL||'http://127.0.0.1:5001';try{const response=await axios.post(`${url}/api/analyze`,{files},{headers:{'X-Service-Key':process.env.ANALYSIS_SERVICE_KEY},timeout:25000,maxBodyLength:6*1024*1024,signal});if(!Array.isArray(response.data?.results)||response.data.results.length!==files.length)throw new Error('Invalid analysis response');return response.data}catch(error){const status=error.response?.status;if(status===401)throw new ApiError(502,'Python analysis service rejected the configured service key');if(status===400||status===413)throw new ApiError(502,'Python analysis service rejected the file batch');if(status===504||error.code==='ECONNABORTED')throw new ApiError(504,'Python analysis worker timed out');throw new ApiError(502,'Python analysis service unavailable or worker failed')}}
function compactFinding(f){const description=String(f.description||'Finding').replace(/(['"`])[^'"`]{20,}\1/g,'[redacted]').slice(0,500);return {filePath:String(f.filePath||'').slice(0,300),line:Number(f.line)||1,column:Number(f.column)||1,ruleId:String(f.ruleId||'unknown').slice(0,100),category:String(f.category||'maintainability').slice(0,50),severity:String(f.severity||'low').toLowerCase(),description,improvement:String(f.improvement||'Review this finding.').slice(0,500),source:String(f.source||'static').slice(0,40),confidence:String(f.confidence||'medium').slice(0,20)}}
export async function recoverInterruptedJobs(){await Analysis.updateMany({status:{$in:working}},{status:'failed',errorMessage:'Analysis interrupted by server restart',finishedAt:new Date()})}
export async function startAnalysis(userId,repositoryId,requestedBranch,requestSignal) {
 if(!mongoose.isValidObjectId(repositoryId)) throw new ApiError(400,'Invalid repository ID');
 const repo=await Repository.findOne({_id:repositoryId,userId});
 if(!repo) throw new ApiError(404,'Repository not found');
 if(shutdownSignal.signal.aborted) throw new ApiError(503,'The backend is restarting. Try again shortly.');
 const account=String(userId);
 if(starting.has(account)) throw new ApiError(409,'An analysis is already starting for this account');
 if(active.size+starting.size>=2) throw new ApiError(429,'Analysis workers are busy; try again shortly');
 let finishStarting;
 starting.set(account,new Promise(resolve=>{finishStarting=resolve;}));
 try {
  if(await Analysis.exists({userId,status:{$in:working}})) throw new ApiError(409,'An analysis is already in progress for this account');
  const signals=[AbortSignal.timeout(45000),shutdownSignal.signal];
  if(requestSignal) signals.push(requestSignal);
  const preflightSignal=AbortSignal.any(signals);
  const get=path=>githubGet(path,undefined,preflightSignal);
  const snapshot=await inspectBranch(repo.repositoryUrl,requestedBranch,get);
  if(!snapshot.supportedCount) {
   if(snapshot.truncated) throw new ApiError(502,'GitHub returned an incomplete file tree. Refresh the branch and retry.');
   throw new ApiError(422,'No analyzable source files in this branch.');
  }
  const source=await collectSourceFiles(snapshot.owner,snapshot.repositoryName,snapshot.treeSHA,get,preflightSignal,snapshot);
  if(!source.files.length) {
   const reason=source.skipped[0]?.reason;
   throw new ApiError(422,`No analyzable source content in this branch.${reason?` ${reason}.`:''}`);
  }
  check(preflightSignal);
  const {branch,commitSHA,treeSHA}=snapshot;
  const job=await Analysis.create({userId,repositoryId,branch,commitSHA,treeSHA,status:'pending',progress:0,startedAt:new Date()});
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),180000);
  const work=new Promise(resolve=>setImmediate(resolve))
   .then(()=>processAnalysis(job._id,{signal:controller.signal,snapshot,source})).catch(()=>{});
  active.set(String(job._id),{controller,timer,work});
  return job;
 } finally {
  starting.delete(account);
  finishStarting();
 }
}

export async function stopAnalysisJobs() {
 shutdownSignal.abort();
 await Promise.all(starting.values());
 const jobs=[...active.values()];
 for(const {controller} of jobs) controller.abort();
 await Promise.all(jobs.map(({work})=>work));
}
function emptyAnalysisMessage(source, analyzed, sourceLines, branch) {
 if(!source.supportedCount) {
  if(source.incompleteTree) return 'GitHub returned an incomplete file tree and no supported source files were found in it.';
  if(source.totalTreeFiles===0) return `The branch (${branch}) has an empty Git tree.`;
  return `No supported source files (.js, .jsx, .py) were found on the branch (${branch}). Check that the source files are committed to that branch, then retry.`;
 }
 if(!source.files.length) return 'No supported source files could be downloaded. See skipped files for details.';
 if(!analyzed) return 'None of the downloaded source files could be analyzed. See file results for details.';
 if(!sourceLines) return 'The analyzed files contained no source lines eligible for scoring.';
 return '';
}

function fileMetrics(result) {
 const entry={path:result.path,language:/\.py$/i.test(result.path)?'Python':'JavaScript',...result.metrics,failed:result.failed};
 if(result.failed) entry.errorMessage=result.errorMessage||result.findings?.[0]?.description||'Static analysis failed.';
 return entry;
}

function failedResults(failures, jsFiles, pyFiles) {
 return failures.flatMap(({service,reason})=>{
  const files=service==='javascript'?jsFiles:pyFiles;
  return files.map(({path})=>({path,failed:true,errorMessage:reason}));
 });
}

export async function processAnalysis(analysisId,{signal,snapshot,source:preflightSource,metadata=fetchMetadata,collect=collectSourceFiles,analyzeJs=jsAnalyze,analyzePython=pythonAnalyze}={}){
 try{
 const analysis=await Analysis.findById(analysisId);
 if(!analysis||!working.includes(analysis.status))return;
 const repo=await Repository.findOne({_id:analysis.repositoryId,userId:analysis.userId});
 if(!repo)throw new ApiError(404,'Repository not found');
 check(signal);
 
 await Analysis.updateOne({_id:analysisId,status:{$in:working}},{status:'fetching',progress:10});
 const get=path=>githubGet(path,undefined,signal);
 const pinned=analysis.branch&&analysis.commitSHA&&analysis.treeSHA?{
  owner:repo.owner,repositoryName:repo.repositoryName,defaultBranch:repo.defaultBranch,
  branch:analysis.branch,commitSHA:analysis.commitSHA,treeSHA:analysis.treeSHA
 }:null;
 const meta=snapshot??pinned??await metadata(repo.repositoryUrl,get,true);
 const branch=meta.branch??meta.defaultBranch??repo.defaultBranch;
 console.info('[Analysis] GitHub revision',JSON.stringify({
  analysisId:String(analysisId),branch,defaultBranch:meta.defaultBranch??repo.defaultBranch,commitSHA:meta.commitSHA,treeSHA:meta.treeSHA
 }));
 check(signal);
 
 const source=preflightSource??await collect(meta.owner,meta.repositoryName,meta.treeSHA,get,signal,snapshot);
 console.info('[Analysis] Source discovery',JSON.stringify({
  analysisId:String(analysisId),totalFiles:source.totalTreeFiles,supportedFiles:source.supportedCount,
  exclusions:source.exclusions,downloadedFiles:source.files.length,skippedFiles:source.skipped.length,
  incompleteTree:source.incompleteTree
 }));
 check(signal);
 
 if((snapshot&&branch===meta.defaultBranch)||(!snapshot&&!pinned)) await Repository.updateOne({_id:repo._id,userId:analysis.userId},{$set:{defaultBranch:meta.defaultBranch??repo.defaultBranch,commitSHA:meta.commitSHA,treeSHA:meta.treeSHA,lastSyncedAt:new Date()}});
 await Analysis.updateOne({_id:analysisId,status:{$in:working}},{branch,treeSHA:meta.treeSHA,commitSHA:meta.commitSHA,status:'analyzing',progress:45});
 const jsFiles=source.files.filter(f=>/\.(js|jsx)$/i.test(f.path)),pyFiles=source.files.filter(f=>/\.py$/i.test(f.path));
 const [js,py]=await Promise.allSettled([source.files.length?analyzeJs(source.files,signal):null,analyzePython(pyFiles,signal)]);
 check(signal);
 
 const results=[...(js.value?.results??[]),...(py.status==='fulfilled'?py.value.results.map((x,i)=>({path:pyFiles[i].path,...x})):[])];
 const failures=[];
 if(js.status==='rejected'&&jsFiles.length)failures.push({service:'javascript',reason:safeError(js.reason,'JavaScript analyzer unavailable')});
 if(py.status==='rejected'&&pyFiles.length)failures.push({service:'python',reason:safeError(py.reason,'Python analyzer unavailable')});
 await Analysis.updateOne({_id:analysisId,status:{$in:working}},{status:'scoring',progress:80});
 const findings=results.flatMap(r=>r.findings||[]).map(compactFinding);
 const duplicates=js.value?.duplicates??{blocks:[],duplicatedLines:null,percentage:null};
 for(const block of duplicates.blocks||[])findings.push(compactFinding({filePath:block.second.path,line:block.second.start,ruleId:'duplicate/block',category:'duplication',severity:'low',description:`Duplicate code block also appears in ${block.first.path}.`,improvement:'Extract shared logic or remove repeated code.',source:'duplicate',confidence:'high'}));
 const analyzedResults=results.filter(result=>!result.failed);
 const analyzed=analyzedResults.length;
 const failedFiles=results.filter(r=>r.failed).length+failures.reduce((n,f)=>n+(f.service==='python'?pyFiles.length:jsFiles.length),0);
 console.info('[Analysis] Analyzer results',JSON.stringify({
  analysisId:String(analysisId),analyzedFiles:analyzed,failedFiles
 }));
 const coverage={totalTreeFiles:source.totalTreeFiles,supportedFiles:source.supportedCount,downloadedFiles:source.files.length,analyzedFiles:analyzed,failedFiles,skippedFiles:source.skipped,incompleteTree:source.incompleteTree,analyzerFailures:failures,percentage:source.supportedCount?Math.round(analyzed/source.supportedCount*1000)/10:null};
 const sumMetric=key=>analyzed?analyzedResults.reduce((sum,result)=>sum+(result.metrics?.[key]||0),0):null;
 const metrics={
  totalFiles:analyzed,totalLines:sumMetric('lines'),sourceLines:sumMetric('sourceLines'),
  blankLines:sumMetric('blankLines'),commentLines:sumMetric('commentLines'),
  functions:sumMetric('functions'),classes:sumMetric('classes')
 };
 const score=scoreAnalysis({findings,results,duplicates,coverage});
 metrics.averageComplexity=score.metrics.averageComplexity;
 metrics.maxNesting=score.metrics.maxNesting;
 metrics.documentedFunctions=analyzed?score.metrics.documentedFunctions:null;
 const partial=source.incompleteTree||source.skipped.length>0||failedFiles>0;
 const errorMessage=emptyAnalysisMessage(source,analyzed,score.explanation.sourceLines,branch);
 const status=errorMessage?'failed':partial?'partially_completed':'completed';
 const durationMs=Date.now()-new Date(analysis.startedAt||analysis.createdAt).getTime();
 const severityDistribution={};
 for(const f of findings)severityDistribution[f.severity]=(severityDistribution[f.severity]||0)+1;
 const report={userId:analysis.userId,repositoryId:repo._id,analysisId,repositoryName:`${meta.owner}/${meta.repositoryName}`,branch,commitSHA:meta.commitSHA,summary:errorMessage||(partial?'Static analysis completed with limited coverage.':'Static analysis completed.'),overallScore:score.overallScore,categoryScores:score.categoryScores,scoreExplanation:score.explanation,scoreVersion:score.scoreVersion,findings:findings.slice(0,1500),findingsTruncated:findings.length>1500,severityDistribution,languageDistribution:meta.languages??Object.fromEntries(repo.languages??[]),fileMetrics:[...results,...failedResults(failures,jsFiles,pyFiles)].map(fileMetrics),duplicates:{...duplicates,blocks:(duplicates.blocks||[]).slice(0,100)},metrics,coverage,analyzerVersions:{eslint:'9',python:'AST/Radon/Pyflakes'},durationMs};
 await mongoose.connection.transaction(async session=>{
  check(signal);
  const updated=await Analysis.updateOne({_id:analysisId,status:{$in:working}},{
   status,errorMessage,progress:errorMessage?(analyzed?80:source.files.length?45:10):100,
   qualityScore:score.overallScore,complexityScore:score.categoryScores.complexity,
   totalFiles:analyzed,totalLines:metrics.totalLines,totalIssues:findings.length,
   duplicationPercentage:duplicates.percentage,coverage,finishedAt:new Date(),durationMs
  },{session});
  if(updated.matchedCount) await Report.create([report],{session});
 });
 }catch(error){
  await Analysis.updateOne({_id:analysisId,status:{$in:working}},{
   status:'failed',errorMessage:safeError(error),finishedAt:new Date()
  });
 }finally{
  const entry=active.get(String(analysisId));
  if(entry){
   clearTimeout(entry.timer);
   active.delete(String(analysisId));
  }
 }
}
export async function cancelAnalysis(filter,errorMessage){
 const job=await Analysis.findOneAndUpdate({...filter,status:{$in:working}},{status:'cancelled',progress:100,finishedAt:new Date(),errorMessage},{new:true});
 if(job)active.get(String(job._id))?.controller.abort();
 return job;
}
