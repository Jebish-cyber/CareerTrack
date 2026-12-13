import { Router } from 'express';
import {
  createSavedJob,
  deleteSavedJob,
  getSavedJobById,
  getSavedJobs,
} from '../controllers/savedJobController.js';
import { protectUserOrExtension } from '../middleware/extensionAuthMiddleware.js';
import {
  validateCreateSavedJob,
  validateObjectId,
  validateSavedJobQuery,
} from '../middleware/validationMiddleware.js';

const router = Router();

router.use(protectUserOrExtension);

router
  .route('/')
  .post(validateCreateSavedJob, createSavedJob)
  .get(validateSavedJobQuery, getSavedJobs);

router
  .route('/:id')
  .get(validateObjectId('id'), getSavedJobById)
  .delete(validateObjectId('id'), deleteSavedJob);

export default router;
