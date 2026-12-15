import { Router } from 'express';
import {
  approveGmailAccessRequest,
  listAdminGmailAccessRequests,
  rejectGmailAccessRequest,
} from '../controllers/gmailAccessRequestController.js';
import { protect, requireAdmin } from '../middleware/authMiddleware.js';
import {
  validateAdminAccessRequestsQuery,
  validateApproveGmailAccessRequest,
  validateObjectId,
  validateRejectGmailAccessRequest,
} from '../middleware/validationMiddleware.js';

const router = Router();

router.use(protect, requireAdmin);

router.get(
  '/gmail/access-requests',
  validateAdminAccessRequestsQuery,
  listAdminGmailAccessRequests
);
router.patch(
  '/gmail/access-requests/:id/approve',
  validateObjectId('id'),
  validateApproveGmailAccessRequest,
  approveGmailAccessRequest
);
router.patch(
  '/gmail/access-requests/:id/reject',
  validateObjectId('id'),
  validateRejectGmailAccessRequest,
  rejectGmailAccessRequest
);

export default router;
