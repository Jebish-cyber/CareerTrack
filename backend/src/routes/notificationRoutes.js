import { Router } from 'express';
import {
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../controllers/notificationController.js';
import { protect } from '../middleware/authMiddleware.js';
import { validateObjectId } from '../middleware/validationMiddleware.js';

const router = Router();

router.use(protect);

router.get('/', getNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.post('/read-all', markAllNotificationsRead);
router.patch('/:id/read', validateObjectId('id'), markNotificationRead);
router.post('/:id/read', validateObjectId('id'), markNotificationRead);
router.delete('/:id', validateObjectId('id'), deleteNotification);

export default router;
