import {useEffect,useState} from 'react';
import {api,errorMessage} from '../services/api';
import ComparisonSummary from '../components/comparison/ComparisonSummary';
import FindingDiffTable from '../components/comparison/FindingDiffTable';
import FindingDiffFilters from '../components/comparison/FindingDiffFilters';
import ComparisonCharts from '../components/comparison/ComparisonCharts';
import ComparisonWarnings from '../components/comparison/ComparisonWarnings';

export default function CompareReportsAdvanced(){
 const [reports,setReports]=useState([]),[page,setPage]=useState(1),[pages,setPages]=useState(1);
 const [first,setFirst]=useState(''),[second,setSecond]=useState(''),[result,setResult]=useState(null);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [filters,setFilters]=useState({search:'',severity:'',category:'',status:''});

 useEffect(()=>{
  const request=new AbortController();
  setLoading(true);
  setError('');
  api.get('/analysis/history',{params:{page,reportsOnly:true},signal:request.signal})
   .then(({data:{data}})=>{
    setReports(previous=>[...new Map([...previous,...data.items].map(item=>[item._id,item])).values()]);
    setPages(data.pages);
   })
   .catch(e=>{
    if(!request.signal.aborted)setError(errorMessage(e));
   })
   .finally(()=>{
    if(!request.signal.aborted)setLoading(false);
   });
  return ()=>request.abort();
 },[page]);

 const baseline=reports.find(report=>report._id===first);
 const candidates=reports.filter(report=>report._id!==first&&(!baseline||report.repositoryId?._id===baseline.repositoryId?._id));
 const option=report=><option key={report._id} value={report._id}>
  {report.repositoryId?.repositoryName||'Repository unavailable'} ({new Date(report.createdAt).toLocaleString()})
 </option>;

 async function compare(event){
  event.preventDefault();
  if(busy||!first||!second)return;
  setBusy(true);
  setResult(null);
  setError('');
  try{
   const response=await api.post('/reports/compare',{firstId:first,secondId:second});
   setResult(response.data.data);
  }catch(e){
   setError(errorMessage(e));
  }finally{
   setBusy(false);
  }
 }

 return <main className="dash-content">
  <h1>Compare reports</h1>
  <form className="form-panel" onSubmit={compare}>
   <div className="selection-grid">
    <label>Previous report<select value={first} disabled={busy} onChange={e=>{setFirst(e.target.value);setSecond('');setResult(null)}} required>
     <option value="">Choose baseline</option>{reports.map(option)}
    </select></label>
    <label>Current report<select value={second} disabled={busy||!first} onChange={e=>{setSecond(e.target.value);setResult(null)}} required>
     <option value="">Choose current</option>{candidates.map(option)}
    </select></label>
   </div>
   <div className="button-row">
    <button className="button" disabled={busy||!first||!second}>{busy?'Comparing...':'Compare reports'}</button>
    {page<pages&&<button className="secondary-button" type="button" disabled={loading||busy} onClick={()=>setPage(value=>value+1)}>Load older reports</button>}
   </div>
   {loading&&<p role="status">Loading reports...</p>}
   {!loading&&!error&&!reports.length&&<p className="muted">Run analyses on the same repository to compare reports.</p>}
  </form>
  {error&&<p className="form-error" role="alert">{error}</p>}
  {result&&<>
   <ComparisonWarnings warnings={result.findingDiff?.warnings||[]}/>
   <ComparisonCharts first={result.first} second={result.second} changes={result.changes}/>
   <ComparisonSummary summary={result.findingDiff?.summary} active={filters.status} onSelect={status=>setFilters({...filters,status})}/>
   <FindingDiffFilters value={filters} onChange={setFilters}/>
   <FindingDiffTable findings={result.findingDiff?.findings||[]} filters={filters}/>
  </>}
 </main>;
}
