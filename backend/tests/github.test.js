import test from 'node:test';import assert from 'node:assert/strict';
import {parseGitHubUrl} from '../src/validators/github.validators.js';
import {fetchMetadata,fetchTree,fetchBranches,inspectBranch,githubGet,collectSourceFiles,eligibleSource,clearMetadataCache} from '../src/services/github.service.js';
const sha='a'.repeat(40),tree='b'.repeat(40);
test('strict public GitHub URLs',()=>{assert.deepEqual(parseGitHubUrl('https://github.com/octocat/Hello-World.git'),{owner:'octocat',repo:'Hello-World',url:'https://github.com/octocat/Hello-World'});for(const value of ['http://github.com/a/b','https://evil.com/a/b','https://github.com.evil.com/a/b','https://github.com@evil.com/a/b','https://github.com/a/b/../../x','https://github.com/a/b?x=1','https://github.com/a/%2e%2e','https://127.0.0.1/a/b'])assert.throws(()=>parseGitHubUrl(value));});
test('metadata parsing with mocked GitHub responses',async()=>{clearMetadataCache();const get=async path=>{if(path==='/repos/example/repo')return {id:42,name:'repo',html_url:'https://github.com/example/repo',owner:{login:'example'},description:null,default_branch:'main',size:10,stargazers_count:7,forks_count:2,open_issues_count:3};if(path.endsWith('/languages'))return {JavaScript:100};if(path.endsWith('/commits/main'))return {sha,commit:{tree:{sha:tree}}};if(path.endsWith('/readme')){const e=Error();e.statusCode=404;throw e}};const d=await fetchMetadata('https://github.com/example/repo',get);assert.equal(d.githubId,42);assert.equal(d.commitSHA,sha);assert.equal(d.treeSHA,tree);assert.equal(d.readmeAvailable,false);assert.deepEqual(d.languages,{JavaScript:100});assert.equal(d.languagePercentages[0].percentage,100);});
test('GitHub API status and rate limit handling',async()=>{for(const [status,expected] of [[404,404],[401,502],[403,429],[429,429]]){const client={get:async()=>{const e=Error();e.response={status,headers:{'x-ratelimit-remaining':'0'}};throw e}};await assert.rejects(githubGet('/repos/a/b',client),e=>e.statusCode===expected)}});
test('source collection skips unsafe and oversized files',async()=>{const files=[{type:'blob',path:'src/a.js',size:10,sha},{type:'blob',path:'.env',size:5,sha},{type:'blob',path:'src/large.py',size:300000,sha},{type:'blob',path:'node_modules/x.jsx',size:3,sha}];const get=async path=>path.includes('/git/trees/')?{tree:files,truncated:false}:{encoding:'base64',content:Buffer.from('const x = 1;').toString('base64')};const out=await collectSourceFiles('a','b',tree,get);assert.equal(out.files.length,1);assert.equal(out.skipped.length,1);assert.equal(out.incompleteTree,false);assert.equal(eligibleSource(files[1]),false);});

test('collects supported files even when an individual blob is unavailable',async()=>{
 const files=[
  {type:'blob',path:'README.md',sha:'readme'},
  {type:'blob',path:'src/Page.JSX',sha:'jsx'},
  {type:'blob',path:'src/app.py',sha:'python'}
 ];
 const get=async path=>{
  if(path.includes('/git/trees/')) return {tree:files,truncated:false};
  if(path.endsWith('/jsx')) return {encoding:'base64',content:Buffer.from('export default <main />;').toString('base64')};
  assert.ok(path.endsWith('/python'));
  throw new Error('Blob unavailable');
 };
 const result=await collectSourceFiles('a','b',tree,get);
 assert.equal(result.totalTreeFiles,3);
 assert.equal(result.supportedCount,2);
 assert.deepEqual(result.files.map(file=>file.path),['src/Page.JSX']);
 assert.deepEqual(result.skipped,[{path:'src/app.py',reason:'GitHub blob download failed'}]);
});

test('rejects empty and non-text source before passing files to the analyzers',async()=>{
 const source=new Map([
  ['empty',Buffer.from(' \n\t')],
  ['binary',Buffer.from([0,1])],
  ['invalid',Buffer.from([0xff,0xfe])],
  ['valid',Buffer.from('export const value = 1;')]
 ]);
 const get=async path=>path.includes('/git/trees/')
  ? {tree:[...source.keys(),'malformed'].map(sha=>({type:'blob',path:`src/${sha}.js`,sha}))}
  : {encoding:'base64',content:source.get(path.split('/').at(-1))?.toString('base64')??'%%%'};
 const result=await collectSourceFiles('example','repo',tree,get);
 assert.deepEqual(result.files.map(file=>file.path),['src/valid.js']);
 assert.deepEqual(result.skipped.map(file=>file.reason),[
  'Empty source file','Binary content','Source is not valid UTF-8','Invalid base64 source content'
 ]);
 assert.equal(result.supportedCount,5);
});

test('falls back to subtrees when the recursive response exceeds the download limit',async()=>{
 const get=path=>githubGet(path,{get:async request=>{
  if(request.endsWith('?recursive=1')){
   throw Object.assign(new Error('maxContentLength size exceeded'),{code:'ERR_BAD_RESPONSE'});
  }
  return {data:{tree:[{type:'blob',path:'src/app.js',sha}]}};
 }});
 assert.deepEqual(await fetchTree('example','repo',tree,get),{
  files:[{type:'blob',path:'src/app.js',sha,size:0}],truncated:false
 });
});

test('metadata resolves the actual GitHub default branch and uses the commit tree SHA',async()=>{
 for(const defaultBranch of ['master','release/current']){
  const get=async path=>{
   if(path==='/repos/example/repo') return {id:42,name:'repo',default_branch:defaultBranch};
   if(path.endsWith('/languages')) return {};
   if(path.endsWith('/readme')) return {};
   assert.equal(path,`/repos/example/repo/commits/${encodeURIComponent(defaultBranch)}`);
   return {sha,commit:{tree:{sha:tree}}};
  };
  const metadata=await fetchMetadata('https://github.com/example/repo',get,true);
  assert.equal(metadata.defaultBranch,defaultBranch);
  assert.equal(metadata.commitSHA,sha);
  assert.equal(metadata.treeSHA,tree);
 }
});

test('empty trees, incomplete trees and GitHub failures are distinct',async()=>{
 const empty=await fetchTree('example','repo',tree,async()=>({tree:[],truncated:false}));
 assert.deepEqual(empty,{files:[],truncated:false});
 const incomplete=await fetchTree('example','repo',tree,async()=>({tree:[],truncated:true}));
 assert.deepEqual(incomplete,{files:[],truncated:true});
 await assert.rejects(fetchTree('example','repo',tree,async()=>({message:'Bad Gateway'})),/invalid file tree/);
 const unavailable=new Error('GitHub API unavailable');
 await assert.rejects(fetchTree('example','repo',tree,async()=>{throw unavailable}),unavailable);
});

test('walks nested subtrees when the GitHub recursive listing is truncated',async()=>{
 const base='/repos/example/repo/git/trees/';
 const entries={
  [`${tree}?recursive=1`]:{tree:[],truncated:true},
  [tree]:{tree:[{type:'tree',path:'frontend',sha:'front'},{type:'tree',path:'backend',sha:'back'}],truncated:false},
  front:{tree:[{type:'tree',path:'src',sha:'src'}],truncated:false},
  src:{tree:[{type:'blob',path:'App.jsx',sha:'jsx'},{type:'blob',path:'helpers.js',sha:'js'}],truncated:false},
  back:{tree:[{type:'tree',path:'controllers',sha:'ctrl'}],truncated:false},
  ctrl:{tree:[{type:'blob',path:'app.py',sha:'python'}],truncated:false}
 };
 const get=async path=>{
  if(path.startsWith(base)){
   const result=entries[path.slice(base.length)];
   assert.ok(result,path);
   return result;
  }
  assert.match(path,/\/git\/blobs\/(jsx|js|python)$/);
  return {encoding:'base64',content:Buffer.from('example').toString('base64')};
 };
 const result=await collectSourceFiles('example','repo',tree,get);
 assert.equal(result.incompleteTree,false);
 assert.equal(result.supportedCount,3);
 assert.deepEqual(result.files.map(file=>file.path).sort(),[
  'backend/controllers/app.py','frontend/src/App.jsx','frontend/src/helpers.js'
 ]);
});

test('source extensions and protected exclusions apply inside nested directories',async()=>{
 const paths=[
  'src/app.js','frontend/src/components/Page.JSX','backend/controllers/main.py','backend/routes/api.js',
  'backend/services/data.py','frontend/src/README.md','src/Widget.tsx','nested/.env.py','nested/secret.pem',
  'src/generated.min.js','nested/node_modules/foo.js','nested/.git/script.py','web/dist/app.js','web/build/asset.js',
  'nested/file.exe'
 ];
 const get=async path=>path.includes('/git/trees/')
  ? {tree:paths.map((path,index)=>({type:'blob',path,sha:String(index)})),truncated:false}
  : {encoding:'base64',content:'ZXhhbXBsZQ=='};
 const result=await collectSourceFiles('example','repo',tree,get);
 assert.deepEqual(result.files.map(file=>file.path),paths.slice(0,5));
 assert.equal(result.exclusions['Unsupported source extension'],2);
 assert.equal(result.exclusions['Sensitive file pattern'],2);
 assert.equal(result.exclusions['Generated or binary file pattern'],2);
 assert.equal(result.exclusions['Dependency, Git metadata, or generated directory'],4);
});

test('discovery logs paths and extensions without logging credentials or blob contents',async({mock})=>{
 const info=mock.method(console,'info',()=>{});
 const token='ghp_'+'x'.repeat(36);
 const files=['README.md','frontend/src/App.jsx',`notes/${token}.md`];
 await collectSourceFiles('example','repo',tree,async path=>path.includes('/git/trees/')
  ? {tree:files.map(path=>({type:'blob',path,sha})),truncated:false}
  : {encoding:'base64',content:Buffer.from('test source content').toString('base64')});
 const log=info.mock.calls[0].arguments[1];
 assert.doesNotMatch(log,/test source content/);
 assert.ok(!log.includes(token));
 assert.deepEqual(JSON.parse(log),{
  treeSHA:tree,truncated:false,files:[
   {path:'README.md',extension:'.md',excludedBy:'Unsupported source extension'},
   {path:'frontend/src/App.jsx',extension:'.jsx'},
   {path:'notes/[redacted].md',extension:'.md',excludedBy:'Unsupported source extension'}
  ]
 });
});

test('branch listing fetches every GitHub page and keeps the real default branch',async()=>{
 const base='/repos/example/repo';
 const firstPage=Array.from({length:100},(_,index)=>({name:`topic/${index}`}));
 const actual=await fetchBranches('https://github.com/example/repo',async path=>{
  if(path===base) return {default_branch:'release/current'};
  if(path===`${base}/branches?per_page=100&page=1`) return firstPage;
  assert.equal(path,`${base}/branches?per_page=100&page=2`);
  return [{name:'release/current'}];
 });
 assert.equal(actual.defaultBranch,'release/current');
 assert.equal(actual.branches.length,101);
 assert.equal(actual.branches.at(-1),'release/current');
});

test('preflight defaults to GitHub’s default branch and pins an explicitly selected branch',async()=>{
 const base='/repos/example/repo';
 const featureCommit='c'.repeat(40),featureTree='d'.repeat(40);
 const responses=new Map([
  [base,{name:'repo',default_branch:'main'}],
  [`${base}/branches/main`,{name:'main',commit:{sha,commit:{tree:{sha:tree}}}}],
  [`${base}/git/trees/${tree}?recursive=1`,{tree:[{type:'blob',sha,path:'README.md'}]}],
  [`${base}/branches/feature%2Fsource`,{name:'feature/source',commit:{sha:featureCommit,commit:{tree:{sha:featureTree}}}}],
  [`${base}/git/trees/${featureTree}?recursive=1`,{tree:[
   {type:'blob',sha,path:'frontend/src/index.js'},
   {type:'blob',sha,path:'frontend/src/App.JSX'},
   {type:'blob',sha,path:'backend/routes/main.py'},
   {type:'blob',sha,path:'node_modules/main.js'}
  ]}]
 ]);
 const get=async path=>{
  assert.ok(responses.has(path),path);
  return responses.get(path);
 };
 const empty=await inspectBranch('https://github.com/example/repo',undefined,get);
 assert.equal(empty.branch,'main');
 assert.equal(empty.supportedCount,0);
 const selected=await inspectBranch('https://github.com/example/repo','feature/source',get);
 assert.equal(selected.defaultBranch,'main');
 assert.equal(selected.branch,'feature/source');
 assert.equal(selected.commitSHA,featureCommit);
 assert.equal(selected.treeSHA,featureTree);
 assert.deepEqual(selected.sourceCounts,{js:1,jsx:1,py:1});
 assert.equal(selected.supportedCount,3);
 const reused=await collectSourceFiles('example','repo',selected.treeSHA,async path=>{
  assert.equal(path,`${base}/git/blobs/${sha}`);
  return {encoding:'base64',content:'ZXhhbXBsZQ=='};
 },undefined,selected);
 assert.equal(reused.files.length,3);
});
