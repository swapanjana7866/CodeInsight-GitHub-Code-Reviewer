import {useEffect,useState} from 'react';import {Link,useParams} from 'react-router-dom';import {ArrowLeft,Trash2} from 'lucide-react';import toast from 'react-hot-toast';import {api,errorMessage} from '../services/api';import {ReportTools} from './ReportTools';import ReportEvidence,{scoreLabel} from '../components/ReportEvidence';
import ReportFindings from '../components/ReportFindings';
const Status=({value})=><span className={`status-pill ${value}`}>{value?.replaceAll('_',' ')}</span>;
const reportCategories=['security','maintainability','codeQuality','complexity','documentation'];
export function AnalysisHistory({reportsOnly=false}){const[items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[pages,setPages]=useState(1);useEffect(()=>{const request=new AbortController();setLoading(true);setError('');const timer=setTimeout(()=>{api.get('/analysis/history',{params:{search,page,reportsOnly},signal:request.signal}).then(r=>{setItems(r.data.data.items);setPages(r.data.data.pages)}).catch(e=>{if(!request.signal.aborted)setError(errorMessage(e))}).finally(()=>{if(!request.signal.aborted)setLoading(false)})},250);return()=>{clearTimeout(timer);request.abort()}},[search,page,reportsOnly]);async function remove(id){if(!confirm('Delete this local report?'))return;try{const response=await api.delete(`/analysis/${id}`);if(response.status===202){setItems(x=>x.map(i=>i._id===id?{...i,status:'cancelled'}:i));toast.success('Analysis cancelled');return}setItems(x=>x.filter(i=>i._id!==id));if(items.length===1&&page>1)setPage(page-1);toast.success('Report deleted')}catch(e){toast.error(errorMessage(e))}}return <main className="dash-content"><h1>{reportsOnly?'Your reports':'Analysis history'}</h1>{reportsOnly&&<Link to="/dashboard/compare" className="text-link">Compare reports</Link>}<input className="history-search" value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}} placeholder="Search repository name"/>{error&&<p className="form-error">{error}</p>}{loading?<div className="skeleton-card"/>:items.length?<div className="history-list">{items.map(i=><article className="history-item" key={i._id}><div><Link to={`/dashboard/analysis/${i._id}`}><strong>{i.repositoryId?.owner}/{i.repositoryId?.repositoryName}</strong></Link><div className="history-meta"><Status value={i.status}/><span>{i.qualityScore==null?'Score unavailable':`${Math.round(i.qualityScore)}/100`}</span><span>{i.totalIssues} findings</span></div></div><button className="icon-button" onClick={()=>remove(i._id)} aria-label="Delete report"><Trash2 size={16}/></button></article>)}</div>:<div className="empty-state"><h2>{reportsOnly?'No matching reports':'No matching analyses'}</h2></div>}{pages>1&&<div className="pagination"><button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page>=pages} onClick={()=>setPage(page+1)}>Next</button></div>}</main>}
export function AnalysisResult(){
 const {id}=useParams();
 const [data,setData]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  const request=new AbortController();
  setData(null);
  setError('');
  api.get(`/analysis/${id}`,{signal:request.signal}).then(response=>setData(response.data.data))
   .catch(error=>{if(!request.signal.aborted)setError(errorMessage(error))});
  return ()=>request.abort();
 },[id]);
 if(error)return <main className="dash-content"><p className="form-error" role="alert">{error}</p></main>;
 if(!data)return <main className="dash-content"><div className="skeleton-card" role="status" aria-label="Loading report"/></main>;
 const {analysis,report}=data;
 return <main className="dash-content">
  <Link className="text-link" to="/dashboard/history"><ArrowLeft size={16}/> Analysis history</Link>
  <div className="result-heading"><div><h1>{report?.repositoryName||analysis.repositoryId?.repositoryName||'Repository unavailable'}</h1>
   <p className="page-description" style={{overflowWrap:'anywhere'}}>{(report?.branch??analysis.branch)&&<>Branch <code>{report?.branch??analysis.branch}</code> · </>}Commit <code>{report?.commitSHA??analysis.commitSHA??'Unavailable'}</code></p></div><Status value={analysis.status}/></div>
  {report?<div key={id}>
   <section className="result-hero">
    <div className="score-ring" style={Number.isFinite(report.overallScore)?{'--score':report.overallScore}:{background:'var(--line)'}}><div><strong>{report.overallScore??'—'}</strong>{report.overallScore!=null&&<small>/ 100</small>}</div></div>
    <div><h2>Quality score</h2><p>{report.overallScore==null?'Overall score unavailable. ':''}{report.coverage?.supportedFiles===0&&!analysis.errorMessage&&!report.coverage.incompleteTree?'No supported source files (.js, .jsx, .py) were found on the analyzed branch.':report.summary}</p><small>Coverage {report.coverage?.percentage==null?'unavailable':`${report.coverage.percentage}%`}</small></div>
   </section>
   <section className="result-cards" aria-label="Category scores">{reportCategories.map(name=><article key={name}><strong>{report.categoryScores?.[name]??'Unavailable'}</strong><span>{scoreLabel(name)}</span></article>)}</section>
   <ReportEvidence report={report}/>
   <ReportTools analysisId={id}/>
   <ReportFindings findings={report.findings} truncated={report.findingsTruncated}/>
  </div>:<section className="form-panel"><p role="status">{analysis.errorMessage||'A report is unavailable for this analysis.'}</p>{['pending','fetching','analyzing','scoring'].includes(analysis.status)&&analysis.repositoryId&&<Link to={`/dashboard/analysis/run/${analysis.repositoryId._id}?job=${id}`}>View progress</Link>}</section>}
 </main>;
}
