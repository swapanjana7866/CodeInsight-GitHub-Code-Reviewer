import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../utils/asyncHandler.js';
import { register,login,logout,me } from '../controllers/auth.controller.js';
import { requireAuth,requireCsrf } from '../middleware/auth.middleware.js';
const router=Router(); const limit=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:'draft-7',legacyHeaders:false});
router.post('/register',limit,asyncHandler(register)); router.post('/login',limit,asyncHandler(login)); router.post('/logout',requireAuth,requireCsrf,asyncHandler(logout)); router.get('/me',requireAuth,asyncHandler(me)); export default router;
