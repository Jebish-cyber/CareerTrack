import mongoose from 'mongoose';
import env from './env.js';

const CONNECTION_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Redacts embedded credentials from any MongoDB connection error message.
 */
const sanitizeErrorMessage = (message = '') =>
  String(message).replace(
    /mongodb(\+srv)?:\/\/[^@\s]+@/gi,
    'mongodb$1://***:***@'
  );

let listenersRegistered = false;

const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('error', (error) => {
    console.error(`MongoDB runtime error: ${sanitizeErrorMessage(error.message)}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected.');
  });

  mongoose.connection.on('reconnected', () => {
    console.log('MongoDB reconnected.');
  });
};

/**
 * Establishes a Mongoose connection to MongoDB using MONGO_URI.
 * Throws if MONGO_URI is missing or the connection fails.
 */
const connectDB = async () => {
  if (!env.mongoUri) {
    throw new Error('MONGO_URI environment variable is not defined.');
  }

  registerConnectionListeners();

  try {
    const conn = await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 10000,
      heartbeatFrequencyMS: 10000,
    });
    console.log(
      `MongoDB connected successfully (host: ${conn.connection.host}, db: ${conn.connection.name})`
    );
    return conn;
  } catch (error) {
    const safeMessage = sanitizeErrorMessage(error.message);
    console.error(`MongoDB connection failed: ${safeMessage}`);
    throw new Error(`MongoDB connection failed: ${safeMessage}`);
  }
};

/**
 * Gracefully closes the active Mongoose connection.
 */
export const disconnectDB = async () => {
  if (mongoose.connection.readyState === 0) return;
  await mongoose.connection.close();
  console.log('MongoDB connection closed.');
};

/**
 * Returns the current human-readable Mongoose connection status.
 */
export const getDatabaseStatus = () =>
  CONNECTION_STATES[mongoose.connection.readyState] || 'unknown';

export default connectDB;
