import { pythonHealth } from '../services/pythonAnalysis.service.js';
import { backendService } from '../config/backend-lifecycle.js';
import { databaseStatus } from '../config/db.js';
import { apiResponse } from '../utils/ApiResponse.js';
export async function measureHealth() {
 const python=await pythonHealth();
 return {service:backendService,backend:'running',mongodb:databaseStatus(),python,uptimeSeconds:Math.floor(process.uptime()),timestamp:new Date().toISOString()};
}
export async function health(_req,res) {
 const data=await measureHealth();
 res.status(data.mongodb==='connected' && data.python==='connected' ? 200 : 503).json(apiResponse(data));
}
