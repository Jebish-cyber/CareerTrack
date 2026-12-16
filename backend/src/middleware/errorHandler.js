import env from '../config/env.js';

const redactSensitive = (text = '') =>
  String(text)
    .replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***:***@')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');

/**
 * Centralized Express error-handling middleware.
 */
const errorHandler = (err, _req, res, _next) => {
  let statusCode = err.statusCode || err.status || 500;
  if (typeof statusCode !== 'number' || statusCode < 100 || statusCode > 599) {
    statusCode = 500;
  }

  let message = err.message || 'Internal Server Error';
  let errorCode = typeof err.code === 'string' ? err.code : '';
  const validationErrors = Array.isArray(err.errors) ? err.errors : null;

  // Handle malformed JSON, Mongoose, and JWT errors cleanly
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && statusCode === 400)) {
    statusCode = 400;
    message = 'Invalid JSON payload.';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request payload exceeds maximum allowed size.';
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path} value.`;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((item) => item.message)
      .join(', ');
  } else if (err.code === 11000) {
    statusCode = 409;
    const duplicateField = Object.keys(err.keyValue || {})[0] || 'field';
    message = `Duplicate value for ${duplicateField}`;
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token.';
    errorCode = 'TOKEN_INVALID';
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired.';
    errorCode = 'TOKEN_EXPIRED';
  }

  const isProduction = env.nodeEnv === 'production' || process.env.NODE_ENV === 'production';
  if (isProduction && statusCode >= 500 && !err.isOperational) {
    message = 'Internal Server Error';
    errorCode = '';
  } else {
    message = redactSensitive(message);
  }

  res.status(statusCode).json({
    success: false,
    status: `${statusCode}`.startsWith('4') ? 'fail' : 'error',
    message,
    ...(errorCode && { code: errorCode }),
    ...(validationErrors && { errors: validationErrors }),
    ...(env.nodeEnv === 'development' && process.env.NODE_ENV !== 'production' && {
      stack: err.stack,
    }),
  });
};

export default errorHandler;
