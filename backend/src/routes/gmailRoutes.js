import { Router } from 'express';
import env from '../config/env.js';
import {
  createGmailAccessRequest,
  getMyGmailAccessRequests,
} from '../controllers/gmailAccessRequestController.js';
import {
  confirmDetectedEmail,
  disconnectAllGmail,
  disconnectGmail,
  getDetectedEmails,
  getGmailStatus,
  handleGmailCallback,
  ignoreDetectedEmail,
  initiateGmailAuth,
  syncAllGmail,
  syncGmail,
} from '../controllers/gmailController.js';
import { protect } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import {
  validateConfirmDetectedEmail,
  validateCreateGmailAccessRequest,
  validateGmailAuthQuery,
  validateGmailDetectedQuery,
  validateGmailSync,
  validateObjectId,
} from '../middleware/validationMiddleware.js';

const router = Router();

const gmailAccessRequestRateLimiter = createRateLimiter({
  windowMs: env.gmailAccessRequestRateLimitWindowMs,
  max: env.gmailAccessRequestRateLimitMax,
  message: 'Too many Gmail access requests. Please wait before submitting another request.',
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : req.ip || 'unknown'),
});

// Google OAuth callback validates single-use CSRF state instead of cookie middleware
router.get('/callback', handleGmailCallback);

router.use(protect);

router.post(
  '/access-requests',
  gmailAccessRequestRateLimiter,
  validateCreateGmailAccessRequest,
  createGmailAccessRequest
);
router.get('/access-requests/my', getMyGmailAccessRequests);

router.get('/auth', validateGmailAuthQuery, initiateGmailAuth);
router.get('/status', getGmailStatus);
router.post('/sync', validateGmailSync, syncGmail);
router.post('/sync-all', validateGmailSync, syncAllGmail);
router.post('/sync/:connectionId', validateObjectId('connectionId'), validateGmailSync, syncGmail);
router.get('/detected', validateGmailDetectedQuery, getDetectedEmails);
router.post(
  '/detected/:id/confirm',
  validateObjectId('id'),
  validateConfirmDetectedEmail,
  confirmDetectedEmail
);
router.post('/detected/:id/ignore', validateObjectId('id'), ignoreDetectedEmail);
router.delete('/disconnect', disconnectGmail);
router.delete('/disconnect-all', disconnectAllGmail);
router.delete('/disconnect/:connectionId', validateObjectId('connectionId'), disconnectGmail);

export default router;
