import axios from 'axios';
import { backendService } from '../config/backend-lifecycle.js';
import { databaseStatus } from '../config/db.js';
import { apiResponse } from '../utils/ApiResponse.js';
export async function measureHealth() {
 let python='unavailable';
 try { const r=await axios.get(`${process.env.ANALYSIS_SERVICE_URL || 'http://127.0.0.1:5001'}/health`,{timeout:2000,maxRedirects:0}); if(r.status===200 && r.data?.status==='ok' && r.data?.service==='analysis') python='connected'; } catch {}
 return {service:backendService,backend:'running',mongodb:databaseStatus(),python,uptimeSeconds:Math.floor(process.uptime()),timestamp:new Date().toISOString()};
}
export async function health(_req,res) {
 const data=await measureHealth();
 res.status(data.mongodb==='connected' && data.python==='connected' ? 200 : 503).json(apiResponse(data));
}
