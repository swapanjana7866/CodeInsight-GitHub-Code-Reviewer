import mongoose from 'mongoose';
import {measureHealth} from './health.controller.js';
import User from '../models/User.js';import Repository from '../models/Repository.js';import Analysis from '../models/Analysis.js';import AIReview from '../models/AIReview.js';import AdminAuditLog from '../models/AdminAuditLog.js';import {apiResponse} from '../utils/ApiResponse.js';import {ApiError} from '../utils/ApiError.js';import {audit} from '../services/audit.service.js';import {cancelAnalysis as cancelJob} from '../services/analysis.service.js';
const literalSearch=value=>String(value).slice(0,80).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const page=q=>{const p=Math.max(1,Math.min(10000,parseInt(q.page,10)||1)),n=Math.min(50,Math.max(1,parseInt(q.pageSize,10)||10));return{p,n,s:(p-1)*n}};const date=(q,f)=>{if(q.from||q.to){const d={};if(q.from)d.$gte=new Date(q.from);if(q.to)d.$lte=new Date(/^\d{4}-\d{2}-\d{2}$/.test(q.to)?q.to+'T23:59:59.999Z':q.to);if(Object.values(d).some(x=>Number.isNaN(x.getTime()))||d.$gte>d.$lte)throw new ApiError(400,'Invalid date range');f.createdAt=d}};const num=(q,f,k)=>{if(q.min!=null&&q.min!==''||q.max!=null&&q.max!==''){const d={};if(q.min!=null&&q.min!=='')d.$gte=Number(q.min);if(q.max!=null&&q.max!=='')d.$lte=Number(q.max);if(Object.values(d).some(value=>!Number.isFinite(value))||d.$gte>d.$lte)throw new ApiError(400,'Invalid numeric range');f[k]=d}};
export async function stats(_q,r){const[users,activeUsers,repositories,analyses,completed,failed,ai]=await Promise.all([User.countDocuments(),User.countDocuments({isActive:true}),Repository.countDocuments(),Analysis.countDocuments(),Analysis.countDocuments({status:'completed'}),Analysis.countDocuments({status:'failed'}),AIReview.countDocuments()]);r.json(apiResponse({users,activeUsers,repositories,analyses,completed,failed,aiReviews:ai}))}export async function users(q,r){const{p,n,s}=page(q.query),f=q.query.search?{$or:[{fullName:{$regex:literalSearch(q.query.search),$options:'i'}},{email:{$regex:literalSearch(q.query.search),$options:'i'}}]}:{};if(q.query.status==='active'||q.query.status==='suspended')f.isActive=q.query.status==='active';const[i,t]=await Promise.all([User.find(f).select('-password -tokenVersion').sort({createdAt:-1}).skip(s).limit(n).lean(),User.countDocuments(f)]);r.json(apiResponse({items:i,total:t,page:p,pages:Math.max(1,Math.ceil(t/n))}))}export async function reactivate(q,r){if(!mongoose.isObjectIdOrHexString(q.params.id))throw new ApiError(400,'Invalid user ID');const u=await User.findByIdAndUpdate(q.params.id,{isActive:true},{new:true}).select('-password -tokenVersion');if(!u)throw new ApiError(404,'User not found');await audit({administratorId:q.user._id,action:'user.reactivate',targetType:'user',targetId:u.id,description:'User reactivated'});r.json(apiResponse(u))}export async function suspend(q,r){if(!mongoose.isObjectIdOrHexString(q.params.id))throw new ApiError(400,'Invalid user ID');if(q.user._id.equals(q.params.id))throw new ApiError(400,'You cannot suspend yourself');const u=await User.findByIdAndUpdate(q.params.id,{isActive:false,$inc:{tokenVersion:1}},{new:true}).select('-password -tokenVersion');if(!u)throw new ApiError(404,'User not found');await audit({administratorId:q.user._id,action:'user.suspend',targetType:'user',targetId:u.id,description:'User suspended'});r.json(apiResponse(u))}
export async function repositories(q,r){
 const filter={};
 if(q.query.search)filter.repositoryName={$regex:literalSearch(q.query.search),$options:'i'};
 if(q.query.language)filter.primaryLanguage=String(q.query.language).slice(0,40);
 date(q.query,filter);
 const bounds={};
 num(q.query,bounds,'qualityScore');
 const {p,n,s}=page(q.query);
 const field=new Map([['name','repositoryName'],['repositoryName','repositoryName'],['language','primaryLanguage'],['primaryLanguage','primaryLanguage']]).get(q.query.sort)||'createdAt';
 const sort={[field]:q.query.direction==='asc'?1:-1,_id:-1};
 const projection={repositoryName:1,repositoryUrl:1,description:1,primaryLanguage:1,createdAt:1,updatedAt:1,lastSyncedAt:1,owner:1};
 let items,total;
 if(bounds.qualityScore){
  const [result]=await Repository.aggregate([
   {$match:filter},
   {$lookup:{from:Analysis.collection.name,localField:'_id',foreignField:'repositoryId',
    pipeline:[{$match:{status:{$in:['completed','partially_completed']}}},{$sort:{createdAt:-1,_id:-1}},{$limit:1},{$project:{qualityScore:1}}],as:'latestAnalysis'}},
   {$set:{qualityScore:{$first:'$latestAnalysis.qualityScore'}}},
   {$match:bounds},
   {$facet:{items:[{$sort:sort},{$skip:s},{$limit:n},{$project:{...projection,qualityScore:1}}],count:[{$count:'total'}]}}
  ]);
  items=result.items;
  total=result.count[0]?.total||0;
 }else{
  [items,total]=await Promise.all([Repository.find(filter).select(projection).sort(sort).skip(s).limit(n).lean(),Repository.countDocuments(filter)]);
 }
 r.json(apiResponse({items,total,page:p,pages:Math.max(1,Math.ceil(total/n)),pageSize:n}));
}
export async function analyses(q,r){const f={};if(q.query.status)f.status=String(q.query.status);date(q.query,f);num(q.query,f,'qualityScore');const{p,n,s}=page(q.query),sort={[['score','duration','createdAt'].includes(q.query.sort)?({score:'qualityScore',duration:'durationMs',createdAt:'createdAt'}[q.query.sort]):'createdAt']:q.query.direction==='asc'?1:-1};const[i,t,summary]=await Promise.all([Analysis.find(f).sort(sort).skip(s).limit(n).populate('repositoryId','repositoryName owner').select('-coverage.analyzerFailures').lean(),Analysis.countDocuments(f),Analysis.aggregate([{$group:{_id:'$status',count:{$sum:1}}}])]);r.json(apiResponse({items:i,total:t,page:p,pages:Math.max(1,Math.ceil(t/n)),pageSize:n,summary:Object.fromEntries(summary.map(x=>[x._id,x.count]))}))}
export async function cancelAnalysis(q,r){
 if(!mongoose.isObjectIdOrHexString(q.params.id))throw new ApiError(400,'Invalid analysis ID');
 const job=await cancelJob({_id:q.params.id},'Cancelled by administrator');
 if(!job)throw new ApiError(409,'Analysis is not eligible for cancellation');
 await audit({administratorId:q.user._id,action:'analysis.cancel',targetType:'analysis',targetId:job.id,description:'Analysis cancelled'});
 r.json(apiResponse(job));
}
export async function health(_q,r){
 r.json(apiResponse({...await measureHealth(),memory:process.memoryUsage()}));
}
export async function aiUsage(_q,r){const t=await AIReview.countDocuments();r.json(apiResponse({total:t,cachedReviews:t,quotaPerUser:Number(process.env.GEMINI_DAILY_LIMIT||5)}))}export async function logs(q,r){const f={};if(q.query.action)f.action=String(q.query.action).slice(0,80);if(['success','failure'].includes(q.query.status))f.status=q.query.status;if(q.query.targetType)f.targetType=String(q.query.targetType).slice(0,40);date(q.query,f);const{p,n,s}=page(q.query),[i,t]=await Promise.all([AdminAuditLog.find(f).sort({createdAt:q.query.direction==='asc'?1:-1}).skip(s).limit(n).populate('administratorId','fullName email').lean(),AdminAuditLog.countDocuments(f)]);r.json(apiResponse({items:i,total:t,page:p,pages:Math.max(1,Math.ceil(t/n)),pageSize:n}))}
