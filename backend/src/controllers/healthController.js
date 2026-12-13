import { getDatabaseStatus } from '../config/db.js';
import env from '../config/env.js';

/**
 * GET /api/health
 * Returns application and database connectivity status without exposing credentials.
 */
export const getHealthStatus = (_req, res) => {
  const databaseStatus = getDatabaseStatus();
  const isDbConnected = databaseStatus === 'connected';

  res.status(isDbConnected ? 200 : 503).json({
    success: isDbConnected,
    status: isDbConnected ? 'ok' : 'degraded',
    message: 'CareerTrack API is running',
    environment: env.nodeEnv,
    database: databaseStatus,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};
