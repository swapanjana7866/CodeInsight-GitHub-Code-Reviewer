import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useParams,useSearchParams} from 'react-router-dom';
import {CheckCircle2,LoaderCircle} from 'lucide-react';
import {api,errorMessage} from '../services/api';

const labels={
 pending:'Pending',fetching:'Fetching repository',analyzing:'Analyzing source files',
 scoring:'Calculating quality scores',completed:'Completed',partially_completed:'Partially completed',
 failed:'Failed',cancelled:'Cancelled'
};
const stages=['pending','fetching','analyzing','scoring','completed'];
const stoppedStatuses=['failed','cancelled'];

export default function AnalysisProgressPage(){
 const {id:repositoryId}=useParams();
 return <AnalysisProgress key={repositoryId} repositoryId={repositoryId}/>;
}

function AnalysisProgress({repositoryId}){
 const navigate=useNavigate();
 const [params,setParams]=useSearchParams();
 const analysisId=params.get('job');
 const requestedBranch=params.get('branch');
 const lock=useRef(false);
 const startRequest=useRef(null);
 const queuedHere=useRef(null);
 const [job,setJob]=useState(null);
 const [error,setError]=useState('');
 const [starting,setStarting]=useState(false);
 const [cancelling,setCancelling]=useState(false);
 const currentJob=job?._id===analysisId?job:null;
 const failed=currentJob?.status==='failed';
 const branch=currentJob?.branch??requestedBranch;
 const repositoryPath=`/dashboard/repositories/${repositoryId}${branch?`?${new URLSearchParams({branch})}`:''}`;

 useEffect(()=>{
  setError('');
  return ()=>startRequest.current?.abort();
 },[analysisId,requestedBranch]);

 async function start(){
  if(lock.current||(analysisId&&!failed))return;
  lock.current=true;
  const controller=new AbortController();
  startRequest.current=controller;
  setStarting(true);
  setError('');
  try{
   const response=await api.post('/analysis/run',{repositoryId,...(branch?{branch}:{})},{timeout:50000,signal:controller.signal});
   if(controller.signal.aborted)return;
   const queued=response.data.data;
   queuedHere.current=queued.id;
   setParams({job:queued.id,branch:queued.branch},{replace:true});
  }catch(error){
   if(!controller.signal.aborted)setError(errorMessage(error));
  }finally{
   lock.current=false;
   startRequest.current=null;
   setStarting(false);
  }
 }

 async function cancel(){
  if(cancelling||!window.confirm('Cancel this analysis?'))return;
  setCancelling(true);
  try{
   const response=await api.post(`/analysis/${analysisId}/cancel`);
   setJob(response.data.data);
   setError('');
  }catch(error){
   setError(errorMessage(error));
  }finally{
   setCancelling(false);
  }
 }

 useEffect(()=>{
  if(!analysisId)return;
  let timer,controller,stopped=false;
  async function poll(){
   controller=new AbortController();
   try{
    const response=await api.get(`/analysis/${analysisId}/status`,{signal:controller.signal});
    if(stopped)return;
    const nextJob=response.data.data;
    if(String(nextJob.repositoryId)!==repositoryId||
     (requestedBranch&&nextJob.branch!==requestedBranch)||
     (nextJob.status==='failed'&&queuedHere.current!==analysisId)){
     setJob(null);
     setError('');
     const freshBranch=requestedBranch||(String(nextJob.repositoryId)===repositoryId?nextJob.branch:null);
     setParams(freshBranch?{branch:freshBranch}:{},{replace:true});
     return;
    }
    setError('');
    setJob(nextJob);
    if(['completed','partially_completed'].includes(nextJob.status)){
     navigate(`/dashboard/analysis/${analysisId}`,{replace:true});
    }else if(!stoppedStatuses.includes(nextJob.status)){
     timer=setTimeout(poll,3000);
    }
   }catch(error){
    if(stopped)return;
    if(error.response?.status===404){
     setJob(null);
     setParams(requestedBranch?{branch:requestedBranch}:{},{replace:true});
     return;
    }
    setError(errorMessage(error));
    if(![400,401,403].includes(error.response?.status)) timer=setTimeout(poll,5000);
   }
  }
  poll();
  return ()=>{
   stopped=true;
   clearTimeout(timer);
   controller?.abort();
  };
 },[analysisId,navigate,repositoryId,requestedBranch,setParams]);

 if(!currentJob)return <main className="dash-content">
  <h1>Run code analysis</h1>
  {branch&&<p className="page-description">Branch <code>{branch}</code></p>}
  {error&&<p className="form-error" role="alert">{error}</p>}
  {analysisId
   ? error?<Link className="secondary-button" to="/dashboard/repositories">Back to repositories</Link>:<p role="status">Loading analysis status...</p>
   : <div className="button-row"><button className="button" disabled={starting} onClick={start}>{starting?'Starting analysis...':'Start analysis'}</button>
    <Link className="secondary-button" to={repositoryPath}>Back to repository</Link></div>}
 </main>;

 const stopped=stoppedStatuses.includes(currentJob.status);
 const progress=Number.isFinite(currentJob.progress)?currentJob.progress:null;
 return <main className="dash-content">
  <span className="kicker">CODE ANALYSIS</span>
  <h1>{labels[currentJob.status]||currentJob.status}</h1>
  <p className="page-description">{stopped?'The analysis has stopped.':'Live status from the analysis worker.'}</p>
  <section className="form-panel">
   {!stopped&&<>
    <div className="analysis-stage-list">{stages.map((stage,index)=>{
     const done=currentJob.status==='completed'||stages.indexOf(currentJob.status)>index;
     const active=currentJob.status===stage;
     return <div className={`analysis-stage ${done?'done':''} ${active?'current':''}`} key={stage}>
      {done?<CheckCircle2 size={20}/>:active?<LoaderCircle className="spin" size={20}/>:<span>{index+1}</span>}
      <strong>{labels[stage]}</strong>
     </div>;
    })}</div>
    <div className="analysis-progress" role="progressbar" aria-label="Analysis progress"
     aria-valuenow={progress??undefined} aria-valuemin={0} aria-valuemax={100}>
     <div style={{width:progress!=null?`${progress}%`:undefined}}/>
    </div>
    <p><strong>{progress!=null?`${progress}%`:'Unavailable'}</strong> actual worker progress</p>
   </>}
   <div className="metadata-row">
    {branch&&<span>Branch: {branch}</span>}
    {currentJob.commitSHA&&<span>Commit: <code>{currentJob.commitSHA.slice(0,12)}</code></span>}
    <span>Started: {currentJob.createdAt?new Date(currentJob.createdAt).toLocaleString():'Unavailable'}</span>
    <span>Supported: {currentJob.coverage?.supportedFiles??'Unavailable'}</span>
    <span>Analyzed: {currentJob.coverage?.analyzedFiles??'Unavailable'}</span>
   </div>
   {stopped&&<p className={failed?'form-error':'muted'}>{currentJob.errorMessage||`Analysis ${currentJob.status}.`}</p>}
   {error&&error!==currentJob.errorMessage&&<p role="alert" className="form-error">{error}</p>}
   <div className="button-row">
    {failed&&<button className="button" onClick={start} disabled={starting}>{starting?'Starting analysis...':'Retry Analysis'}</button>}
    {failed&&currentJob.coverage?.supportedFiles!=null&&<Link className="secondary-button" to={`/dashboard/analysis/${analysisId}`}>View analysis evidence</Link>}
    {stopped?<Link className="secondary-button" to={repositoryPath}>Back to repository</Link>
     :<button className="secondary-button" disabled={cancelling} onClick={cancel}>{cancelling?'Cancelling...':'Cancel analysis'}</button>}
   </div>
  </section>
 </main>;
}
