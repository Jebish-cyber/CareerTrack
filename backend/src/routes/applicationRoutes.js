import { Router } from 'express';
import {
  createApplication,
  deleteApplication,
  getApplicationById,
  getApplicationStats,
  getApplications,
  updateApplication,
} from '../controllers/applicationController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  validateApplicationQuery,
  validateCreateApplication,
  validateObjectId,
  validateStatsQuery,
  validateUpdateApplication,
} from '../middleware/validationMiddleware.js';

const router = Router();

router.use(protect);

router.get('/stats', validateStatsQuery, getApplicationStats);

router
  .route('/')
  .post(validateCreateApplication, createApplication)
  .get(validateApplicationQuery, getApplications);

router
  .route('/:id')
  .get(validateObjectId('id'), getApplicationById)
  .put(validateObjectId('id'), validateUpdateApplication, updateApplication)
  .delete(validateObjectId('id'), deleteApplication);

export default router;
