import axios from 'axios';
import { posix } from 'node:path';
import { ApiError } from '../utils/ApiError.js';
import { parseGitHubUrl } from '../validators/github.validators.js';
const api=axios.create({baseURL:'https://api.github.com',timeout:8000,maxRedirects:0,maxContentLength:10*1024*1024,headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'CodeInsight'}});
const cache=new Map();
function keyPart(v){return encodeURIComponent(v)}
class GitHubResponseTooLarge extends ApiError {
 constructor(){super(502,'GitHub response exceeded the download limit');}
}
export async function githubGet(path,client=api,signal){
 try{
  const token=process.env.GITHUB_TOKEN;
  const response=await client.get(path,{
   signal,maxContentLength:path.includes('/git/blobs/')?300*1024:10*1024*1024,
   headers:token?{Authorization:`Bearer ${token}`}:{}
  });
  return response.data;
 }catch(error){
  const status=error.response?.status;
  const remaining=error.response?.headers?.['x-ratelimit-remaining'];
  if(status===404) throw new ApiError(404,'Public repository or resource not found');
  if(status===409) throw new ApiError(422,'Repository is empty or has no default branch');
  if(status===401) throw new ApiError(502,'GitHub token is invalid or expired');
  if(status===403||status===429) throw new ApiError(429,remaining==='0'?'GitHub API rate limit reached':'GitHub temporarily limited requests');
  if(error.code==='ECONNABORTED'||error.code==='ERR_CANCELED') throw new ApiError(504,'GitHub request timed out or was cancelled');
  if(error.code==='ERR_BAD_RESPONSE'&&error.message?.startsWith('maxContentLength size')) throw new GitHubResponseTooLarge();
  throw new ApiError(502,'GitHub API is unavailable');
 }
}
export async function fetchMetadata(input,get=githubGet,force=false){const {owner,repo,url}=parseGitHubUrl(input);const cacheKey=`${owner.toLowerCase()}/${repo.toLowerCase()}`;const hit=cache.get(cacheKey);if(!force&&hit&&hit.until>Date.now())return hit.data;
const base=`/repos/${keyPart(owner)}/${keyPart(repo)}`;const meta=await get(base);if(meta.private||meta.visibility==='private')throw new ApiError(404,'Public repository not found');if(meta.size>100000)throw new ApiError(413,'Repository is too large for the initial import limit');
if(typeof meta.default_branch!=='string'||!meta.default_branch.trim())throw new ApiError(502,'GitHub returned no default branch');
const [languages,commit,readme]=await Promise.all([get(`${base}/languages`),get(`${base}/commits/${keyPart(meta.default_branch)}`),get(`${base}/readme`).then(()=>true).catch(e=>{if(e.statusCode===404)return false;throw e})]);
const data={githubId:meta.id,repositoryName:meta.name,repositoryUrl:meta.html_url||url,owner:meta.owner?.login||owner,ownerAvatar:meta.owner?.avatar_url||'',description:meta.description||'',primaryLanguage:meta.language||'',defaultBranch:meta.default_branch,commitSHA:commit?.sha,treeSHA:commit?.commit?.tree?.sha,stars:meta.stargazers_count||0,forks:meta.forks_count||0,openIssuesCount:meta.open_issues_count||0,sizeKb:meta.size||0,visibility:'public',languages,license:meta.license?.spdx_id||'',topics:meta.topics||[],readmeAvailable:readme,githubCreatedAt:meta.created_at,githubUpdatedAt:meta.updated_at,lastSyncedAt:new Date().toISOString()};
const totalLanguageBytes=Object.values(languages).reduce((sum,bytes)=>sum+bytes,0);data.languagePercentages=Object.entries(languages).map(([language,bytes])=>({language,percentage:totalLanguageBytes?Math.round(bytes/totalLanguageBytes*1000)/10:0}));if(!data.githubId||!/^[a-f0-9]{40}$/i.test(data.commitSHA)||!/^[a-f0-9]{40}$/i.test(data.treeSHA))throw new ApiError(502,'GitHub returned incomplete repository metadata');if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(cacheKey,{until:Date.now()+5*60*1000,data});return data;}
export function clearMetadataCache(){cache.clear()}

async function publicRepository(input,get) {
 const {owner,repo}=parseGitHubUrl(input);
 const base=`/repos/${keyPart(owner)}/${keyPart(repo)}`;
 const metadata=await get(base);
 if(metadata.private||metadata.visibility==='private') throw new ApiError(404,'Public repository not found');
 if(metadata.size>100000) throw new ApiError(413,'Repository is too large for the initial import limit');
 if(typeof metadata.default_branch!=='string'||!metadata.default_branch) throw new ApiError(502,'GitHub returned no default branch');
 return {base,owner:metadata.owner?.login||owner,repositoryName:metadata.name||repo,defaultBranch:metadata.default_branch};
}

export async function fetchBranches(input,get=githubGet) {
 const {base,defaultBranch}=await publicRepository(input,get);
 const branches=new Set();
 for(let page=1;;page++) {
  const entries=await get(`${base}/branches?per_page=100&page=${page}`);
  if(!Array.isArray(entries)||entries.some(entry=>typeof entry?.name!=='string'||!entry.name))
   throw new ApiError(502,'GitHub returned an invalid branch list');
  for(const {name} of entries) branches.add(name);
  if(entries.length<100) return {defaultBranch,branches:[...branches]};
 }
}

export async function inspectBranch(input,requestedBranch,get=githubGet) {
 if(requestedBranch!==undefined&&(typeof requestedBranch!=='string'||!requestedBranch||
  requestedBranch.length>1024||requestedBranch==='.'||requestedBranch.includes('..')||/[\x00-\x20\x7f]/.test(requestedBranch)))
  throw new ApiError(400,'Invalid GitHub branch name');
 const {base,owner,repositoryName,defaultBranch}=await publicRepository(input,get);
 const branch=requestedBranch??defaultBranch;
 const revision=await get(`${base}/branches/${keyPart(branch)}`);
 const commitSHA=revision?.commit?.sha;
 const treeSHA=revision?.commit?.commit?.tree?.sha;
 if(revision?.name!==branch||typeof commitSHA!=='string'||typeof treeSHA!=='string'||
  !/^[a-f0-9]{40}$/i.test(commitSHA)||!/^[a-f0-9]{40}$/i.test(treeSHA))
  throw new ApiError(502,'GitHub returned an invalid branch revision');
 const listing=await fetchTree(owner,repositoryName,treeSHA,get);
 const sourceCounts={js:0,jsx:0,py:0};
 const exclusions={};
 for(const file of listing.files) {
  const reason=sourceExclusion(file)||(file.size>maxFileBytes?'File exceeds 200 KB':null);
  if(reason) exclusions[reason]=(exclusions[reason]??0)+1;
  else sourceCounts[file.path.slice(file.path.lastIndexOf('.')+1).toLowerCase()]++;
 }
 const supportedCount=sourceCounts.js+sourceCounts.jsx+sourceCounts.py;
 return {owner,repositoryName,defaultBranch,branch,commitSHA,treeSHA,sourceCounts,supportedCount,exclusions,...listing};
}

function parseTree(data) {
 if(!Array.isArray(data?.tree)||(data.truncated!=null&&typeof data.truncated!=='boolean')||data.tree.some(entry=>
  typeof entry?.path!=='string'||!entry.path||
  (['tree','blob'].includes(entry.type)&&(typeof entry.sha!=='string'||!entry.sha))
 )) throw new ApiError(502,'GitHub returned an invalid file tree');
 return data.tree;
}

function treeFiles(entries,prefix='') {
 return entries.filter(entry=>entry.type==='blob'&&entry.mode!=='120000').map(({path,size,sha,type})=>({
  path:prefix+path,size:size??0,sha,type
 }));
}

export async function fetchTree(owner,repo,treeSHA,get=githubGet) {
 const base=`/repos/${keyPart(owner)}/${keyPart(repo)}/git/trees`;
 const root=`${base}/${keyPart(treeSHA)}`;
 let recursiveEntries=[];
 try {
  const recursive=await get(`${root}?recursive=1`);
  recursiveEntries=parseTree(recursive);
  if(!recursive.truncated) return {files:treeFiles(recursiveEntries),truncated:false};
 } catch(error) {
  if(!(error instanceof GitHubResponseTooLarge)) throw error;
 }

 // GitHub caps recursive tree responses. Fetch each subtree by SHA without the recursive flag.
 const files=[];
 const subtrees=new Map();
 const pending=[{sha:treeSHA,prefix:''}];
 while(pending.length) {
  const {sha,prefix}=pending.pop();
  let subtree=subtrees.get(sha);
  if(!subtree) {
   subtree=await get(`${base}/${keyPart(sha)}`);
   subtrees.set(sha,subtree);
  }
  const entries=parseTree(subtree);
  if(subtree.truncated) return {files:treeFiles(recursiveEntries),truncated:true};
  files.push(...treeFiles(entries,prefix));
  for(const entry of entries) {
   if(entry.type==='tree') pending.push({sha:entry.sha,prefix:`${prefix}${entry.path}/`});
  }
 }
 return {files,truncated:false};
}

const excludedDirectory=/(^|\/)(node_modules|\.git|dist|build|vendor|\.venv|venv|__pycache__|coverage)(\/|$)/i;
const sensitiveFile=/(^|\/)(\.env(?:\.|$)|[^/]*\.(?:pem|key|p12)$)/i;
const generatedOrBinaryFile=/(^|\/)(package-lock\.json|[^/]*\.min\.[^/]+|[^/]*\.(?:exe|dll|pyc|map)$)/i;
const maxFileBytes=200*1024, maxTotalBytes=5*1024*1024;
const sourceDecoder=new TextDecoder('utf-8',{fatal:true});

function sourceExclusion(file) {
 if(file.type!=='blob') return 'Not a regular Git blob';
 if(file.path.length>300||file.path.includes('\\')) return 'Unsupported source path';
 if(excludedDirectory.test(file.path)) return 'Dependency, Git metadata, or generated directory';
 if(sensitiveFile.test(file.path)) return 'Sensitive file pattern';
 if(generatedOrBinaryFile.test(file.path)) return 'Generated or binary file pattern';
 if(!/\.(js|jsx|py)$/i.test(file.path)) return 'Unsupported source extension';
}

export function eligibleSource(file){return !sourceExclusion(file);}

function discoveryLogPath(path) {
 const token=process.env.GITHUB_TOKEN;
 const redacted=token?path.replaceAll(token,'[redacted]'):path;
 return redacted
  .replace(/(?:github_pat_|gh[pousr]_|AIza)[A-Za-z0-9_-]{15,}/g,'[redacted]')
  .replace(/(password|token|api[-_]?key|secret)=[^/]+/gi,'$1=[redacted]');
}

export async function collectSourceFiles(owner, repo, treeSHA, get=githubGet, signal, listing) {
 const {files,truncated}=listing??await fetchTree(owner,repo,treeSHA,get);
 const supported=[], exclusions={};
 const logBatchSize=100;
 for(let offset=0;offset<files.length;offset+=logBatchSize) {
  const entries=files.slice(offset,offset+logBatchSize).map(file=>{
   const reason=sourceExclusion(file);
   if(reason) exclusions[reason]=(exclusions[reason]??0)+1;
   else supported.push(file);
   const path=discoveryLogPath(file.path);
   return {path,extension:posix.extname(path)||null,excludedBy:reason};
  });
  console.info('[Analysis] Discovered GitHub file paths',JSON.stringify({treeSHA,truncated,files:entries}));
 }
 const selected=[], skipped=[], results=[];
 let selectedBytes=0;
 for(const file of supported) {
  let reason;
  if(file.size>maxFileBytes) reason='File exceeds 200 KB';
  else if(selected.length>=100) reason='100-file limit';
  else if(selectedBytes+file.size>maxTotalBytes) reason='5 MB total limit';
  if(reason) {
   skipped.push({path:file.path,reason});
   continue;
  }
  selected.push(file);
  selectedBytes+=file.size;
 }

 let downloadedBytes=0;
 const base=`/repos/${keyPart(owner)}/${keyPart(repo)}/git/blobs`;
 for(let index=0;index<selected.length;index+=3) {
  const batch=selected.slice(index,index+3);
  const fetched=await Promise.all(batch.map(async file=>{
   const {path}=file;
   let blob;
   try {
    blob=await get(`${base}/${keyPart(file.sha)}`);
   } catch(error) {
    if(signal?.aborted||error.statusCode===429) throw error;
    const reason=error instanceof ApiError ? error.message : 'GitHub blob download failed';
    return {path,reason};
   }
   if(blob?.encoding!=='base64'||typeof blob.content!=='string') return {path,reason:'Unsupported blob encoding'};
   const encoded=blob.content.replace(/\s/g,'');
   const bytes=Buffer.from(encoded,'base64');
   if(bytes.toString('base64')!==encoded) return {path,reason:'Invalid base64 source content'};
   if(bytes.length>maxFileBytes) return {path,reason:'File exceeds 200 KB'};
   if(bytes.includes(0)) return {path,reason:'Binary content'};
   let content;
   try {
    content=sourceDecoder.decode(bytes);
   } catch {
    return {path,reason:'Source is not valid UTF-8'};
   }
   if(!content.trim()) return {path,reason:'Empty source file'};
   return {path,bytes,content};
  }));
  for(const {path,bytes,content,reason} of fetched) {
   if(reason) skipped.push({path,reason});
   else if(downloadedBytes+bytes.length>maxTotalBytes) skipped.push({path,reason:'5 MB total limit'});
   else {
    downloadedBytes+=bytes.length;
    results.push({path,content});
   }
  }
 }
 return {files:results,skipped,exclusions,incompleteTree:truncated,supportedCount:supported.length,totalTreeFiles:files.length};
}
