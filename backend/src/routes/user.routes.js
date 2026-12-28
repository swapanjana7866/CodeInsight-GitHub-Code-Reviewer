import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { updateProfile,changePassword } from '../controllers/auth.controller.js';
import { requireAuth,requireCsrf } from '../middleware/auth.middleware.js';
const router=Router(); router.patch('/profile',requireAuth,requireCsrf,asyncHandler(updateProfile)); router.patch('/change-password',requireAuth,requireCsrf,asyncHandler(changePassword)); export default router;
