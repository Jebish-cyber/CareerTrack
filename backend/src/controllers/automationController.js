import Application from '../models/Application.js';
import AutomationLog from '../models/AutomationLog.js';
import AutomationSettings from '../models/AutomationSettings.js';
import Reminder from '../models/Reminder.js';
import {
  formatDateInTimezone,
  getOrCreateAutomationSettings,
  runAutomatedGmailSyncForUser,
  runAutomationForUser,
} from '../services/automationService.js';
import AppError from '../utils/AppError.js';

/**
 * GET /api/automation/settings
 * Returns automation preferences for the authenticated user.
 */
export const getAutomationSettings = async (req, res) => {
  const settings = await getOrCreateAutomationSettings(req.user._id);
  res.status(200).json({
    success: true,
    settings,
  });
};

/**
 * PUT /api/automation/settings
 * Updates automation preferences for the authenticated user.
 */
export const updateAutomationSettings = async (req, res) => {
  await getOrCreateAutomationSettings(req.user._id);
  const settings = await AutomationSettings.findOneAndUpdate(
    { user: req.user._id },
    { $set: req.body },
    { returnDocument: 'after', runValidators: true }
  );

  res.status(200).json({
    success: true,
    message: 'Automation settings saved.',
    settings,
  });
};

/**
 * POST /api/automation/run
 * Triggers an on-demand automation cycle for the authenticated user.
 */
export const triggerAutomationRun = async (req, res) => {
  const scope = req.body?.scope || 'all';
  const result = await runAutomationForUser(req.user._id, {
    scope,
    trigger: 'manual',
  });

  res.status(200).json({
    success: true,
    message: 'Automation run completed.',
    result,
  });
};

/**
 * GET /api/automation/logs
 * Lists automation execution logs for the authenticated user.
 */
export const getAutomationLogs = async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 20;
  const skip = (page - 1) * limit;

  const filter = { user: req.user._id };
  if (req.query.automationType) {
    filter.automationType = req.query.automationType;
  }
  if (req.query.status) {
    filter.status = req.query.status;
  }

  const [logs, total] = await Promise.all([
    AutomationLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    AutomationLog.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    logs,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
};

/**
 * POST /api/automation/logs/:id/retry
 * Safely retries a failed retryable Gmail sync automation log belonging to the authenticated user.
 */
export const retryAutomationLog = async (req, res, next) => {
  const log = await AutomationLog.findOne({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!log) {
    return next(new AppError('Automation log entry not found.', 404));
  }

  if (log.automationType !== 'gmail_sync' || !log.retryable) {
    return next(new AppError('This automation entry cannot be retried safely.', 400));
  }

  const result = await runAutomatedGmailSyncForUser(req.user._id, {
    trigger: 'retry',
    connectionId: log.gmailConnection || null,
    retriedFromLog: log._id,
  });

  if (result.skipped) {
    return next(
      new AppError('A synchronization job is already running for this account.', 409)
    );
  }

  log.retryable = false;
  await log.save();

  res.status(200).json({
    success: true,
    message:
      result.failedCount > 0
        ? 'Retry executed, but synchronization failed again. Check error details.'
        : 'Gmail synchronization retry completed successfully.',
    result,
  });
};

/**
 * GET /api/automation/reminders
 * Lists interview, assessment, and follow-up reminders for the authenticated user.
 */
export const getReminders = async (req, res) => {
  const { status = 'pending', type } = req.query;
  const filter = { user: req.user._id };

  if (status && status !== 'all') {
    filter.status = status;
  }
  if (type && type !== 'all') {
    filter.type = type;
  }

  const reminders = await Reminder.find(filter)
    .populate('application', 'companyName jobTitle status appliedDate interviewDate assessmentDate')
    .sort({ dueAt: 1, createdAt: -1 })
    .limit(100);

  res.status(200).json({
    success: true,
    reminders,
    total: reminders.length,
  });
};

/**
 * POST /api/automation/reminders
 * Creates a custom follow-up reminder for an application owned by the authenticated user.
 */
export const createCustomReminder = async (req, res, next) => {
  const { applicationId, dueAt, title, message } = req.body;

  const application = await Application.findOne({
    _id: applicationId,
    user: req.user._id,
  });

  if (!application) {
    return next(new AppError('Application not found.', 404));
  }

  const settings = await getOrCreateAutomationSettings(req.user._id);
  const formattedDue = formatDateInTimezone(dueAt, settings.timezone);
  const resolvedTitle =
    title || `Follow-up: ${application.companyName} (${application.jobTitle})`;
  const resolvedMessage =
    message || `Scheduled follow-up on ${formattedDue} for ${application.jobTitle}.`;

  const reminder = await Reminder.create({
    user: req.user._id,
    application: application._id,
    type: 'followup',
    source: 'custom',
    title: resolvedTitle.slice(0, 200),
    message: resolvedMessage.slice(0, 500),
    eventDate: null,
    dueAt,
    timezone: settings.timezone,
    status: 'pending',
    dedupeKey: `custom-followup:${application._id}:${Date.now()}:${Math.random()
      .toString(36)
      .slice(2, 8)}`,
  });

  const populated = await reminder.populate(
    'application',
    'companyName jobTitle status appliedDate interviewDate assessmentDate'
  );

  res.status(201).json({
    success: true,
    message: 'Custom follow-up reminder scheduled.',
    reminder: populated,
  });
};

/**
 * POST /api/automation/reminders/:id/complete
 * Marks a reminder as completed.
 */
export const completeReminder = async (req, res, next) => {
  const reminder = await Reminder.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { status: 'completed', completedAt: new Date() } },
    { returnDocument: 'after' }
  ).populate('application', 'companyName jobTitle status appliedDate interviewDate assessmentDate');

  if (!reminder) {
    return next(new AppError('Reminder not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Reminder marked as completed.',
    reminder,
  });
};

/**
 * POST /api/automation/reminders/:id/dismiss
 * Dismisses a reminder.
 */
export const dismissReminder = async (req, res, next) => {
  const reminder = await Reminder.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { status: 'dismissed', dismissedAt: new Date() } },
    { returnDocument: 'after' }
  ).populate('application', 'companyName jobTitle status appliedDate interviewDate assessmentDate');

  if (!reminder) {
    return next(new AppError('Reminder not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Reminder dismissed.',
    reminder,
  });
};

/**
 * DELETE /api/automation/reminders/:id
 * Deletes a reminder owned by the authenticated user.
 */
export const deleteReminder = async (req, res, next) => {
  const deleted = await Reminder.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!deleted) {
    return next(new AppError('Reminder not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Reminder deleted.',
  });
};
