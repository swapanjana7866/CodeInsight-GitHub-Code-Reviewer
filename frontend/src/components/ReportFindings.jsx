import {useMemo,useState} from 'react';
import {Brain} from 'lucide-react';
import FindingExplanationModal from './ai/FindingExplanationModal';
import {scoreLabel} from './ReportEvidence';

const severities=['critical','high','medium','low','informational'];
const label=value=>value?scoreLabel(value).replace(/^./,letter=>letter.toUpperCase()):'Unclassified';

export default function ReportFindings({findings=[],truncated}){
 const [query,setQuery]=useState(''),[severity,setSeverity]=useState(''),[category,setCategory]=useState('');
 const [sort,setSort]=useState('severity'),[group,setGroup]=useState('severity'),[selected,setSelected]=useState(null);
 const categories=[...new Set(findings.map(finding=>finding.category).filter(Boolean))].sort();
 const groups=useMemo(()=>{
  const search=query.trim().toLowerCase();
  const matches=findings.map((finding,index)=>({finding,index})).filter(({finding:f})=>
   (!severity||f.severity===severity)&&(!category||f.category===category)
   &&[f.filePath,f.ruleId,f.description].some(text=>String(text??'').toLowerCase().includes(search)));
  const rank=value=>severities.includes(value)?severities.indexOf(value):severities.length;
  const fileSort=(a,b)=>String(a.finding.filePath).localeCompare(String(b.finding.filePath))||(a.finding.line??0)-(b.finding.line??0);
  matches.sort((a,b)=>(sort==='severity'?rank(a.finding.severity)-rank(b.finding.severity):sort==='rule'?String(a.finding.ruleId).localeCompare(String(b.finding.ruleId)):0)||fileSort(a,b));
  const grouped=matches.reduce((out,row)=>{
   const key=row.finding[group]||'unclassified';
   (out[key]??=[]).push(row);
   return out;
  },Object.create(null));
  return Object.entries(grouped).sort(([a],[b])=>group==='severity'?rank(a)-rank(b):a.localeCompare(b));
 },[findings,query,severity,category,sort,group]);
 return <section className="form-panel evidence-panel"><h2>Findings</h2>
  <div className="repo-toolbar">
   <label className="field">Search findings<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <label className="field">Severity<select value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">All severities</option>{severities.map(item=><option key={item} value={item}>{label(item)}</option>)}</select></label>
   <label className="field">Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{categories.map(item=><option key={item} value={item}>{label(item)}</option>)}</select></label>
   <label className="field">Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="severity">Severity</option><option value="file">File and line</option><option value="rule">Rule</option></select></label>
   <label className="field">Group by<select value={group} onChange={e=>setGroup(e.target.value)}><option value="severity">Severity</option><option value="category">Category</option></select></label>
  </div>
  {truncated&&<p className="field-note">This report stores the first 1,500 findings.</p>}
  {!groups.length&&<p className="muted">No findings match this view.</p>}
  {groups.map(([name,items])=><section key={name}><h3>{label(name)} ({items.length})</h3>{items.map(({finding:f,index})=>
   <details className="finding" key={index}><summary><span className={`severity ${f.severity}`}>{f.severity}</span><strong>{f.ruleId}</strong><span>{f.filePath}:{f.line}</span></summary>
    <p>{f.description}</p><p>{f.improvement}</p><small>Confidence {f.confidence||'unavailable'}</small>
    <div className="button-row"><button className="secondary-button" onClick={()=>setSelected(f)}><Brain size={15}/> Explain finding</button></div>
   </details>)}</section>)}
  {selected&&<FindingExplanationModal finding={selected} onClose={()=>setSelected(null)}/>}
 </section>;
}
