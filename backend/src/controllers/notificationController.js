import Notification from '../models/Notification.js';
import AppError from '../utils/AppError.js';

/**
 * GET /api/notifications
 * Lists notifications and unread count for the authenticated user.
 */
export const getNotifications = async (req, res) => {
  const unreadOnly = req.query.unreadOnly === 'true';
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);

  const filter = { user: req.user._id };
  if (unreadOnly) {
    filter.isRead = false;
  }

  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit),
    Notification.countDocuments({ user: req.user._id, isRead: false }),
  ]);

  res.status(200).json({
    success: true,
    notifications,
    unreadCount,
  });
};

/**
 * PATCH /api/notifications/:id/read
 * Marks a single notification as read.
 */
export const markNotificationRead = async (req, res, next) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (!notification) {
    return next(new AppError('Notification not found.', 404));
  }

  const unreadCount = await Notification.countDocuments({
    user: req.user._id,
    isRead: false,
  });

  res.status(200).json({
    success: true,
    notification,
    unreadCount,
  });
};

/**
 * PATCH /api/notifications/read-all
 * Marks all unread notifications as read for the authenticated user.
 */
export const markAllNotificationsRead = async (req, res) => {
  const now = new Date();
  await Notification.updateMany(
    { user: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: now } }
  );

  res.status(200).json({
    success: true,
    message: 'All notifications marked as read.',
    unreadCount: 0,
  });
};

/**
 * DELETE /api/notifications/:id
 * Deletes a notification owned by the authenticated user.
 */
export const deleteNotification = async (req, res, next) => {
  const deleted = await Notification.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!deleted) {
    return next(new AppError('Notification not found.', 404));
  }

  const unreadCount = await Notification.countDocuments({
    user: req.user._id,
    isRead: false,
  });

  res.status(200).json({
    success: true,
    message: 'Notification deleted.',
    unreadCount,
  });
};
