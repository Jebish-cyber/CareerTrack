import { Router } from 'express';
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
import {
  validateConfirmDetectedEmail,
  validateGmailAuthQuery,
  validateGmailDetectedQuery,
  validateGmailSync,
  validateObjectId,
} from '../middleware/validationMiddleware.js';

const router = Router();

// Google OAuth callback validates single-use CSRF state instead of cookie middleware
router.get('/callback', handleGmailCallback);

router.use(protect);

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
