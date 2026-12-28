export default function ComparisonWarnings({warnings=[]}){return warnings.length?<div className="form-error">{warnings.map(x=><p key={x}>{x}</p>)}</div>:null}
