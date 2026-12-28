import {useState} from 'react';
import toast from 'react-hot-toast';
import {api,errorMessage} from '../services/api';

function download(blob,filename){
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;
 link.download=filename;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function ReportTools({analysisId}){
 const [busy,setBusy]=useState(false);

 async function exportFile(type){
  if(busy)return;
  setBusy(true);
  try{
   const response=await api.get(`/reports/${analysisId}/${type}`,{responseType:type==='pdf'?'blob':'json'});
   download(type==='pdf'?response.data:new Blob([JSON.stringify(response.data,null,2)],{type:'application/json'}),`codeinsight-${analysisId}.${type}`);
  }catch(error){
   toast.error(errorMessage(error));
  }finally{
   setBusy(false);
  }
 }
 return (
  <div className="report-actions">
   <button className="secondary-button" disabled={busy} onClick={()=>exportFile('pdf')}>Download PDF</button>
   <button className="secondary-button" disabled={busy} onClick={()=>exportFile('json')}>Download JSON</button>
  </div>
 );
}
