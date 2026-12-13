/**
 * Formats an ISO date string or Date into a readable format (e.g., Dec 12, 2026).
 */
export const formatDate = (value, fallback = '—') => {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

/**
 * Formats an ISO date string or Date for HTML <input type="date"> controls (YYYY-MM-DD).
 */
export const formatDateForInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

/**
 * Formats numeric salary values cleanly.
 */
export const formatCurrency = (value, fallback = 'Not specified') => {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(num);
};

/**
 * Extracts a clean user-facing message from an Axios or runtime error.
 */
export const getErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }
  if (error?.userMessage) {
    return error.userMessage;
  }
  if (error?.message) {
    return error.message;
  }
  return fallback;
};

/**
 * Computes initials from a full name for avatar display.
 */
export const getInitials = (name = '') => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

/**
 * Computes a concise UTC day-difference label for an upcoming interview date.
 */
export const formatDaysRemaining = (value) => {
  if (!value) return '';
  const target = new Date(value);
  if (Number.isNaN(target.getTime())) return '';

  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const targetUtcMs = Date.UTC(
    target.getUTCFullYear(),
    target.getUTCMonth(),
    target.getUTCDate()
  );
  const diffDays = Math.round((targetUtcMs - todayUtcMs) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) return 'Past';
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return `In ${diffDays} days`;
};
