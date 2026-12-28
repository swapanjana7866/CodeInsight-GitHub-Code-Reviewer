import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
export async function requireAuth(req,_res,next) {
 try { const token=req.cookies?.ci_session; if(!token) throw new ApiError(401,'Authentication required');
 const payload=jwt.verify(token,process.env.JWT_SECRET,{algorithms:['HS256'],issuer:'codeinsight',audience:'codeinsight-web'});
 const user=await User.findById(payload.sub).select('+tokenVersion');
 if(!user||!user.isActive||user.tokenVersion!==payload.ver) throw new ApiError(401,'Session expired');
 req.user=user; next(); } catch(e) { next(e instanceof ApiError?e:new ApiError(401,'Invalid or expired session')); }
}
export const requireRole = role => (req,_res,next) => req.user?.role===role?next():next(new ApiError(403,'Access denied'));
export function requireCsrf(req,_res,next) { const cookie=req.cookies?.ci_csrf; const header=req.get('x-csrf-token'); if(!cookie||!header||cookie!==header) return next(new ApiError(403,'CSRF check failed')); next(); }
