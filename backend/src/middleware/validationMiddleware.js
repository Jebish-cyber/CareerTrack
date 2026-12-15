import mongoose from 'mongoose';
import {
  APPLICATION_STATUSES,
  JOB_TYPES,
} from '../models/Application.js';
import {
  AUTOMATION_STATUSES,
  AUTOMATION_TYPES,
} from '../models/AutomationLog.js';
import { SYNC_INTERVAL_MINUTES_OPTIONS } from '../models/AutomationSettings.js';
import {
  EMAIL_CLASSIFICATIONS,
  EMAIL_REVIEW_STATUSES,
} from '../models/DetectedEmail.js';
import {
  GMAIL_ACCESS_REQUEST_STATUSES,
  isValidGmailAddress,
  normalizeGmailAddress,
} from '../models/GmailAccessRequest.js';
import { GMAIL_OAUTH_OPERATIONS } from '../models/GmailOAuthState.js';
import { REMINDER_STATUSES, REMINDER_TYPES } from '../models/Reminder.js';
import { isValidTimezone } from '../services/automationService.js';
import AppError from '../utils/AppError.js';
import { isValidHttpUrl } from '../utils/url.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_COMPLEXITY_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

const ALLOWED_APPLICATION_FIELDS = [
  'companyName',
  'jobTitle',
  'jobType',
  'location',
  'salary',
  'jobLink',
  'appliedDate',
  'assessmentDate',
  'interviewDate',
  'status',
  'notes',
];

const parseValidDate = (value) => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }
  const str = String(value).trim();
  if (!str) return null;

  // Enforce real calendar dates for YYYY-MM-DD inputs (rejects rollover like 2026-02-31)
  const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const validateNameAndEmail = ({ name, email }) => {
  const errors = [];

  if (typeof name !== 'string' || name.trim().length < 2) {
    errors.push({ field: 'name', message: 'Name must be at least 2 characters long.' });
  } else if (name.trim().length > 80) {
    errors.push({ field: 'name', message: 'Name cannot exceed 80 characters.' });
  }

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    errors.push({ field: 'email', message: 'Please provide a valid email address.' });
  }

  return errors;
};

/**
 * Validates and sanitizes user registration payload.
 */
export const validateRegister = (req, _res, next) => {
  const { name, email, password } = req.body || {};
  const errors = validateNameAndEmail({ name, email });

  if (typeof password !== 'string' || !PASSWORD_COMPLEXITY_REGEX.test(password)) {
    errors.push({
      field: 'password',
      message:
        'Password must be 8-128 characters long and include at least one letter and one number.',
    });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body.name = name.trim();
  req.body.email = email.trim().toLowerCase();
  next();
};

/**
 * Validates and sanitizes user profile update payload.
 */
export const validateUpdateProfile = (req, _res, next) => {
  const { name, email } = req.body || {};
  const errors = validateNameAndEmail({ name, email });

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body = {
    name: name.trim(),
    email: email.trim().toLowerCase(),
  };
  next();
};

/**
 * Validates and sanitizes user login payload.
 */
export const validateLogin = (req, _res, next) => {
  const { email, password } = req.body || {};
  const errors = [];

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    errors.push({ field: 'email', message: 'Please provide a valid email address.' });
  }

  if (typeof password !== 'string' || password.length === 0) {
    errors.push({ field: 'password', message: 'Password is required.' });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body.email = email.trim().toLowerCase();
  next();
};

/**
 * Validates MongoDB ObjectId route parameters.
 */
export const validateObjectId = (paramName = 'id') => (req, _res, next) => {
  const value = req.params[paramName];
  if (!mongoose.Types.ObjectId.isValid(value)) {
    return next(new AppError(`Invalid ${paramName} parameter.`, 400));
  }
  next();
};

/**
 * Shared validator and sanitizer for creating and updating job applications.
 */
const validateApplicationPayload = ({ isUpdate }) => (req, _res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];
  const sanitized = {};

  const hasField = (field) => Object.prototype.hasOwnProperty.call(body, field);

  if (!isUpdate || hasField('companyName')) {
    if (typeof body.companyName !== 'string' || body.companyName.trim().length === 0) {
      errors.push({ field: 'companyName', message: 'Company name is required.' });
    } else if (body.companyName.trim().length > 120) {
      errors.push({
        field: 'companyName',
        message: 'Company name cannot exceed 120 characters.',
      });
    } else {
      sanitized.companyName = body.companyName.trim();
    }
  }

  if (!isUpdate || hasField('jobTitle')) {
    if (typeof body.jobTitle !== 'string' || body.jobTitle.trim().length === 0) {
      errors.push({ field: 'jobTitle', message: 'Job title is required.' });
    } else if (body.jobTitle.trim().length > 120) {
      errors.push({
        field: 'jobTitle',
        message: 'Job title cannot exceed 120 characters.',
      });
    } else {
      sanitized.jobTitle = body.jobTitle.trim();
    }
  }

  if (!isUpdate || hasField('appliedDate')) {
    const parsedApplied = parseValidDate(body.appliedDate);
    if (!parsedApplied) {
      errors.push({
        field: 'appliedDate',
        message: 'Applied date is required and must be a valid date.',
      });
    } else {
      sanitized.appliedDate = parsedApplied;
    }
  }

  if (hasField('assessmentDate')) {
    if (body.assessmentDate === null || body.assessmentDate === '') {
      sanitized.assessmentDate = null;
    } else {
      const parsedAssessment = parseValidDate(body.assessmentDate);
      if (!parsedAssessment) {
        errors.push({
          field: 'assessmentDate',
          message: 'Assessment date must be a valid date.',
        });
      } else {
        sanitized.assessmentDate = parsedAssessment;
      }
    }
  }

  if (hasField('interviewDate')) {
    if (body.interviewDate === null || body.interviewDate === '') {
      sanitized.interviewDate = null;
    } else {
      const parsedInterview = parseValidDate(body.interviewDate);
      if (!parsedInterview) {
        errors.push({
          field: 'interviewDate',
          message: 'Interview date must be a valid date.',
        });
      } else {
        sanitized.interviewDate = parsedInterview;
      }
    }
  }

  if (hasField('jobType') && body.jobType !== undefined) {
    if (!JOB_TYPES.includes(body.jobType)) {
      errors.push({
        field: 'jobType',
        message: `Job type must be one of: ${JOB_TYPES.join(', ')}.`,
      });
    } else {
      sanitized.jobType = body.jobType;
    }
  }

  if (hasField('status') && body.status !== undefined) {
    if (!APPLICATION_STATUSES.includes(body.status)) {
      errors.push({
        field: 'status',
        message: `Status must be one of: ${APPLICATION_STATUSES.join(', ')}.`,
      });
    } else {
      sanitized.status = body.status;
    }
  }

  if (hasField('salary')) {
    if (body.salary === null || body.salary === '') {
      sanitized.salary = null;
    } else {
      const numericSalary = Number(body.salary);
      if (
        typeof body.salary === 'boolean' ||
        !Number.isFinite(numericSalary) ||
        numericSalary < 0
      ) {
        errors.push({
          field: 'salary',
          message: 'Salary must be a non-negative number.',
        });
      } else {
        sanitized.salary = numericSalary;
      }
    }
  }

  if (hasField('location')) {
    if (body.location === null) {
      sanitized.location = '';
    } else if (typeof body.location !== 'string') {
      errors.push({ field: 'location', message: 'Location must be a string.' });
    } else if (body.location.trim().length > 120) {
      errors.push({
        field: 'location',
        message: 'Location cannot exceed 120 characters.',
      });
    } else {
      sanitized.location = body.location.trim();
    }
  }

  if (hasField('jobLink')) {
    if (body.jobLink === null || body.jobLink === '') {
      sanitized.jobLink = '';
    } else if (typeof body.jobLink !== 'string') {
      errors.push({ field: 'jobLink', message: 'Job link must be a string.' });
    } else {
      const trimmedLink = body.jobLink.trim();
      if (trimmedLink.length > 500) {
        errors.push({
          field: 'jobLink',
          message: 'Job link cannot exceed 500 characters.',
        });
      } else if (!isValidHttpUrl(trimmedLink)) {
        errors.push({
          field: 'jobLink',
          message: 'Job link must be a valid HTTP or HTTPS URL.',
        });
      } else {
        sanitized.jobLink = trimmedLink;
      }
    }
  }

  if (hasField('notes')) {
    if (body.notes === null) {
      sanitized.notes = '';
    } else if (typeof body.notes !== 'string') {
      errors.push({ field: 'notes', message: 'Notes must be a string.' });
    } else if (body.notes.trim().length > 2000) {
      errors.push({
        field: 'notes',
        message: 'Notes cannot exceed 2000 characters.',
      });
    } else {
      sanitized.notes = body.notes.trim();
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  if (isUpdate && Object.keys(sanitized).length === 0) {
    return next(
      new AppError(
        `Provide at least one valid field to update (${ALLOWED_APPLICATION_FIELDS.join(', ')}).`,
        400
      )
    );
  }

  req.body = sanitized;
  next();
};

export const validateCreateApplication = validateApplicationPayload({ isUpdate: false });
export const validateUpdateApplication = validateApplicationPayload({ isUpdate: true });

/**
 * Validates query parameters for listing, filtering, sorting, and paginating applications.
 */
export const validateApplicationQuery = (req, _res, next) => {
  const { status, jobType, sort, page, limit, startDate, endDate, search, companyName, jobTitle } =
    req.query;
  const errors = [];

  for (const key of Object.keys(req.query)) {
    if (key.includes('$') || key.includes('[') || key.includes(']')) {
      errors.push({ field: key, message: 'Invalid query parameter.' });
    }
  }

  for (const [field, val] of [
    ['search', search],
    ['companyName', companyName],
    ['jobTitle', jobTitle],
  ]) {
    if (val !== undefined) {
      if (typeof val !== 'string') {
        errors.push({ field, message: `${field} filter must be a string.` });
      } else if (val.length > 120) {
        errors.push({ field, message: `${field} filter cannot exceed 120 characters.` });
      }
    }
  }

  if (status !== undefined && status !== '' && !APPLICATION_STATUSES.includes(status)) {
    errors.push({
      field: 'status',
      message: `Status filter must be one of: ${APPLICATION_STATUSES.join(', ')}.`,
    });
  }

  if (jobType !== undefined && jobType !== '' && !JOB_TYPES.includes(jobType)) {
    errors.push({
      field: 'jobType',
      message: `Job type filter must be one of: ${JOB_TYPES.join(', ')}.`,
    });
  }

  const allowedSorts = [
    'asc',
    'desc',
    'appliedDate',
    '-appliedDate',
    'createdAt',
    '-createdAt',
  ];
  if (sort !== undefined && sort !== '' && !allowedSorts.includes(sort)) {
    errors.push({
      field: 'sort',
      message: `Sort must be one of: ${allowedSorts.join(', ')}.`,
    });
  }

  if (page !== undefined && page !== '') {
    const pageNum = Number(page);
    if (!Number.isInteger(pageNum) || pageNum < 1) {
      errors.push({
        field: 'page',
        message: 'Page must be a positive integer.',
      });
    }
  }

  if (limit !== undefined && limit !== '') {
    const limitNum = Number(limit);
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 100) {
      errors.push({
        field: 'limit',
        message: 'Limit must be an integer between 1 and 100.',
      });
    }
  }

  const parsedStart = startDate ? parseValidDate(startDate) : null;
  if (startDate !== undefined && startDate !== '' && !parsedStart) {
    errors.push({
      field: 'startDate',
      message: 'Start date must be a valid date.',
    });
  }

  const parsedEnd = endDate ? parseValidDate(endDate) : null;
  if (endDate !== undefined && endDate !== '' && !parsedEnd) {
    errors.push({
      field: 'endDate',
      message: 'End date must be a valid date.',
    });
  }

  if (parsedStart && parsedEnd && parsedStart > parsedEnd) {
    errors.push({
      field: 'endDate',
      message: 'End date cannot be earlier than start date.',
    });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  next();
};

/**
 * Validates query parameters for dashboard statistics and activity range.
 */
export const validateStatsQuery = (req, _res, next) => {
  const { range } = req.query;
  const allowedRanges = ['7d', '30d', '6m'];

  if (range !== undefined && range !== '' && !allowedRanges.includes(range)) {
    return next(
      new AppError(
        `Range must be one of: ${allowedRanges.join(', ')}.`,
        400,
        [{ field: 'range', message: `Range must be one of: ${allowedRanges.join(', ')}.` }]
      )
    );
  }

  next();
};

/**
 * Validates pairing code exchange payload from the Chrome extension.
 */
export const validateExtensionPair = (req, _res, next) => {
  const { code, deviceName } = req.body || {};
  const errors = [];

  if (typeof code !== 'string' || code.trim().length < 6 || code.trim().length > 32) {
    errors.push({ field: 'code', message: 'A valid pairing code is required.' });
  }

  let cleanDeviceName = 'Chrome Extension';
  if (deviceName !== undefined && deviceName !== null) {
    if (typeof deviceName !== 'string') {
      errors.push({ field: 'deviceName', message: 'Device name must be a string.' });
    } else if (deviceName.trim().length > 80) {
      errors.push({ field: 'deviceName', message: 'Device name cannot exceed 80 characters.' });
    } else if (deviceName.trim()) {
      cleanDeviceName = deviceName.trim();
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body = {
    code: code.trim(),
    deviceName: cleanDeviceName,
  };
  next();
};

/**
 * Validates and sanitizes payload for creating a saved job listing.
 */
export const validateCreateSavedJob = (req, _res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];
  const sanitized = {};

  if (typeof body.companyName !== 'string' || body.companyName.trim().length === 0) {
    errors.push({ field: 'companyName', message: 'Company name is required.' });
  } else if (body.companyName.trim().length > 120) {
    errors.push({ field: 'companyName', message: 'Company name cannot exceed 120 characters.' });
  } else {
    sanitized.companyName = body.companyName.trim();
  }

  if (typeof body.jobTitle !== 'string' || body.jobTitle.trim().length === 0) {
    errors.push({ field: 'jobTitle', message: 'Job title is required.' });
  } else if (body.jobTitle.trim().length > 120) {
    errors.push({ field: 'jobTitle', message: 'Job title cannot exceed 120 characters.' });
  } else {
    sanitized.jobTitle = body.jobTitle.trim();
  }

  if (body.location !== undefined && body.location !== null) {
    if (typeof body.location !== 'string') {
      errors.push({ field: 'location', message: 'Location must be a string.' });
    } else if (body.location.trim().length > 120) {
      errors.push({ field: 'location', message: 'Location cannot exceed 120 characters.' });
    } else {
      sanitized.location = body.location.trim();
    }
  } else {
    sanitized.location = '';
  }

  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== 'string') {
      errors.push({ field: 'description', message: 'Description must be a string.' });
    } else {
      sanitized.description = body.description.trim().slice(0, 5000);
    }
  } else {
    sanitized.description = '';
  }

  if (body.jobUrl !== undefined && body.jobUrl !== null && body.jobUrl !== '') {
    if (typeof body.jobUrl !== 'string') {
      errors.push({ field: 'jobUrl', message: 'Job URL must be a string.' });
    } else {
      const trimmedUrl = body.jobUrl.trim();
      if (trimmedUrl.length > 1000) {
        errors.push({ field: 'jobUrl', message: 'Job URL cannot exceed 1000 characters.' });
      } else if (!isValidHttpUrl(trimmedUrl)) {
        errors.push({ field: 'jobUrl', message: 'Job URL must be a valid HTTP or HTTPS URL.' });
      } else {
        sanitized.jobUrl = trimmedUrl;
      }
    }
  } else {
    sanitized.jobUrl = '';
  }

  if (body.sourceWebsite !== undefined && body.sourceWebsite !== null && body.sourceWebsite !== '') {
    if (typeof body.sourceWebsite !== 'string') {
      errors.push({ field: 'sourceWebsite', message: 'Source website must be a string.' });
    } else if (body.sourceWebsite.trim().length > 100) {
      errors.push({ field: 'sourceWebsite', message: 'Source website cannot exceed 100 characters.' });
    } else {
      sanitized.sourceWebsite = body.sourceWebsite.trim();
    }
  } else {
    sanitized.sourceWebsite = 'Company Website';
  }

  if (body.capturedAt !== undefined && body.capturedAt !== null && body.capturedAt !== '') {
    const parsedCaptured = parseValidDate(body.capturedAt);
    if (!parsedCaptured) {
      errors.push({ field: 'capturedAt', message: 'Captured date must be a valid date.' });
    } else {
      sanitized.capturedAt = parsedCaptured;
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body = sanitized;
  next();
};

/**
 * Validates query parameters for listing saved jobs.
 */
export const validateSavedJobQuery = (req, _res, next) => {
  const { search } = req.query;
  const errors = [];

  for (const key of Object.keys(req.query)) {
    if (key.includes('$') || key.includes('[') || key.includes(']')) {
      errors.push({ field: key, message: 'Invalid query parameter.' });
    }
  }

  if (search !== undefined) {
    if (typeof search !== 'string') {
      errors.push({ field: 'search', message: 'Search filter must be a string.' });
    } else if (search.length > 120) {
      errors.push({ field: 'search', message: 'Search filter cannot exceed 120 characters.' });
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  next();
};

/**
 * Validates GET /api/gmail/auth query parameters.
 */
export const validateGmailAuthQuery = (req, _res, next) => {
  const { mode, connectionId, requestId, email } = req.query;
  const errors = [];

  if (mode !== undefined && mode !== '' && !GMAIL_OAUTH_OPERATIONS.includes(mode)) {
    errors.push({
      field: 'mode',
      message: `mode must be one of: ${GMAIL_OAUTH_OPERATIONS.join(', ')}.`,
    });
  }

  if (connectionId !== undefined && connectionId !== '' && !mongoose.Types.ObjectId.isValid(connectionId)) {
    errors.push({ field: 'connectionId', message: 'Invalid connectionId parameter.' });
  }

  if (requestId !== undefined && requestId !== '' && !mongoose.Types.ObjectId.isValid(requestId)) {
    errors.push({ field: 'requestId', message: 'Invalid requestId parameter.' });
  }

  if (email !== undefined && email !== '' && !isValidGmailAddress(email)) {
    errors.push({
      field: 'email',
      message: 'Please provide a valid Gmail address (e.g., name@gmail.com).',
    });
  }

  if (mode === 'reconnect' && (!connectionId || !mongoose.Types.ObjectId.isValid(connectionId))) {
    errors.push({
      field: 'connectionId',
      message: 'A valid connectionId is required when reconnecting an account.',
    });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }
  next();
};

/**
 * Validates POST /api/gmail/sync payload.
 */
export const validateGmailSync = (req, _res, next) => {
  const { pageToken, maxResults, connectionId, syncAll } = req.body || {};
  const errors = [];

  if (pageToken !== undefined && pageToken !== null) {
    if (typeof pageToken !== 'string' || pageToken.length > 500) {
      errors.push({ field: 'pageToken', message: 'Invalid pageToken.' });
    }
  }

  if (maxResults !== undefined && maxResults !== null && maxResults !== '') {
    const num = Number(maxResults);
    if (!Number.isInteger(num) || num < 1 || num > 50) {
      errors.push({ field: 'maxResults', message: 'maxResults must be an integer between 1 and 50.' });
    }
  }

  if (
    connectionId !== undefined &&
    connectionId !== null &&
    connectionId !== '' &&
    !mongoose.Types.ObjectId.isValid(connectionId)
  ) {
    errors.push({ field: 'connectionId', message: 'Invalid connectionId.' });
  }

  if (syncAll !== undefined && typeof syncAll !== 'boolean') {
    errors.push({ field: 'syncAll', message: 'syncAll must be a boolean.' });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }
  next();
};

/**
 * Validates GET /api/gmail/detected query parameters.
 */
export const validateGmailDetectedQuery = (req, _res, next) => {
  const { reviewStatus, classification, connectionId } = req.query;
  const errors = [];

  for (const key of Object.keys(req.query)) {
    if (key.includes('$') || key.includes('[') || key.includes(']')) {
      errors.push({ field: key, message: 'Invalid query parameter.' });
    }
  }

  if (
    reviewStatus !== undefined &&
    reviewStatus !== '' &&
    reviewStatus !== 'all' &&
    !EMAIL_REVIEW_STATUSES.includes(reviewStatus)
  ) {
    errors.push({
      field: 'reviewStatus',
      message: `reviewStatus must be one of: ${EMAIL_REVIEW_STATUSES.join(', ')}, all.`,
    });
  }

  if (
    classification !== undefined &&
    classification !== '' &&
    !EMAIL_CLASSIFICATIONS.includes(classification)
  ) {
    errors.push({
      field: 'classification',
      message: `classification must be one of: ${EMAIL_CLASSIFICATIONS.join(', ')}.`,
    });
  }

  if (
    connectionId !== undefined &&
    connectionId !== '' &&
    connectionId !== 'all' &&
    !mongoose.Types.ObjectId.isValid(connectionId)
  ) {
    errors.push({
      field: 'connectionId',
      message: 'Invalid connectionId filter.',
    });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }
  next();
};

/**
 * Validates optional edited fields when confirming a Gmail detected application.
 */
export const validateConfirmDetectedEmail = (req, _res, next) => {
  const body = req.body || {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];
  const sanitized = {};

  if (Object.prototype.hasOwnProperty.call(body, 'companyName')) {
    if (typeof body.companyName !== 'string' || body.companyName.trim().length === 0) {
      errors.push({ field: 'companyName', message: 'Company name is required.' });
    } else if (body.companyName.trim().length > 120) {
      errors.push({ field: 'companyName', message: 'Company name cannot exceed 120 characters.' });
    } else {
      sanitized.companyName = body.companyName.trim();
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'jobTitle')) {
    if (typeof body.jobTitle !== 'string' || body.jobTitle.trim().length === 0) {
      errors.push({ field: 'jobTitle', message: 'Job title is required.' });
    } else if (body.jobTitle.trim().length > 120) {
      errors.push({ field: 'jobTitle', message: 'Job title cannot exceed 120 characters.' });
    } else {
      sanitized.jobTitle = body.jobTitle.trim();
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'applicationDate')) {
    const parsed = parseValidDate(body.applicationDate);
    if (!parsed) {
      errors.push({ field: 'applicationDate', message: 'Application date must be a valid date.' });
    } else {
      sanitized.applicationDate = parsed;
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body = sanitized;
  next();
};

/**
 * Validates PUT /api/automation/settings payload.
 */
export const validateAutomationSettingsUpdate = (req, _res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];
  const sanitized = {};
  const hasField = (field) => Object.prototype.hasOwnProperty.call(body, field);

  const booleanFields = [
    'gmailAutoSyncEnabled',
    'interviewReminderEnabled',
    'assessmentReminderEnabled',
    'followUpReminderEnabled',
    'includeRejectedOrOfferedFollowUp',
  ];

  for (const field of booleanFields) {
    if (hasField(field)) {
      if (typeof body[field] !== 'boolean') {
        errors.push({ field, message: `${field} must be a boolean.` });
      } else {
        sanitized[field] = body[field];
      }
    }
  }

  if (hasField('gmailSyncIntervalMinutes')) {
    const val = Number(body.gmailSyncIntervalMinutes);
    if (!Number.isInteger(val) || !SYNC_INTERVAL_MINUTES_OPTIONS.includes(val)) {
      errors.push({
        field: 'gmailSyncIntervalMinutes',
        message: `gmailSyncIntervalMinutes must be one of: ${SYNC_INTERVAL_MINUTES_OPTIONS.join(', ')}.`,
      });
    } else {
      sanitized.gmailSyncIntervalMinutes = val;
    }
  }

  for (const field of ['interviewReminderHoursBefore', 'assessmentReminderHoursBefore']) {
    if (hasField(field)) {
      const val = Number(body[field]);
      if (!Number.isInteger(val) || val < 1 || val > 168) {
        errors.push({
          field,
          message: `${field} must be an integer between 1 and 168.`,
        });
      } else {
        sanitized[field] = val;
      }
    }
  }

  if (hasField('followUpIntervalDays')) {
    const val = Number(body.followUpIntervalDays);
    if (!Number.isInteger(val) || val < 1 || val > 60) {
      errors.push({
        field: 'followUpIntervalDays',
        message: 'followUpIntervalDays must be an integer between 1 and 60.',
      });
    } else {
      sanitized.followUpIntervalDays = val;
    }
  }

  if (hasField('timezone')) {
    if (typeof body.timezone !== 'string' || !isValidTimezone(body.timezone)) {
      errors.push({
        field: 'timezone',
        message: 'Please provide a valid IANA timezone (e.g. UTC, Asia/Kolkata, America/New_York).',
      });
    } else {
      sanitized.timezone = body.timezone.trim();
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  if (Object.keys(sanitized).length === 0) {
    return next(new AppError('Provide at least one valid automation setting to update.', 400));
  }

  req.body = sanitized;
  next();
};

/**
 * Validates POST /api/automation/run payload.
 */
export const validateAutomationRun = (req, _res, next) => {
  const scope = req.body?.scope;
  if (scope !== undefined && !['all', 'gmail', 'reminders'].includes(scope)) {
    return next(new AppError('scope must be one of: all, gmail, reminders.', 400));
  }
  next();
};

/**
 * Validates GET /api/automation/logs query parameters.
 */
export const validateAutomationLogsQuery = (req, _res, next) => {
  const { automationType, status, page, limit } = req.query;
  const errors = [];

  for (const key of Object.keys(req.query)) {
    if (key.includes('$') || key.includes('[') || key.includes(']')) {
      errors.push({ field: key, message: 'Invalid query parameter.' });
    }
  }

  if (
    automationType !== undefined &&
    automationType !== '' &&
    !AUTOMATION_TYPES.includes(automationType)
  ) {
    errors.push({
      field: 'automationType',
      message: `automationType must be one of: ${AUTOMATION_TYPES.join(', ')}.`,
    });
  }

  if (status !== undefined && status !== '' && !AUTOMATION_STATUSES.includes(status)) {
    errors.push({
      field: 'status',
      message: `status must be one of: ${AUTOMATION_STATUSES.join(', ')}.`,
    });
  }

  if (page !== undefined && page !== '') {
    const num = Number(page);
    if (!Number.isInteger(num) || num < 1) {
      errors.push({ field: 'page', message: 'page must be a positive integer.' });
    }
  }

  if (limit !== undefined && limit !== '') {
    const num = Number(limit);
    if (!Number.isInteger(num) || num < 1 || num > 100) {
      errors.push({ field: 'limit', message: 'limit must be between 1 and 100.' });
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }
  next();
};

/**
 * Validates GET /api/automation/reminders query parameters.
 */
export const validateRemindersQuery = (req, _res, next) => {
  const { status, type } = req.query;
  const errors = [];

  if (status !== undefined && status !== '' && status !== 'all' && !REMINDER_STATUSES.includes(status)) {
    errors.push({
      field: 'status',
      message: `status must be one of: ${REMINDER_STATUSES.join(', ')}, all.`,
    });
  }

  if (type !== undefined && type !== '' && type !== 'all' && !REMINDER_TYPES.includes(type)) {
    errors.push({
      field: 'type',
      message: `type must be one of: ${REMINDER_TYPES.join(', ')}, all.`,
    });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }
  next();
};

/**
 * Validates POST /api/automation/reminders payload for custom follow-up reminders.
 */
export const validateCreateCustomReminder = (req, _res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];
  const sanitized = {};

  if (!body.applicationId || !mongoose.Types.ObjectId.isValid(body.applicationId)) {
    errors.push({ field: 'applicationId', message: 'A valid applicationId is required.' });
  } else {
    sanitized.applicationId = body.applicationId;
  }

  const parsedDue = parseValidDate(body.dueAt);
  if (!parsedDue) {
    errors.push({ field: 'dueAt', message: 'A valid follow-up date (dueAt) is required.' });
  } else {
    sanitized.dueAt = parsedDue;
  }

  if (body.title !== undefined && body.title !== null) {
    if (typeof body.title !== 'string') {
      errors.push({ field: 'title', message: 'Title must be a string.' });
    } else if (body.title.trim().length > 200) {
      errors.push({ field: 'title', message: 'Title cannot exceed 200 characters.' });
    } else {
      sanitized.title = body.title.trim();
    }
  }

  if (body.message !== undefined && body.message !== null) {
    if (typeof body.message !== 'string') {
      errors.push({ field: 'message', message: 'Message must be a string.' });
    } else if (body.message.trim().length > 500) {
      errors.push({ field: 'message', message: 'Message cannot exceed 500 characters.' });
    } else {
      sanitized.message = body.message.trim();
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body = sanitized;
  next();
};

/**
 * Validates POST /api/gmail/access-requests payload.
 */
export const validateCreateGmailAccessRequest = (req, _res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const normalizedEmail = normalizeGmailAddress(body.email);
  if (!isValidGmailAddress(normalizedEmail)) {
    return next(
      new AppError(
        'Please provide a valid Gmail address (e.g., name@gmail.com).',
        400,
        [{ field: 'email', message: 'Please provide a valid Gmail address (e.g., name@gmail.com).' }]
      )
    );
  }

  req.body = { email: normalizedEmail };
  next();
};

/**
 * Validates GET /api/admin/gmail/access-requests query parameters.
 */
export const validateAdminAccessRequestsQuery = (req, _res, next) => {
  const { status } = req.query;
  const errors = [];

  for (const key of Object.keys(req.query)) {
    if (key.includes('$') || key.includes('[') || key.includes(']')) {
      errors.push({ field: key, message: 'Invalid query parameter.' });
    }
  }

  if (
    status !== undefined &&
    status !== '' &&
    status !== 'all' &&
    !GMAIL_ACCESS_REQUEST_STATUSES.includes(status)
  ) {
    errors.push({
      field: 'status',
      message: `status must be one of: ${GMAIL_ACCESS_REQUEST_STATUSES.join(', ')}, all.`,
    });
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }
  next();
};

const validateAdminReviewBody = ({ requireGoogleTestUserConfirmation }) => (req, _res, next) => {
  const body = req.body === undefined ? {} : req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];
  const sanitized = { adminNotes: '' };

  if (requireGoogleTestUserConfirmation) {
    if (body.confirmAddedToGoogleTestUsers !== true) {
      errors.push({
        field: 'confirmAddedToGoogleTestUsers',
        message:
          'Please confirm that the requested Gmail address has already been added to Google Cloud Console Audience Test Users before approving.',
      });
    } else {
      sanitized.confirmAddedToGoogleTestUsers = true;
    }
  }

  if (body.adminNotes !== undefined && body.adminNotes !== null) {
    if (typeof body.adminNotes !== 'string') {
      errors.push({ field: 'adminNotes', message: 'adminNotes must be a string.' });
    } else if (body.adminNotes.trim().length > 500) {
      errors.push({
        field: 'adminNotes',
        message: 'adminNotes cannot exceed 500 characters.',
      });
    } else {
      sanitized.adminNotes = body.adminNotes.trim();
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors[0].message, 400, errors));
  }

  req.body = sanitized;
  next();
};

export const validateApproveGmailAccessRequest = validateAdminReviewBody({
  requireGoogleTestUserConfirmation: true,
});

export const validateRejectGmailAccessRequest = validateAdminReviewBody({
  requireGoogleTestUserConfirmation: false,
});
