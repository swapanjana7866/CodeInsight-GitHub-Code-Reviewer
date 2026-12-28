import mongoose from 'mongoose';import AIReview from '../models/AIReview.js';import Analysis from '../models/Analysis.js';import {generateReview} from '../services/ai.service.js';import {ApiError} from '../utils/ApiError.js';import {apiResponse} from '../utils/ApiResponse.js';
const own=req=>{if(!mongoose.isValidObjectId(req.params.analysisId))throw new ApiError(400,'Invalid analysis ID');return{analysisId:req.params.analysisId,userId:req.user._id}};
export async function review(req,res){console.info('[AI-01] POST request received');console.info('[AI-02] Authentication validated');if(req.body?.consent!==true)throw new ApiError(400,'Explicit AI consent is required');console.info('[AI-03] Consent accepted');res.status(201).json(apiResponse(await generateReview({userId:req.user._id,...own(req),consent:req.body.consent}),'AI review generated'))}
export async function explain(req,res){if(req.body?.consent!==true)throw new ApiError(400,'Explicit AI consent is required');const item=await AIReview.findOne(own(req)).lean();if(!item)throw new ApiError(404,'AI review not found');const finding=(item.improvements||[]).find(x=>x?.findingIds?.includes(String(req.body.findingId)));res.json(apiResponse({explanation:finding?.recommendation||'Review the static finding description and apply the recommended improvement.',source:'cached-ai-review'}))}
export async function get(req,res){
 const {analysisId,userId}=own(req);
 if(!await Analysis.exists({_id:analysisId,userId}))throw new ApiError(404,'Analysis not found');
 const item=await AIReview.findOne({analysisId,userId}).lean();
 if(!item)return res.json(apiResponse(null,'No AI review generated yet'));
 res.json(apiResponse(item));
}
export async function remove(req,res){const result=await AIReview.deleteOne(own(req));if(!result.deletedCount)throw new ApiError(404,'AI review not found');res.json(apiResponse(null,'AI review deleted'))}
