import {useEffect,useMemo,useState} from 'react';import {Link,useLocation,useNavigate,useParams,useSearchParams} from 'react-router-dom';import {ArrowLeft,Code2,ExternalLink,FolderPlus,GitBranch,RefreshCw,Search,Star,Trash2} from 'lucide-react';import toast from 'react-hot-toast';import {ResponsiveContainer,PieChart,Pie,Cell,Tooltip} from 'recharts';import {api,errorMessage} from '../services/api';
const valid=u=>/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+(?:\.git)?\/?$/.test(u);
export function ImportRepository(){const location=useLocation(),[url,setUrl]=useState(location.state?.repositoryUrl||''),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),navigate=useNavigate();async function fetchPreview(e){e.preventDefault();setError('');setPreview(null);if(!valid(url.trim())){setError('Enter a direct public github.com/owner/repository URL');return}setBusy(true);try{const r=await api.post('/github/preview',{url:url.trim()});setPreview(r.data.data)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}async function save(){setBusy(true);setError('');try{const r=await api.post('/repositories/import',{url:url.trim()});toast.success('Repository imported');navigate(`/dashboard/repositories/${r.data.data._id}`)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}return <main className="dash-content"><span className="kicker">GITHUB IMPORT</span><h1>Import a repository</h1><p className="page-description">Import metadata from a public GitHub repository. Source code is not downloaded during preview.</p><form className="form-panel stack" onSubmit={fetchPreview}><label className="field">GitHub repository URL<input type="url" value={url} disabled={busy} onChange={e=>{setUrl(e.target.value);setPreview(null)}} placeholder="https://github.com/owner/repository" required/></label><div className="button-row"><button className="button" disabled={busy}>{busy?'Fetching?':'Fetch repository'}</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setUrl('');setPreview(null);setError('')}}>Clear</button></div></form>{error&&<p className="form-error" role="alert">{error}</p>}{preview&&<section className="form-panel repo-preview"><div className="repo-heading"><div><span className="kicker">PREVIEW</span><h2>{preview.owner}/{preview.repositoryName}</h2></div><a href={preview.repositoryUrl} target="_blank" rel="noopener noreferrer" className="text-link">Open on GitHub <ExternalLink size={15}/></a></div><p>{preview.description||'No description provided.'}</p><div className="metadata-row"><span>? {preview.stars} stars</span><span>{preview.forks} forks</span><span>{preview.primaryLanguage||'Language unknown'}</span><span>{preview.defaultBranch} branch</span></div><button className="button" onClick={save} disabled={busy}>{busy?'Importing?':'Import repository'}</button></section>}</main>}
export function MyRepositories(){const [items,setItems]=useState([]),[total,setTotal]=useState(0),[pages,setPages]=useState(1),[page,setPage]=useState(1),[search,setSearch]=useState(''),[language,setLanguage]=useState(''),[sort,setSort]=useState('newest'),[loading,setLoading]=useState(true),[error,setError]=useState('');const [reload,setReload]=useState(0);useEffect(()=>{const request=new AbortController();let alive=true;setLoading(true);const timer=setTimeout(()=>api.get('/repositories',{params:{page,search,language,sort},signal:request.signal}).then(r=>{if(alive){setItems(r.data.data.items);setTotal(r.data.data.total);setPages(r.data.data.pages);setError('')}}).catch(e=>alive&&setError(errorMessage(e))).finally(()=>alive&&setLoading(false)),250);return()=>{alive=false;clearTimeout(timer);request.abort()}},[page,search,language,sort,reload]);async function toggle(r){try{const response=await api.patch(`/repositories/${r._id}/bookmark`,{bookmarked:!r.bookmarked});setItems(items=>items.map(item=>item._id===r._id?response.data.data:item));toast.success(r.bookmarked?'Bookmark removed':'Repository bookmarked')}catch(e){toast.error(errorMessage(e))}}async function remove(r){if(!confirm(`Remove ${r.owner}/${r.repositoryName} from CodeInsight? This also removes its local analyses and reports.`))return;try{await api.delete(`/repositories/${r._id}`);toast.success('Repository removed');if(items.length===1&&page>1)setPage(page-1);else setReload(x=>x+1)}catch(e){toast.error(errorMessage(e))}}return <main className="dash-content"><span className="kicker">YOUR REPOSITORIES</span><div className="dash-title-row"><div><h1>My repositories</h1><p className="page-description">{total} imported repositories</p></div><Link className="button" to="/dashboard/analyze"><FolderPlus size={16}/> Import repository</Link></div><div className="repo-toolbar"><label className="field">Search<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}} placeholder="Repository name"/></label><label className="field">Language<input value={language} onChange={e=>{setLanguage(e.target.value);setPage(1)}} placeholder="All languages"/></label><label className="field">Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest</option><option value="stars">Most stars</option></select></label></div>{error&&<p className="form-error" role="alert">{error}</p>}{loading?<div className="skeleton-card"/>:items.length?<><div className="repo-list">{items.map(r=><article className="repo-list-item" key={r._id}><div><Link to={`/dashboard/repositories/${r._id}`}><strong>{r.owner}/{r.repositoryName}</strong></Link><p>{r.description||'No description provided.'}</p><small>{r.primaryLanguage||'Unknown language'} ? ? {r.stars} ? Imported {new Date(r.createdAt).toLocaleDateString()}</small></div><div className="repo-actions"><button className="icon-button" onClick={()=>toggle(r)} aria-label={r.bookmarked?'Remove bookmark':'Bookmark repository'} title="Bookmark"><Star size={17} fill={r.bookmarked?'currentColor':'none'}/></button><a className="icon-button" href={r.repositoryUrl} target="_blank" rel="noopener noreferrer" aria-label="Open on GitHub"><ExternalLink size={17}/></a><button className="icon-button" onClick={()=>remove(r)} aria-label="Remove repository"><Trash2 size={17}/></button></div></article>)}</div><div className="pagination"><button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page>=pages} onClick={()=>setPage(page+1)}>Next</button></div></>:<div className="empty-state"><h2>No repositories found</h2><p>Import a public GitHub repository or adjust your filters.</p><Link className="button" to="/dashboard/analyze">Import repository</Link></div>}</main>}
export function RepositoryDetails(){
 const {id}=useParams();
 return <RepositoryDetailsContent key={id} id={id}/>;
}

function RepositoryDetailsContent({id}){
 const [params,setParams]=useSearchParams();
 const [repo,setRepo]=useState(null),[tree,setTree]=useState(null);
 const [branchList,setBranchList]=useState(null),[branchError,setBranchError]=useState('');
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 const [busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const [query,setQuery]=useState(''),[ext,setExt]=useState('all'),[open,setOpen]=useState({});
 const [treeError,setTreeError]=useState('');
 const requestedBranch=params.get('branch');
 const selectedBranch=branchList&&(requestedBranch??branchList.defaultBranch);
 const selectedTree=tree?.branch===selectedBranch?tree:null;

 useEffect(()=>{
  const request=new AbortController();
  api.get(`/repositories/${id}`,{signal:request.signal}).then(response=>setRepo(response.data.data))
   .catch(error=>{if(!request.signal.aborted)setError(errorMessage(error));})
   .finally(()=>{if(!request.signal.aborted)setLoading(false);});
  return ()=>request.abort();
 },[id]);

 useEffect(()=>{
  const request=new AbortController();
  setBranchError('');
  api.get(`/repositories/${id}/branches`,{signal:request.signal,timeout:50000})
   .then(response=>setBranchList(response.data.data))
   .catch(error=>{if(!request.signal.aborted)setBranchError(errorMessage(error));});
  return ()=>request.abort();
 },[id,revision]);

 useEffect(()=>{
  if(!selectedBranch)return;
  const request=new AbortController();
  setTree(null);
  setTreeError('');
  api.get(`/repositories/${id}/tree`,{params:{branch:selectedBranch},signal:request.signal,timeout:50000})
   .then(response=>{if(!request.signal.aborted)setTree(response.data.data);})
   .catch(error=>{if(!request.signal.aborted)setTreeError(errorMessage(error));});
  return ()=>request.abort();
 },[id,selectedBranch,revision]);

 async function refresh(){
  setBusy(true);
  try{
   const response=await api.post(`/repositories/${id}/refresh`);
   setRepo(response.data.data);
   setBranchList(null);
   setTree(null);
   setRevision(value=>value+1);
   toast.success('Metadata refreshed');
  }catch(error){toast.error(errorMessage(error));}
  finally{setBusy(false);}
 }

 const runPath=`/dashboard/analysis/run/${id}?${new URLSearchParams({branch:selectedBranch??''})}`;
 const visible=useMemo(()=>selectedTree?.files?.filter(f=>f.path.toLowerCase().includes(query.toLowerCase())&&(ext==='all'||f.path.toLowerCase().endsWith(ext)))||[],[selectedTree,query,ext]);const groups=useMemo(()=>{const out=Object.create(null);for(const f of visible){const folder=f.path.includes('/')?f.path.split('/')[0]:'Root';(out[folder]??=[]).push(f)}return out},[visible]);return <main className="dash-content"><Link className="text-link" to="/dashboard/repositories"><ArrowLeft size={16}/> My repositories</Link>{loading?<div className="skeleton-card"/>:error?<p className="form-error" role="alert">{error}</p>:repo&&<><div className="dash-title-row"><div><span className="kicker">PUBLIC REPOSITORY</span><h1>{repo.owner}/{repo.repositoryName}</h1><p className="page-description">{repo.description||'No description provided.'}</p></div><div className="button-row"><button className="secondary-button" onClick={refresh} disabled={busy}><RefreshCw size={16}/>{busy?'Refreshing?':'Refresh metadata'}</button><a className="button" href={repo.repositoryUrl} target="_blank" rel="noopener noreferrer">GitHub <ExternalLink size={16}/></a></div></div><div className="dash-cards"><article><Star/><span>Stars</span><strong>{repo.stars}</strong></article><article><GitBranch/><span>Forks</span><strong>{repo.forks}</strong></article><article><Code2/><span>Primary language</span><strong>{repo.primaryLanguage||'Unknown'}</strong></article></div><section className="form-panel repo-meta"><h2>Repository information</h2><div><span>Default branch</span><strong>{branchList?.defaultBranch??repo.defaultBranch}</strong></div><div><span>Selected branch commit</span><code>{selectedTree?.commitSHA?.slice(0,12)||'Unavailable'}</code></div><div><span>Open issues count</span><strong>{repo.openIssuesCount} (includes pull requests in GitHub API)</strong></div><div><span>Size</span><strong>{repo.sizeKb} KB</strong></div><div><span>License</span><strong>{repo.license||'Not specified'}</strong></div><div><span>Owner</span><strong>{repo.owner}</strong></div><div><span>Created on GitHub</span><strong>{repo.githubCreatedAt?new Date(repo.githubCreatedAt).toLocaleDateString():'Unavailable'}</strong></div><div><span>Updated on GitHub</span><strong>{repo.githubUpdatedAt?new Date(repo.githubUpdatedAt).toLocaleDateString():'Unavailable'}</strong></div><div><span>Topics</span><strong>{repo.topics?.length?repo.topics.join(', '):'None'}</strong></div><div><span>README</span><strong>{repo.readmeAvailable?'Available':'Not found'}</strong></div><div><span>Last synced</span><strong>{repo.lastSyncedAt?new Date(repo.lastSyncedAt).toLocaleString():'Unavailable'}</strong></div></section>{Object.keys(repo.languages||{}).length>0&&<section className="form-panel repo-languages"><h2>GitHub language distribution</h2><p className="field-note">Based on GitHub byte counts, not static code analysis.</p><div className="chart"><ResponsiveContainer width="100%" height={240}><PieChart><Pie data={Object.entries(repo.languages).map(([language,bytes])=>({language,bytes}))} dataKey="bytes" nameKey="language" outerRadius={85} label>{Object.keys(repo.languages).map((key,i)=><Cell key={key} fill={['#818cf8','#a78bfa','#38bdf8','#34d399','#fbbf24'][i%5]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer></div><div className="language-list">{Object.entries(repo.languages).map(([language,bytes])=><span key={language}>{language} {Math.round(bytes/Object.values(repo.languages).reduce((a,b)=>a+b,0)*1000)/10}%</span>)}</div></section>}<section className="form-panel file-browser"><div className="dash-title-row"><div><h2>File explorer</h2><p className="field-note">{selectedTree?`${selectedTree.files.length} files, ${selectedTree.supportedCount} supported source files`:treeError||branchError?'File tree unavailable':'Loading file tree...'}</p></div><span className="feature-status">{selectedTree?.truncated?'Incomplete tree':'GitHub tree'}</span></div>{branchError&&<p role="alert" className="form-error">{branchError}</p>}
<div className="repo-toolbar"><label className="field">Branch
 <select value={selectedBranch??''} disabled={!branchList||busy} onChange={event=>{
  setTree(null);
  setTreeError('');
  setParams({branch:event.target.value},{replace:true});
 }}>
  {!branchList&&<option value="">{branchError?'Branches unavailable':'Loading branches...'}</option>}
  {branchList&&!branchList.branches.includes(selectedBranch)&&<option value={selectedBranch}>{selectedBranch}</option>}
  {branchList?.branches.map(branch=><option key={branch} value={branch}>{branch}{branch===branchList.defaultBranch?' (default)':''}</option>)}
 </select>
</label></div>
{selectedTree&&<div className="metadata-row" aria-label="Supported source file counts">
 <span>JavaScript: {selectedTree.sourceCounts.js}</span><span>JSX: {selectedTree.sourceCounts.jsx}</span><span>Python: {selectedTree.sourceCounts.py}</span>
</div>}
{Object.keys(selectedTree?.exclusions||{}).length>0&&<details className="finding">
 <summary>Why files are excluded</summary>
 <ul>{Object.entries(selectedTree.exclusions).map(([reason,count])=><li key={reason}>{reason} ({count})</li>)}</ul>
</details>}
{selectedTree?.supportedCount===0&&!selectedTree.truncated&&<p role="status">No analyzable source files in this branch.</p>}
{treeError&&<p role="alert" className="form-error">{treeError}</p>}{selectedTree?.truncated&&<p className="form-error">GitHub truncated this file tree. Coverage is incomplete.</p>}<div className="repo-toolbar"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search files" aria-label="Search files"/><select value={ext} onChange={e=>setExt(e.target.value)} aria-label="Filter extension"><option value="all">All files</option><option value=".js">.js</option><option value=".jsx">.jsx</option><option value=".py">.py</option></select></div>{Object.entries(groups).map(([folder,files])=><div className="file-folder" key={folder}><button onClick={()=>setOpen(x=>({...x,[folder]:!(x[folder]??true)}))} aria-expanded={open[folder]??true}>? {folder} <small>{files.length} files</small></button>{(open[folder]??true)&&<ul>{files.map(f=><li key={f.path}><span>{f.path}</span><small>{f.size} bytes</small></li>)}</ul>}</div>)}{selectedTree&&!visible.length&&<p className="muted">No files match your filter.</p>}</section><p className="muted">{selectedTree?.supportedCount>0&&!busy?<Link className="button" to={runPath}>Run Analysis</Link>:<button className="button" disabled>Run Analysis</button>}</p></>}</main>}
