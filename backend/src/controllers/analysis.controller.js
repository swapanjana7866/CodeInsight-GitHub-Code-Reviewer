import mongoose from 'mongoose';import Analysis from '../models/Analysis.js';import Report from '../models/Report.js';import Repository from '../models/Repository.js';import {startAnalysis,cancelAnalysis,working} from '../services/analysis.service.js';import {bodyKeys} from '../validators/auth.validators.js';import {ApiError} from '../utils/ApiError.js';import {apiResponse} from '../utils/ApiResponse.js';
const owned=req=>{if(!mongoose.isValidObjectId(req.params.id))throw new ApiError(400,'Invalid analysis ID');return {_id:req.params.id,userId:req.user._id}};
export async function run(req,res){
 bodyKeys(req.body,['repositoryId','branch']);
 const controller=new AbortController();
 const disconnect=()=>controller.abort();
 res.once('close',disconnect);
 try {
  const job=await startAnalysis(req.user._id,req.body.repositoryId,req.body.branch,controller.signal);
  res.status(202).json(apiResponse({id:job.id,status:job.status,progress:job.progress,branch:job.branch,commitSHA:job.commitSHA},'Analysis queued'));
 } finally {
  res.off('close',disconnect);
 }
}
export async function status(req,res){const job=await Analysis.findOne(owned(req)).select('status progress errorMessage createdAt finishedAt coverage branch commitSHA repositoryId').lean();if(!job)throw new ApiError(404,'Analysis not found');res.json(apiResponse(job))}
export async function details(req,res){const job=await Analysis.findOne(owned(req)).populate('repositoryId','repositoryName owner repositoryUrl').lean();if(!job)throw new ApiError(404,'Analysis not found');const report=await Report.findOne({analysisId:job._id,userId:req.user._id}).lean();res.json(apiResponse({analysis:job,report}))}
export async function history(req,res){const page=Math.max(1,Math.min(10000,parseInt(req.query.page,10)||1)),limit=12,filter={userId:req.user._id};if(typeof req.query.status==='string'&&['pending','fetching','analyzing','scoring','completed','partially_completed','failed','cancelled'].includes(req.query.status))filter.status=req.query.status;if(req.query.reportsOnly==='true')filter.status={$in:['completed','partially_completed']};if(typeof req.query.search==='string'&&req.query.search.trim()){const safe=req.query.search.trim().slice(0,100).replace(/[^A-Za-z0-9 _.-]/g,'');const repos=await Repository.find({userId:req.user._id,repositoryName:{$regex:safe,$options:'i'}}).select('_id');filter.repositoryId={$in:repos.map(x=>x._id)}}const [items,total]=await Promise.all([Analysis.find(filter).sort({createdAt:-1}).skip((page-1)*limit).limit(limit).populate('repositoryId','repositoryName owner').lean(),Analysis.countDocuments(filter)]);res.json(apiResponse({items,total,page,pages:Math.max(1,Math.ceil(total/limit))}))}
export async function cancel(req,res){
 const filter=owned(req);
 const job=await cancelAnalysis(filter,'Cancelled by owner');
 if(!job){
  if(!await Analysis.exists(filter))throw new ApiError(404,'Analysis not found');
  throw new ApiError(409,'Analysis is no longer running');
 }
 res.status(202).json(apiResponse(job,'Analysis cancelled'));
}
export async function remove(req,res){const filter=owned(req);const job=await Analysis.findOne(filter);if(!job)throw new ApiError(404,'Analysis not found');if(working.includes(job.status)){if(!await cancelAnalysis(filter,'Cancelled by owner'))throw new ApiError(409,'Analysis status changed; refresh and retry');return res.status(202).json(apiResponse(null,'Analysis cancelled'))}const session=await mongoose.startSession();try{await session.withTransaction(async()=>{await Report.deleteOne({analysisId:job._id,userId:req.user._id}).session(session);await Analysis.deleteOne(filter).session(session)});res.json(apiResponse(null,'Local analysis deleted'))}finally{await session.endSession()}}
