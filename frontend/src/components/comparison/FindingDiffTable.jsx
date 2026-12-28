import {useMemo,useState} from 'react';
import FindingDetailsDrawer from './FindingDetailsDrawer';

export default function FindingDiffTable({findings=[],filters={}}){
 const [requestedPage,setPage]=useState(1),[size,setSize]=useState(10),[detail,setDetail]=useState(null);
 const rows=useMemo(()=>{
  const search=filters.search?.trim().toLowerCase();
  return findings.filter(finding=>{
   const versions=[finding.previous,finding.current].filter(Boolean);
   return (!filters.status||finding.status===filters.status)
    && (!search||versions.some(version=>[version.ruleId,version.filePath,version.description]
     .some(value=>value?.toLowerCase().includes(search))))
    && (!filters.severity||versions.some(version=>version.severity===filters.severity))
    && (!filters.category||versions.some(version=>version.category===filters.category));
  }).sort((first,second)=>first.status.localeCompare(second.status));
 },[findings,filters]);
 const pages=Math.max(1,Math.ceil(rows.length/size));
 const page=Math.min(requestedPage,pages);
 const shown=rows.slice((page-1)*size,page*size);
 return <>
  <div className="table-toolbar">
   <span>{rows.length} matching findings</span>
   <select aria-label="Findings per page" value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1)}}>
    <option>10</option><option>25</option><option>50</option>
   </select>
  </div>
  <div className="history-list">{shown.map((finding,index)=>{
   const {previous,current}=finding,version=current||previous;
   return <article className="history-item" key={`${version?.ruleId}-${version?.filePath}-${version?.line}-${index}`}>
    <span><small>Status</small><br/>{finding.status}</span>
    <span><small>Severity</small><br/>{previous?.severity??'None'} to {current?.severity??'None'}</span>
    <span><small>Rule / file</small><br/>{version?.ruleId} / {version?.filePath}</span>
    <button className="secondary-button" onClick={()=>setDetail(finding)}>Details</button>
   </article>;
  })}</div>
  {pages>1&&<div className="pagination">
   <button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button>
   <span>Page {page} of {pages}</span>
   <button disabled={page>=pages} onClick={()=>setPage(page+1)}>Next</button>
  </div>}
  <FindingDetailsDrawer finding={detail} onClose={()=>setDetail(null)}/>
 </>;
}
