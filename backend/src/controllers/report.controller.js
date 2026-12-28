import mongoose from 'mongoose';import PDFDocument from 'pdfkit';import Analysis from '../models/Analysis.js';import Report from '../models/Report.js';import {ApiError} from '../utils/ApiError.js';import {compareFindings} from '../services/findingDiff.service.js';
import {parseGitHubUrl} from '../validators/github.validators.js';
import {githubGet} from '../services/github.service.js';

async function authenticatedGitHubLogin(){
 if(!process.env.GITHUB_TOKEN?.trim()) return 'Unavailable';
 try {
  const account=await githubGet('/user',undefined,AbortSignal.timeout(2500));
  if(typeof account?.login==='string'&&account.login.trim()) return account.login;
 } catch (error) {
  if(!(error instanceof ApiError)) throw error;
 }
 return 'Unavailable';
}
function ids(req){if(!mongoose.isValidObjectId(req.params.id))throw new ApiError(400,'Invalid analysis ID');return {_id:req.params.id,userId:req.user._id}}
export async function json(req,res){const a=await Analysis.findOne(ids(req)).populate('repositoryId','repositoryName repositoryUrl owner').lean();if(!a)throw new ApiError(404,'Analysis not found');const r=await Report.findOne({analysisId:a._id,userId:req.user._id}).lean();if(!r)throw new ApiError(404,'Report not found');res.setHeader('Content-Disposition',`attachment; filename="codeinsight-${a._id}.json"`);res.json({analysis:a,report:r});}
export async function pdf(req,res){const a=await Analysis.findOne(ids(req)).populate('repositoryId','repositoryName repositoryUrl owner').lean();if(!a)throw new ApiError(404,'Analysis not found');const r=await Report.findOne({analysisId:a._id,userId:req.user._id}).lean();if(!r)throw new ApiError(404,'Report not found');
 const repository=a.repositoryId;
 const repositoryName=repository?.owner&&repository?.repositoryName
  ? `${repository.owner}/${repository.repositoryName}`
  : r.repositoryName||'Repository unavailable';
 let repositoryUrl='Unavailable';
 try {
  repositoryUrl=parseGitHubUrl(repository?.repositoryUrl).url;
 } catch (error) {
  if(!(error instanceof ApiError)) throw error;
 }
 const githubLogin=await authenticatedGitHubLogin();
 res.setHeader('Content-Type','application/pdf');
 res.setHeader('Content-Disposition',`attachment; filename="codeinsight-${a._id}.pdf"`);
 const doc=new PDFDocument({margin:48});
 doc.pipe(res);
 doc.fontSize(22).fillColor('#3949ab').text('CodeInsight');
 doc.fillColor('#111').fontSize(16).text(`Repository: ${repositoryName}`);
 doc.fontSize(10).text(`GitHub link: ${repositoryUrl}`);
 doc.fontSize(10).text(`GitHub username: ${githubLogin}`);
if(r.branch??a.branch)doc.fontSize(9).text(`Branch: ${r.branch??a.branch}`);doc.fontSize(9).text(`Commit: ${a.commitSHA||'Unavailable'} | Created: ${a.createdAt.toISOString()}`);doc.moveDown().fontSize(13).text(`Quality score: ${r.overallScore==null?'Unavailable':r.overallScore+'/100'}`);doc.fontSize(10).text(`Status: ${a.status} | Coverage: ${r.coverage?.percentage==null?'Unavailable':r.coverage.percentage+'%'} | Scoring: ${r.scoreVersion}`);doc.moveDown().fontSize(13).text('Category scores');Object.entries(r.categoryScores||{}).forEach(([k,v])=>doc.fontSize(10).text(`${k}: ${v==null?'Unavailable':v}`));const evidence={
 'Supported files':r.coverage?.supportedFiles,
 'Downloaded files':r.coverage?.downloadedFiles,
 'Analyzed files':r.coverage?.analyzedFiles,
 'Failed files':r.coverage?.failedFiles,
 'Source lines':r.metrics?.sourceLines,
 'Duplicated lines':r.duplicates?.duplicatedLines,
 'Duplication percentage':r.duplicates?.percentage
};
doc.moveDown().fontSize(13).text('Analysis evidence');
for(const [label,value] of Object.entries(evidence)) doc.fontSize(10).text(`${label}: ${value??'Unavailable'}`);
if(r.summary) doc.fontSize(10).text(r.summary);
if(r.fileMetrics?.length) {
 doc.moveDown().fontSize(13).text('File results');
 for(const file of r.fileMetrics) {
  const result=file.failed?(file.errorMessage||'Analysis failed'):`${file.sourceLines??'Unavailable'} source lines`;
  doc.fontSize(9).text(`${file.path}: ${result}`);
 }
}
if(r.coverage?.skippedFiles?.length) {
 doc.moveDown().fontSize(13).text('Skipped files');
 for(const file of r.coverage.skippedFiles) doc.fontSize(9).text(`${file.path}: ${file.reason}`);
}
if(r.duplicates?.blocks?.length) {
 doc.moveDown().fontSize(13).text('Duplicate blocks');
 for(const {first,second} of r.duplicates.blocks) doc.fontSize(9).text(`${first.path}:${first.start} and ${second.path}:${second.start}`);
}
doc.moveDown().fontSize(13).text('Findings');
if(r.findingsTruncated) doc.fontSize(9).text('Only stored findings are included.');
(r.findings||[]).forEach(f=>doc.fontSize(9).text(`${String(f.severity||'unclassified').toUpperCase()} ${f.filePath}:${f.line} ? ${f.description}`));doc.moveDown().fontSize(8).fillColor('#555').text('Static analysis is an internal estimate and does not certify security. AI suggestions, when present, require developer review.');doc.end();}
export async function compare(req,res){const aId=req.body?.firstId,bId=req.body?.secondId;if(!mongoose.isValidObjectId(aId)||!mongoose.isValidObjectId(bId)||String(aId).toLowerCase()===String(bId).toLowerCase())throw new ApiError(400,'Choose two different analyses');const [a,b]=await Promise.all([Report.findOne({analysisId:aId,userId:req.user._id}).lean(),Report.findOne({analysisId:bId,userId:req.user._id}).lean()]);if(!a||!b)throw new ApiError(404,'One or both reports were not found');if(!a.repositoryId||String(a.repositoryId)!==String(b.repositoryId))throw new ApiError(400,'Choose reports from the same repository');const compatible=Boolean(a.scoreVersion&&a.scoreVersion===b.scoreVersion);const incomplete=[a,b].some(r=>r.findingsTruncated||r.coverage?.percentage!==100||r.coverage?.incompleteTree||r.coverage?.failedFiles||r.coverage?.skippedFiles?.length||r.coverage?.analyzerFailures?.length);const scoreDiff=(x,y)=>!compatible||incomplete||x==null||y==null?null:Math.round((y-x)*10)/10;const diffs=compareFindings(a.findings||[],b.findings||[],{incomplete});const summary={new:0,resolved:0,unchanged:0,severityIncreased:0,severityDecreased:0,uncertain:0};const findings=diffs.map(d=>{const status=d.status==='new'?'new':d.status==='resolved'?'resolved':d.status==='severity_increased'?'severityIncreased':d.status==='severity_decreased'?'severityDecreased':d.status;summary[status]=(summary[status]||0)+1;return{status,previous:d.previous?{ruleId:d.previous.ruleId,category:d.previous.category,filePath:d.previous.filePath,line:d.previous.line,severity:d.previous.severity,description:d.previous.description,improvement:d.previous.improvement}:null,current:d.current?{ruleId:d.current.ruleId,category:d.current.category,filePath:d.current.filePath,line:d.current.line,severity:d.current.severity,description:d.current.description,improvement:d.current.improvement}:null}});res.json({success:true,data:{first:{id:a.analysisId,score:a.overallScore,coverage:a.coverage?.percentage??null,categories:a.categoryScores||{}},second:{id:b.analysisId,score:b.overallScore,coverage:b.coverage?.percentage??null,categories:b.categoryScores||{}},changes:{overall:scoreDiff(a.overallScore,b.overallScore),categories:Object.fromEntries([...new Set([...Object.keys(a.categoryScores||{}),...Object.keys(b.categoryScores||{})])].map(k=>[k,scoreDiff(a.categoryScores?.[k],b.categoryScores?.[k])]))},findingDiff:{summary,findings,warnings:[incomplete?'Coverage is incomplete. Unmatched findings may be uncertain.':null,a.scoreVersion!==b.scoreVersion?'Reports use different scoring versions':null].filter(Boolean)},warning:a.scoreVersion!==b.scoreVersion?'Reports use different scoring versions':null}})}
