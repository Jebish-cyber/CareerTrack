import { Router } from 'express';
import {
  completeReminder,
  createCustomReminder,
  deleteReminder,
  dismissReminder,
  getAutomationLogs,
  getAutomationSettings,
  getReminders,
  retryAutomationLog,
  triggerAutomationRun,
  updateAutomationSettings,
} from '../controllers/automationController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  validateAutomationLogsQuery,
  validateAutomationRun,
  validateAutomationSettingsUpdate,
  validateCreateCustomReminder,
  validateObjectId,
  validateRemindersQuery,
} from '../middleware/validationMiddleware.js';

const router = Router();

router.use(protect);

router.get('/settings', getAutomationSettings);
router.put('/settings', validateAutomationSettingsUpdate, updateAutomationSettings);
router.post('/run', validateAutomationRun, triggerAutomationRun);

router.get('/logs', validateAutomationLogsQuery, getAutomationLogs);
router.post('/logs/:id/retry', validateObjectId('id'), retryAutomationLog);

router.get('/reminders', validateRemindersQuery, getReminders);
router.post('/reminders', validateCreateCustomReminder, createCustomReminder);
router.post('/reminders/:id/complete', validateObjectId('id'), completeReminder);
router.post('/reminders/:id/dismiss', validateObjectId('id'), dismissReminder);
router.delete('/reminders/:id', validateObjectId('id'), deleteReminder);

export default router;
