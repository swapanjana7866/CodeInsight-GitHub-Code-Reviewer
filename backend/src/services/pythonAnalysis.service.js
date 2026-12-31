import axios from 'axios';
import {ApiError} from '../utils/ApiError.js';

const serviceUrl=()=> (process.env.ANALYSIS_SERVICE_URL||'http://127.0.0.1:5001').replace(/\/+$/,'');
const serviceHeaders=()=>({'X-Service-Key':process.env.ANALYSIS_SERVICE_KEY});
const maxBodyLength=6*1024*1024;

export async function pythonHealth(){
 if(!process.env.ANALYSIS_SERVICE_KEY) return 'unavailable';
 try{
  const {data}=await axios.get(`${serviceUrl()}/health`,{headers:serviceHeaders(),timeout:2000,maxRedirects:0});
  if(data?.status==='ok'&&data.service==='analysis'&&data.authenticated===true) return 'connected';
 }catch{}
 return 'unavailable';
}

export function* pythonBatches(files){
 let batch=[], bytes=Buffer.byteLength('{"files":[]}');
 for(const file of files){
  const size=Buffer.byteLength(JSON.stringify(file));
  if(batch.length&&bytes+1+size>maxBodyLength){
   yield batch;
   batch=[];
   bytes=Buffer.byteLength('{"files":[]}');
  }
  bytes+=size+Number(batch.length>0);
  batch.push(file);
 }
 if(batch.length) yield batch;
}

export async function pythonAnalyze(files,signal){
 const results=[];
 try{
  for(const batch of pythonBatches(files)){
   const {data}=await axios.post(`${serviceUrl()}/api/analyze`,{files:batch},{
    headers:serviceHeaders(),timeout:25000,maxBodyLength,maxRedirects:0,signal
   });
   if(!Array.isArray(data?.results)||data.results.length!==batch.length||
    data.results.some(result=>!result||typeof result.failed!=='boolean'||(!result.failed&&!result.metrics))){
    throw new ApiError(502,'Python analysis service returned incomplete results');
   }
   results.push(...data.results);
  }
  return {results};
 }catch(error){
  if(error instanceof ApiError) throw error;
  const status=error.response?.status;
  if(status===401) throw new ApiError(502,'Python analysis service rejected the configured service key');
  if(status===400||status===413) throw new ApiError(502,'Python analysis service rejected the file batch');
  if(status===504||error.code==='ECONNABORTED') throw new ApiError(504,'Python analysis worker timed out');
  throw new ApiError(502,'Python analysis service unavailable or worker failed');
 }
}
