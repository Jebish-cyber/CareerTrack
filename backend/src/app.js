import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import env from './config/env.js';
import apiRoutes from './routes/index.js';
import notFound from './middleware/notFound.js';
import errorHandler from './middleware/errorHandler.js';
import securityHeaders from './middleware/securityHeaders.js';

const app = express();

app.disable('x-powered-by');
if (env.nodeEnv === 'production') {
  app.set('trust proxy', 1);
}

const isExtensionAllowedPath = (path = '') =>
  path.startsWith('/api/saved-jobs') ||
  path === '/api/extension/pair' ||
  path === '/api/extension/status' ||
  path === '/api/extension/disconnect';

export const isAllowedExtensionOrigin = (origin) =>
  env.chromeExtensionIds.some((id) => origin === `chrome-extension://${id}`);

// Security & core middleware
app.use(securityHeaders);
app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    if (!origin || env.clientOrigins.includes(origin)) {
      callback(null, {
        origin: true,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      });
      return;
    }

    if (isAllowedExtensionOrigin(origin) && isExtensionAllowedPath(req.path)) {
      callback(null, {
        origin: true,
        credentials: false,
        methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      });
      return;
    }

    callback(null, { origin: false });
  })
);
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());

// API routes
app.use('/api', apiRoutes);

// Centralized 404 & error handling
app.use(notFound);
app.use(errorHandler);

export default app;
