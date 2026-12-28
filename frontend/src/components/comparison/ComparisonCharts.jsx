import {scoreLabel} from '../ReportEvidence';
const percent=value=>value==null?'Unavailable':`${value}%`;
const delta=value=>value==null?'Unavailable':`${value>0?'+':''}${value}`;

function ScoreBar({label,value}){
 return <div>
  <small>{label}</small>
  {value==null?<p>Unavailable</p>:<div className="comparison-meter">
   <meter min="0" max="100" value={value} aria-label={label}/><span>{value}</span>
  </div>}
 </div>;
}

export default function ComparisonCharts({first={},second={},changes={}}){
 const rows=[['Overall',first.score,second.score,changes.overall],
  ...Object.entries(changes.categories||{}).map(([key,change])=>[scoreLabel(key),first.categories?.[key],second.categories?.[key],change])];
 return <section className="form-panel evidence-panel" aria-label="Score comparison">
  <h2>Score comparison</h2>
  <p>Coverage {percent(first.coverage)} to {percent(second.coverage)}</p>
  <div className="result-cards">{rows.map(([title,previous,current,change])=>
   <article key={title}><h3>{title}</h3>
    <ScoreBar label={`Previous ${title.toLowerCase()}`} value={previous}/>
    <ScoreBar label={`Current ${title.toLowerCase()}`} value={current}/>
    <p>Change {delta(change)}</p>
   </article>)}</div>
 </section>;
}
