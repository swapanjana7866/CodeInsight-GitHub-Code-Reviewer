import {useEffect,useRef,useState} from 'react';
import {Copy} from 'lucide-react';
import {getLocalExplanation} from '../../utils/findingExplanations';

export default function FindingExplanationModal({finding,onClose}){
 const dialog=useRef(null);
 const [copyStatus,setCopyStatus]=useState('');
 const local=getLocalExplanation(finding);
 useEffect(()=>{
  const element=dialog.current;
  const trigger=document.activeElement;
  element.showModal();
  return ()=>{
   element.close();
   trigger?.focus();
  };
 },[]);
 async function copy(){
  try{
   await navigator.clipboard.writeText([local.title,local.explanation,local.recommendation].join('\n'));
   setCopyStatus('Explanation copied.');
  }catch{
   setCopyStatus('Clipboard unavailable. You can select and copy the text.');
  }
 }
 return <dialog ref={dialog} className="form-panel native-dialog" aria-labelledby="finding-dialog-title"
   onCancel={event=>{event.preventDefault();onClose()}}>
  <span className={`severity ${finding.severity}`}>{finding.severity}</span>
  <h2 id="finding-dialog-title">{finding.ruleId||'Finding explanation'}</h2>
  <p className="muted">{finding.filePath}:{finding.line??'?'}</p>
  <h3>Local rule-based explanation</h3><p>{local.explanation}</p>
  <h3>Why it matters</h3><p>{local.why}</p>
  <h3>Recommended improvement</h3><p>{local.recommendation}</p>
  <p className="field-note">Gemini explanations are currently unavailable.</p>
  <p role="status">{copyStatus}</p>
  <div className="button-row"><button className="secondary-button" onClick={copy}><Copy size={15}/>Copy local explanation</button><button className="secondary-button" onClick={onClose}>Close</button></div>
 </dialog>;
}
