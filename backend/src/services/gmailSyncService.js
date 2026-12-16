import mongoose from 'mongoose';
import Application from '../models/Application.js';
import DetectedEmail from '../models/DetectedEmail.js';
import GmailConnection from '../models/GmailConnection.js';
import AppError from '../utils/AppError.js';
import { classifyAndExtractEmail } from '../utils/gmailClassifier.js';
import { decryptToken, encryptToken } from '../utils/tokenCrypto.js';
import {
  getGmailMessage,
  listGmailMessages,
  refreshAccessToken,
} from './gmailService.js';

export const SYNC_LOCK_STALE_MS = 5 * 60 * 1000;
export const SYNC_CONCURRENCY_LIMIT = 2;

let indexedConnectionRef = null;
let indexSyncPromise = null;

/**
 * Ensures multi-Gmail compound indexes are synchronized safely without losing existing data.
 */
export const ensureGmailIndexes = async () => {
  if (mongoose.connection.readyState !== 1) return;
  if (indexedConnectionRef === mongoose.connection && !indexSyncPromise) return;

  if (indexSyncPromise) {
    await indexSyncPromise;
    return;
  }

  indexSyncPromise = (async () => {
    try {
      const checks = [
        {
          Model: GmailConnection,
          legacyName: 'user_1',
          multiName: 'user_1_gmailEmail_1',
        },
        {
          Model: DetectedEmail,
          legacyName: 'user_1_gmailMessageId_1',
          multiName: 'user_1_gmailConnection_1_gmailMessageId_1',
        },
        {
          Model: Application,
          legacyName: 'user_1_gmailMessageId_1',
          multiName: 'user_1_gmailConnection_1_gmailMessageId_1',
        },
      ];

      const modelsToSync = [];
      for (const { Model, legacyName, multiName } of checks) {
        try {
          const indexes = await Model.collection.indexes();
          const hasLegacy = indexes.some((i) => i.name === legacyName && i.unique);
          const hasMulti = indexes.some((i) => i.name === multiName && i.unique);
          if (hasLegacy || !hasMulti) {
            modelsToSync.push(Model);
          }
        } catch {
          modelsToSync.push(Model);
        }
      }

      if (modelsToSync.length > 0) {
        await Promise.all(modelsToSync.map((Model) => Model.syncIndexes()));
      }
      indexedConnectionRef = mongoose.connection;
    } finally {
      indexSyncPromise = null;
    }
  })();

  await indexSyncPromise;
};

export const runWithConcurrency = async (items, limit, worker) => {
  if (!Array.isArray(items) || items.length === 0) return [];
  const results = new Array(items.length);
  let nextIndex = 0;

  const runner = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  };

  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runner()));
  return results;
};

export const getValidAccessToken = async (connection, config) => {
  const now = Date.now();
  const existingAccess = connection.encryptedAccessToken
    ? decryptToken(connection.encryptedAccessToken)
    : '';

  if (
    existingAccess &&
    connection.accessTokenExpiresAt &&
    connection.accessTokenExpiresAt.getTime() - now > 60_000
  ) {
    return existingAccess;
  }

  const refreshToken = decryptToken(connection.encryptedRefreshToken);
  if (!refreshToken) {
    connection.status = 'expired';
    connection.lastSyncError =
      'Gmail refresh token is missing. Please reconnect your Gmail account.';
    connection.lastSyncErrorAt = new Date();
    await connection.save();
    const missingTokenErr = new AppError(
      'Gmail refresh token is missing. Please reconnect your Gmail account.',
      401
    );
    missingTokenErr.code = 'GMAIL_TOKEN_MISSING';
    throw missingTokenErr;
  }

  try {
    const tokenData = await refreshAccessToken({ refreshToken, config });
    connection.encryptedAccessToken = encryptToken(tokenData.access_token);
    connection.accessTokenExpiresAt = new Date(
      now + (Number(tokenData.expires_in) || 3600) * 1000
    );
    connection.status = 'connected';
    await connection.save();
    return tokenData.access_token;
  } catch (err) {
    if (err.code === 'GMAIL_TOKEN_REVOKED') {
      connection.status = 'revoked';
      connection.lastSyncError = err.message;
      connection.lastSyncErrorAt = new Date();
      await connection.save();
    }
    throw err;
  }
};

/**
 * Synchronizes a single Gmail connection with atomic DB lock, token refresh, and duplicate protection.
 */
export const syncSingleConnection = async (
  connectionId,
  userId,
  config,
  { pageToken = '', maxResults = 20, includeConfirmationDetails = false } = {}
) => {
  const staleCutoff = new Date(Date.now() - SYNC_LOCK_STALE_MS);

  const connection = await GmailConnection.findOneAndUpdate(
    {
      _id: connectionId,
      user: userId,
      $or: [
        { syncInProgress: false },
        { syncInProgress: { $exists: false } },
        { syncStartedAt: null },
        { syncStartedAt: { $lt: staleCutoff } },
      ],
    },
    {
      $set: {
        syncInProgress: true,
        syncStartedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  ).select('+encryptedRefreshToken +encryptedAccessToken');

  if (!connection) {
    const existing = await GmailConnection.findOne({ _id: connectionId, user: userId }).select(
      '_id gmailEmail'
    );
    if (!existing) {
      throw new AppError('Gmail connection not found.', 404);
    }
    const err = new AppError(`A sync is already in progress for ${existing.gmailEmail}.`, 409);
    err.code = 'SYNC_ALREADY_IN_PROGRESS';
    throw err;
  }

  try {
    if (connection.status === 'revoked') {
      const revokedErr = new AppError(
        `Gmail authorization for ${connection.gmailEmail} was revoked. Please reconnect Gmail.`,
        401
      );
      revokedErr.code = 'GMAIL_TOKEN_REVOKED';
      throw revokedErr;
    }

    let accessToken = await getValidAccessToken(connection, config);
    let listResult;
    try {
      listResult = await listGmailMessages({ accessToken, pageToken, maxResults });
    } catch (err) {
      if (err.code === 'GMAIL_ACCESS_UNAUTHORIZED') {
        connection.accessTokenExpiresAt = new Date(0);
        accessToken = await getValidAccessToken(connection, config);
        listResult = await listGmailMessages({ accessToken, pageToken, maxResults });
      } else {
        throw err;
      }
    }

    const messageRefs = listResult.messages;
    const messageIds = messageRefs.map((m) => String(m.id)).filter(Boolean);

    const existingDocs = messageIds.length
      ? await DetectedEmail.find({
          user: userId,
          gmailConnection: connection._id,
          gmailMessageId: { $in: messageIds },
        }).select('gmailMessageId')
      : [];
    const existingSet = new Set(existingDocs.map((doc) => doc.gmailMessageId));

    let newlyDetected = 0;
    let potentialApplications = 0;
    let otherRecruitment = 0;
    let skippedExisting = 0;
    const newConfirmations = [];

    for (const ref of messageRefs) {
      const msgId = String(ref.id);
      if (!msgId || existingSet.has(msgId)) {
        skippedExisting += 1;
        continue;
      }

      const fullMsg = await getGmailMessage({ accessToken, messageId: msgId });
      const extracted = classifyAndExtractEmail(fullMsg);

      try {
        const created = await DetectedEmail.create({
          user: userId,
          gmailConnection: connection._id,
          gmailAccountEmail: connection.gmailEmail,
          ...extracted,
        });
        existingSet.add(msgId);
        newlyDetected += 1;
        if (extracted.classification === 'application_confirmation') {
          potentialApplications += 1;
          if (includeConfirmationDetails) {
            newConfirmations.push({
              _id: created._id,
              companyName: created.companyName,
              jobTitle: created.jobTitle,
              gmailAccountEmail: created.gmailEmail || connection.gmailEmail,
              subject: created.subject,
            });
          }
        } else {
          otherRecruitment += 1;
        }
      } catch (err) {
        if (err?.code === 11000) {
          skippedExisting += 1;
        } else {
          throw err;
        }
      }
    }

    connection.lastSyncedAt = new Date();
    connection.lastSyncPageToken = listResult.nextPageToken || '';
    connection.lastSyncError = '';
    connection.lastSyncErrorAt = null;
    await connection.save();

    const summary = {
      connectionId: String(connection._id),
      gmailEmail: connection.gmailEmail,
      fetched: messageRefs.length,
      newlyDetected,
      potentialApplications,
      otherRecruitment,
      skippedExisting,
      nextPageToken: listResult.nextPageToken || '',
      lastSyncedAt: connection.lastSyncedAt,
    };

    if (includeConfirmationDetails) {
      return { summary, newConfirmations };
    }
    return summary;
  } catch (err) {
    const updateFields = {
      lastSyncError: String(err.message || 'Sync failed.').slice(0, 500),
      lastSyncErrorAt: new Date(),
    };
    if (err.code === 'GMAIL_TOKEN_REVOKED') {
      updateFields.status = 'revoked';
    }
    await GmailConnection.updateOne({ _id: connection._id }, { $set: updateFields });
    throw err;
  } finally {
    await GmailConnection.updateOne(
      { _id: connection._id },
      { $set: { syncInProgress: false, syncStartedAt: null } }
    );
  }
};
