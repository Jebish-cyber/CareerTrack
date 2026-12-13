import app from './src/app.js';
import connectDB, { disconnectDB } from './src/config/db.js';
import env, { validateProductionEnv } from './src/config/env.js';
import {
  startAutomationScheduler,
  stopAutomationScheduler,
} from './src/services/automationScheduler.js';

let server = null;
let isShuttingDown = false;

const gracefulShutdown = async (signal, exitCode = 0) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`${signal} received. Starting graceful shutdown...`);

  try {
    stopAutomationScheduler();
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      console.log('HTTP server closed.');
    }

    await disconnectDB();
    console.log('Graceful shutdown complete.');
    process.exit(exitCode);
  } catch (error) {
    console.error(`Error during graceful shutdown: ${error.message}`);
    process.exit(1);
  }
};

const registerProcessHandlers = () => {
  process.on('SIGINT', () => gracefulShutdown('SIGINT', 0));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM', 0));
  process.on('unhandledRejection', (reason) => {
    console.error(
      `Unhandled rejection: ${reason instanceof Error ? reason.message : reason}`
    );
    gracefulShutdown('unhandledRejection', 1);
  });
};

const startServer = async () => {
  try {
    validateProductionEnv();
    await connectDB();
    if (env.automationSchedulerEnabled) {
      startAutomationScheduler({ intervalMs: env.automationTickMs });
    }

    server = app.listen(env.port, () => {
      console.log(
        `CareerTrack server running in ${env.nodeEnv} mode on port ${env.port}`
      );
    });

    registerProcessHandlers();
  } catch (error) {
    console.error(`Server startup aborted: ${error.message}`);
    process.exit(1);
  }
};

startServer();
