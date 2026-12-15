import { Router } from 'express';
import adminRoutes from './adminRoutes.js';
import applicationRoutes from './applicationRoutes.js';
import authRoutes from './authRoutes.js';
import automationRoutes from './automationRoutes.js';
import extensionRoutes from './extensionRoutes.js';
import gmailRoutes from './gmailRoutes.js';
import healthRoutes from './healthRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import savedJobRoutes from './savedJobRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/admin', adminRoutes);
router.use('/auth', authRoutes);
router.use('/applications', applicationRoutes);
router.use('/automation', automationRoutes);
router.use('/extension', extensionRoutes);
router.use('/gmail', gmailRoutes);
router.use('/notifications', notificationRoutes);
router.use('/saved-jobs', savedJobRoutes);

export default router;
