import { APPLICATION_STATUSES, JOB_TYPES } from './constants';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GMAIL_EMAIL_REGEX =
  /^(?!\.)(?!.*\.\.)[a-z0-9._+-]+(?<!\.)@(gmail|googlemail)\.com$/;
const PASSWORD_COMPLEXITY_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

export const normalizeGmailAddress = (email) =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';

export const isValidGmailAddress = (email) => {
  const normalized = normalizeGmailAddress(email);
  if (!normalized || normalized.length > 254) return false;
  return GMAIL_EMAIL_REGEX.test(normalized);
};

export const validateLoginForm = ({ email, password }) => {
  const errors = {};

  if (!email || !EMAIL_REGEX.test(email.trim())) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!password) {
    errors.password = 'Password is required.';
  }

  return errors;
};

export const validateRegisterForm = ({ name, email, password, confirmPassword }) => {
  const errors = {};

  if (!name || name.trim().length < 2) {
    errors.name = 'Name must be at least 2 characters long.';
  } else if (name.trim().length > 80) {
    errors.name = 'Name cannot exceed 80 characters.';
  }

  if (!email || !EMAIL_REGEX.test(email.trim())) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!password || !PASSWORD_COMPLEXITY_REGEX.test(password)) {
    errors.password =
      'Password must be 8–128 characters and include at least one letter and one number.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Please confirm your password.';
  } else if (password !== confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
};

export const validateProfileForm = ({ name, email }) => {
  const errors = {};

  if (!name || name.trim().length < 2) {
    errors.name = 'Name must be at least 2 characters long.';
  } else if (name.trim().length > 80) {
    errors.name = 'Name cannot exceed 80 characters.';
  }

  if (!email || !EMAIL_REGEX.test(email.trim())) {
    errors.email = 'Please enter a valid email address.';
  }

  return errors;
};

export const isValidHttpUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const isValidDateInput = (value) => {
  if (typeof value !== 'string' || !value.trim()) return false;
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }
  return !Number.isNaN(Date.parse(trimmed));
};

export const validateApplicationForm = (values) => {
  const errors = {};

  if (!values.companyName || !values.companyName.trim()) {
    errors.companyName = 'Company name is required.';
  } else if (values.companyName.trim().length > 120) {
    errors.companyName = 'Company name cannot exceed 120 characters.';
  }

  if (!values.jobTitle || !values.jobTitle.trim()) {
    errors.jobTitle = 'Job title is required.';
  } else if (values.jobTitle.trim().length > 120) {
    errors.jobTitle = 'Job title cannot exceed 120 characters.';
  }

  if (!JOB_TYPES.includes(values.jobType)) {
    errors.jobType = 'Please select a valid job type.';
  }

  if (!APPLICATION_STATUSES.includes(values.status)) {
    errors.status = 'Please select a valid application status.';
  }

  if (!values.appliedDate) {
    errors.appliedDate = 'Applied date is required.';
  } else if (!isValidDateInput(values.appliedDate)) {
    errors.appliedDate = 'Please enter a valid applied date.';
  }

  if (values.assessmentDate && !isValidDateInput(values.assessmentDate)) {
    errors.assessmentDate = 'Please enter a valid assessment date.';
  }

  if (values.interviewDate && !isValidDateInput(values.interviewDate)) {
    errors.interviewDate = 'Please enter a valid interview date.';
  }

  if (values.salary !== '' && values.salary !== null && values.salary !== undefined) {
    const numericSalary = Number(values.salary);
    if (!Number.isFinite(numericSalary) || numericSalary < 0) {
      errors.salary = 'Salary must be a non-negative number.';
    }
  }

  if (values.jobLink && values.jobLink.trim()) {
    if (!isValidHttpUrl(values.jobLink.trim())) {
      errors.jobLink = 'Job URL must be a valid http:// or https:// link.';
    }
  }

  if (values.location && values.location.trim().length > 120) {
    errors.location = 'Location cannot exceed 120 characters.';
  }

  if (values.notes && values.notes.trim().length > 2000) {
    errors.notes = 'Notes cannot exceed 2000 characters.';
  }

  return errors;
};
