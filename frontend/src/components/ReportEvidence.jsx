const labels={security:'Security',maintainability:'Maintainability',codeQuality:'Code quality',complexity:'Complexity',documentation:'Documentation'};
export const scoreLabel=key=>labels[key]||key;
const value=(number,suffix='')=>Number.isFinite(number)?number+suffix:'Unavailable';

export default function ReportEvidence({report}){
 const coverage=report.coverage||{}, metrics=report.metrics||{}, explanation=report.scoreExplanation||{};
 const skipped=Array.isArray(coverage.skippedFiles)?coverage.skippedFiles:[];
 const files=Array.isArray(report.fileMetrics)?report.fileMetrics:[];
 return <section className="form-panel evidence-panel">
  <h2>Analysis evidence</h2>
  <dl className="evidence-grid">
   {Object.entries({'Supported files':coverage.supportedFiles,'Downloaded files':coverage.downloadedFiles,'Analyzed files':coverage.analyzedFiles,'Failed files':coverage.failedFiles,'Source lines':metrics.sourceLines,'Average complexity':metrics.averageComplexity,'Maximum nesting':metrics.maxNesting,'Documented functions':metrics.documentedFunctions,'Functions':metrics.functions,'Duplicated lines':report.duplicates?.duplicatedLines,'Duplication':value(report.duplicates?.percentage,'%')}).map(([label,metric])=><div key={label}><dt>{label}</dt><dd>{metric??'Unavailable'}</dd></div>)}
  </dl>
  {coverage.incompleteTree&&<p className="field-note">GitHub returned an incomplete file tree.</p>}
  {(coverage.analyzerFailures||[]).map(({service,reason})=><p key={service} className="field-note">{service} - {reason}</p>)}
  {Object.keys(coverage.exclusions||{}).length>0&&<details className="finding"><summary>Source exclusions</summary>
   <ul>{Object.entries(coverage.exclusions).map(([reason,count])=><li key={reason}>{reason} ({count})</li>)}</ul>
  </details>}
  <details className="finding"><summary>Scoring method</summary>
   <p>Version {report.scoreVersion||'unavailable'}. The overall score requires sufficient coverage and scored categories. Coverage threshold {value(explanation.minimumCoveragePercent,'%')}.</p>
   {explanation.excludedCategories?.length>0&&<p>Unavailable categories {explanation.excludedCategories.map(scoreLabel).join(', ')}.</p>}
  </details>
  <details className="finding"><summary>File results ({files.length})</summary>
   {files.length?<ul className="evidence-list">{files.map(file=><li key={file.path}><code>{file.path}</code><span>{file.failed?(file.errorMessage||'Analysis failed'):`${file.language} | ${value(file.sourceLines)} source lines | Complexity ${value(file.averageComplexity)}`}</span></li>)}</ul>:<p>No file results recorded.</p>}
  </details>
  <details className="finding"><summary>Skipped files ({skipped.length})</summary>
   {skipped.length?<ul className="evidence-list">{skipped.map(file=><li key={file.path}><code>{file.path}</code><span>{file.reason}</span></li>)}</ul>:<p>No skipped files recorded.</p>}
  </details>
  {report.duplicates?.blocks?.length>0&&<details className="finding"><summary>Duplicate blocks ({report.duplicates.blocks.length} stored)</summary>
   <ul className="evidence-list">{report.duplicates.blocks.map(({first,second},index)=><li key={index}><code>{first.path}:{first.start} and {second.path}:{second.start}</code></li>)}</ul>
  </details>}
 </section>;
}
