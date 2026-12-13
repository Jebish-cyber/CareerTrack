import { Router } from 'express';
import env from '../config/env.js';
import {
  createPairingCode,
  disconnectExtension,
  exchangePairingCode,
  getExtensionStatus,
  listExtensionTokens,
  revokeExtensionToken,
} from '../controllers/extensionAuthController.js';
import { protect } from '../middleware/authMiddleware.js';
import { protectExtension } from '../middleware/extensionAuthMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import {
  validateExtensionPair,
  validateObjectId,
} from '../middleware/validationMiddleware.js';

const router = Router();

const pairRateLimiter = createRateLimiter({
  windowMs: env.authRateLimitWindowMs,
  max: env.authRateLimitMax,
  message: 'Too many pairing attempts. Please try again later.',
});

// Web-authenticated user endpoints (HTTP-only cookie session)
router.post('/pair-code', protect, createPairingCode);
router.get('/tokens', protect, listExtensionTokens);
router.delete('/tokens/:id', protect, validateObjectId('id'), revokeExtensionToken);

// Extension-facing endpoints (one-time pairing code & revocable scoped token)
router.post('/pair', pairRateLimiter, validateExtensionPair, exchangePairingCode);
router.get('/status', protectExtension, getExtensionStatus);
router.post('/disconnect', protectExtension, disconnectExtension);

export default router;
