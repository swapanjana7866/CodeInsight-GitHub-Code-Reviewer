import { fetchMetadata } from '../services/github.service.js';import { apiResponse } from '../utils/ApiResponse.js';import { bodyKeys } from '../validators/auth.validators.js';
export async function preview(req,res){bodyKeys(req.body,['url']);const data=await fetchMetadata(req.body.url);res.json(apiResponse(data));}
4