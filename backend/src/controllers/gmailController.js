import crypto from 'node:crypto';
import mongoose from 'mongoose';
import env from '../config/env.js';
import Application from '../models/Application.js';
import DetectedEmail from '../models/DetectedEmail.js';
import GmailAccessRequest, {
  normalizeGmailAddress,
} from '../models/GmailAccessRequest.js';
import GmailConnection from '../models/GmailConnection.js';
import GmailOAuthState from '../models/GmailOAuthState.js';
import {
  buildGoogleAuthUrl,
  ensureGoogleOAuthConfigured,
  exchangeCodeForTokens,
  fetchGmailProfile,
  getGoogleOAuthConfig,
  GMAIL_READONLY_SCOPE,
  revokeGoogleToken,
} from '../services/gmailService.js';
import {
  ensureGmailIndexes,
  runWithConcurrency,
  SYNC_CONCURRENCY_LIMIT,
  syncSingleConnection,
} from '../services/gmailSyncService.js';
import AppError from '../utils/AppError.js';
import { decryptToken, encryptToken } from '../utils/tokenCrypto.js';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

const hashState = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

const serializeConnection = (conn) => ({
  id: String(conn._id),
  _id: conn._id,
  gmailEmail: conn.gmailEmail,
  status: conn.status,
  lastSyncedAt: conn.lastSyncedAt || null,
  nextPageToken: conn.lastSyncPageToken || '',
  lastSyncError: conn.lastSyncError || '',
  lastSyncErrorAt: conn.lastSyncErrorAt || null,
  syncInProgress: Boolean(conn.syncInProgress),
  createdAt: conn.createdAt,
});

/**
 * GET /api/gmail/auth
 * Generates a single-use OAuth state and returns the Google OAuth consent URL.
 */
export const initiateGmailAuth = async (req, res, next) => {
  await ensureGmailIndexes();
  const config = ensureGoogleOAuthConfigured();

  const mode = req.query.mode || 'connect';
  const connectionId = req.query.connectionId || '';
  const requestedId = req.query.requestId || '';
  const requestedEmail = normalizeGmailAddress(req.query.email || '');
  let targetConnection = null;
  let approvedRequest = null;

  if (mode === 'reconnect') {
    targetConnection = await GmailConnection.findOne({
      _id: connectionId,
      user: req.user._id,
    }).select('_id gmailEmail');

    if (!targetConnection) {
      return next(new AppError('Gmail connection not found.', 404));
    }

    const existingReq = await GmailAccessRequest.findOne({
      userId: req.user._id,
      email: targetConnection.gmailEmail,
    });

    if (existingReq && ['PENDING', 'REJECTED'].includes(existingReq.status)) {
      return next(
        new AppError(
          'Gmail synchronization access for this account has not been approved by an administrator.',
          403
        )
      );
    }

    approvedRequest = existingReq || null;
  } else {
    if (requestedId) {
      approvedRequest = await GmailAccessRequest.findOne({
        _id: requestedId,
        userId: req.user._id,
      });
    } else if (requestedEmail) {
      approvedRequest = await GmailAccessRequest.findOne({
        userId: req.user._id,
        email: requestedEmail,
      });
    } else {
      approvedRequest = await GmailAccessRequest.findOne({
        userId: req.user._id,
        status: 'APPROVED',
      }).sort({ reviewedAt: -1, requestedAt: -1 });
    }

    if (!approvedRequest) {
      const latestRequest = await GmailAccessRequest.findOne({
        userId: req.user._id,
      }).sort({ requestedAt: -1, createdAt: -1 });

      if (latestRequest?.status === 'PENDING') {
        return next(
          new AppError(
            'Your Gmail synchronization access request is pending administrator approval.',
            403
          )
        );
      }
      if (latestRequest?.status === 'REJECTED') {
        return next(
          new AppError(
            'Your Gmail synchronization access request was declined by the administrator.',
            403
          )
        );
      }
      return next(
        new AppError(
          'Gmail synchronization access must be requested and approved by an administrator before connecting.',
          403
        )
      );
    }

    if (approvedRequest.status !== 'APPROVED') {
      const statusMessages = {
        PENDING: 'Your Gmail synchronization access request is still pending administrator approval.',
        REJECTED: 'Your Gmail synchronization access request was declined by the administrator.',
        CONNECTED:
          'This Gmail address is already connected. Request approval for another Gmail address to connect a new account.',
      };
      return next(
        new AppError(
          statusMessages[approvedRequest.status] ||
            'Gmail synchronization access must be approved before connecting.',
          403
        )
      );
    }
  }

  const rawState = crypto.randomBytes(24).toString('hex');
  const stateHash = hashState(rawState);

  await GmailOAuthState.deleteMany({
    user: req.user._id,
    usedAt: null,
    expiresAt: { $lte: new Date() },
  });
  await GmailOAuthState.create({
    user: req.user._id,
    stateHash,
    operation: mode,
    targetConnection: targetConnection ? targetConnection._id : null,
    accessRequest: approvedRequest ? approvedRequest._id : null,
    expectedGmailEmail:
      targetConnection?.gmailEmail || approvedRequest?.email || '',
    expiresAt: new Date(Date.now() + OAUTH_STATE_TTL_MS),
  });

  const authUrl = buildGoogleAuthUrl({
    state: rawState,
    config,
    loginHint: targetConnection?.gmailEmail || approvedRequest?.email || '',
  });

  if (req.query.redirect === 'true') {
    res.redirect(authUrl);
    return;
  }

  res.status(200).json({
    success: true,
    authUrl,
    mode,
  });
};

/**
 * GET /api/gmail/callback
 * Handles Google OAuth redirect, verifies single-use CSRF state, exchanges code, and stores encrypted tokens.
 */
export const handleGmailCallback = async (req, res, next) => {
  await ensureGmailIndexes();
  const { code, state, error: oauthError } = req.query;
  const redirectBase = `${env.clientUrl}/gmail`;

  const failRedirect = (reason) => {
    const params = new URLSearchParams({ gmail: 'error', reason });
    return res.redirect(`${redirectBase}?${params.toString()}`);
  };

  if (oauthError) {
    if (req.query.format === 'json') {
      return next(new AppError(`Google OAuth error: ${oauthError}`, 400));
    }
    return failRedirect(String(oauthError));
  }

  if (typeof state !== 'string' || !state.trim()) {
    if (req.query.format === 'json') {
      return next(new AppError('Missing OAuth state parameter.', 400));
    }
    return failRedirect('missing_state');
  }

  const stateRecord = await GmailOAuthState.findOneAndUpdate(
    {
      stateHash: hashState(state.trim()),
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (!stateRecord) {
    if (req.query.format === 'json') {
      return next(new AppError('Invalid or expired OAuth state.', 400));
    }
    return failRedirect('invalid_state');
  }

  if (typeof code !== 'string' || !code.trim()) {
    if (req.query.format === 'json') {
      return next(new AppError('Missing Google authorization code.', 400));
    }
    return failRedirect('missing_code');
  }

  const config = ensureGoogleOAuthConfigured();
  const tokenData = await exchangeCodeForTokens({ code: code.trim(), config });
  const profile = await fetchGmailProfile(tokenData.access_token);
  const profileEmail = String(profile.emailAddress || '').trim().toLowerCase();

  if (!profileEmail) {
    if (req.query.format === 'json') {
      return next(new AppError('Google profile did not include an email address.', 400));
    }
    return failRedirect('missing_email');
  }

  if (stateRecord.operation !== 'reconnect') {
    if (stateRecord.accessRequest) {
      const accessReq = await GmailAccessRequest.findOne({
        _id: stateRecord.accessRequest,
        userId: stateRecord.user,
      });

      if (!accessReq || accessReq.status !== 'APPROVED') {
        if (req.query.format === 'json') {
          return next(
            new AppError(
              'Gmail synchronization access has not been approved for this request.',
              403
            )
          );
        }
        return failRedirect('access_not_approved');
      }

      if (profileEmail !== accessReq.email.toLowerCase()) {
        if (req.query.format === 'json') {
          return next(
            new AppError(
              `Gmail account mismatch: your approved request is for ${accessReq.email}, but you authorized ${profileEmail}.`,
              403
            )
          );
        }
        return failRedirect('approved_account_mismatch');
      }
    } else if (stateRecord.expectedGmailEmail) {
      if (profileEmail !== stateRecord.expectedGmailEmail.toLowerCase()) {
        if (req.query.format === 'json') {
          return next(
            new AppError(
              `Gmail account mismatch: expected ${stateRecord.expectedGmailEmail}, but you authorized ${profileEmail}.`,
              403
            )
          );
        }
        return failRedirect('approved_account_mismatch');
      }
    }
  }

  const accessTokenExpiresAt = new Date(
    Date.now() + (Number(tokenData.expires_in) || 3600) * 1000
  );

  let connection;
  let isReconnect = false;

  if (stateRecord.operation === 'reconnect' && stateRecord.targetConnection) {
    const target = await GmailConnection.findOne({
      _id: stateRecord.targetConnection,
      user: stateRecord.user,
    }).select('+encryptedRefreshToken');

    if (!target) {
      if (req.query.format === 'json') {
        return next(new AppError('Target Gmail connection was not found.', 404));
      }
      return failRedirect('connection_not_found');
    }

    if (target.gmailEmail !== profileEmail) {
      if (req.query.format === 'json') {
        return next(
          new AppError(
            `Please authorize ${target.gmailEmail} to reconnect this account, or use Connect Another Gmail to add ${profileEmail}.`,
            400
          )
        );
      }
      return failRedirect('account_mismatch');
    }

    const encryptedRefreshToken = tokenData.refresh_token
      ? encryptToken(tokenData.refresh_token)
      : target.encryptedRefreshToken || '';

    if (!encryptedRefreshToken) {
      if (req.query.format === 'json') {
        return next(
          new AppError('Google did not return a refresh token. Please try connecting again.', 400)
        );
      }
      return failRedirect('missing_refresh_token');
    }

    target.encryptedRefreshToken = encryptedRefreshToken;
    target.encryptedAccessToken = encryptToken(tokenData.access_token);
    target.accessTokenExpiresAt = accessTokenExpiresAt;
    target.scope = tokenData.scope || GMAIL_READONLY_SCOPE;
    target.status = 'connected';
    target.lastSyncError = '';
    target.lastSyncErrorAt = null;
    await target.save();
    connection = target;
    isReconnect = true;
  } else {
    const existing = await GmailConnection.findOne({
      user: stateRecord.user,
      gmailEmail: profileEmail,
    }).select('+encryptedRefreshToken');

    const encryptedRefreshToken = tokenData.refresh_token
      ? encryptToken(tokenData.refresh_token)
      : existing?.encryptedRefreshToken || '';

    if (!encryptedRefreshToken) {
      if (req.query.format === 'json') {
        return next(
          new AppError('Google did not return a refresh token. Please try connecting again.', 400)
        );
      }
      return failRedirect('missing_refresh_token');
    }

    isReconnect = Boolean(existing);

    connection = await GmailConnection.findOneAndUpdate(
      { user: stateRecord.user, gmailEmail: profileEmail },
      {
        $set: {
          user: stateRecord.user,
          gmailEmail: profileEmail,
          encryptedRefreshToken,
          encryptedAccessToken: encryptToken(tokenData.access_token),
          accessTokenExpiresAt,
          scope: tokenData.scope || GMAIL_READONLY_SCOPE,
          status: 'connected',
          lastSyncError: '',
          lastSyncErrorAt: null,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    // Re-link any previously detected emails or applications from this same Gmail address to the active connection ID
    await Promise.all([
      DetectedEmail.updateMany(
        {
          user: stateRecord.user,
          gmailAccountEmail: profileEmail,
          gmailConnection: { $ne: connection._id },
        },
        { $set: { gmailConnection: connection._id } }
      ),
      Application.updateMany(
        {
          user: stateRecord.user,
          gmailAccountEmail: profileEmail,
          gmailConnection: { $ne: connection._id },
        },
        { $set: { gmailConnection: connection._id } }
      ),
    ]);
  }

  if (stateRecord.accessRequest) {
    await GmailAccessRequest.updateOne(
      { _id: stateRecord.accessRequest, userId: stateRecord.user },
      { $set: { status: 'CONNECTED' } }
    );
  } else {
    await GmailAccessRequest.updateOne(
      { userId: stateRecord.user, email: profileEmail, status: 'APPROVED' },
      { $set: { status: 'CONNECTED' } }
    );
  }

  if (req.query.format === 'json') {
    res.status(200).json({
      success: true,
      message: isReconnect ? 'Gmail account reconnected successfully.' : 'Gmail connected successfully.',
      isReconnect,
      connection,
    });
    return;
  }

  const params = new URLSearchParams({
    gmail: 'connected',
    account: profileEmail,
  });
  res.redirect(`${redirectBase}?${params.toString()}`);
};

/**
 * GET /api/gmail/status
 * Returns Gmail OAuth configuration and all connection statuses for the authenticated user.
 */
export const getGmailStatus = async (req, res) => {
  await ensureGmailIndexes();
  const { isConfigured } = getGoogleOAuthConfig();
  const connections = await GmailConnection.find({ user: req.user._id }).sort({ createdAt: 1 });

  const accounts = connections.map(serializeConnection);
  const connectedAccounts = accounts.filter((acc) => acc.status === 'connected');
  const connected = connectedAccounts.length > 0;

  let overallStatus = 'disconnected';
  if (connected) {
    overallStatus = 'connected';
  } else if (accounts.some((acc) => acc.status === 'revoked')) {
    overallStatus = 'revoked';
  } else if (accounts.some((acc) => acc.status === 'expired')) {
    overallStatus = 'expired';
  }

  const primary = accounts[0] || null;

  res.status(200).json({
    success: true,
    configured: isConfigured,
    connected,
    status: overallStatus,
    totalAccounts: accounts.length,
    connectedCount: connectedAccounts.length,
    accounts,
    // Backward-compatible top-level summary fields
    gmailEmail: primary?.gmailEmail || '',
    lastSyncedAt: primary?.lastSyncedAt || null,
    nextPageToken: primary?.nextPageToken || '',
  });
};

/**
 * POST /api/gmail/sync-all
 * Synchronizes all connected Gmail accounts for the authenticated user using controlled concurrency.
 */
export const syncAllGmail = async (req, res, next) => {
  await ensureGmailIndexes();
  const config = ensureGoogleOAuthConfigured();
  const connections = await GmailConnection.find({ user: req.user._id }).sort({ createdAt: 1 });

  if (connections.length === 0) {
    return next(new AppError('Please connect your Gmail account first.', 400));
  }

  const maxResults = Number(req.body?.maxResults) || 20;

  const results = await runWithConcurrency(connections, SYNC_CONCURRENCY_LIMIT, async (conn) => {
    try {
      const summary = await syncSingleConnection(conn._id, req.user._id, config, {
        pageToken: '',
        maxResults,
      });
      return {
        connectionId: String(conn._id),
        gmailEmail: conn.gmailEmail,
        status: 'success',
        summary,
      };
    } catch (err) {
      return {
        connectionId: String(conn._id),
        gmailEmail: conn.gmailEmail,
        status: err.code === 'SYNC_ALREADY_IN_PROGRESS' ? 'skipped' : 'failed',
        error: err.message || 'Failed to sync Gmail account.',
        errorCode: err.code || '',
      };
    }
  });

  const totals = results.reduce(
    (acc, item) => {
      if (item.status === 'success' && item.summary) {
        acc.fetched += item.summary.fetched;
        acc.newlyDetected += item.summary.newlyDetected;
        acc.potentialApplications += item.summary.potentialApplications;
        acc.otherRecruitment += item.summary.otherRecruitment;
        acc.skippedExisting += item.summary.skippedExisting;
        acc.succeededCount += 1;
      } else if (item.status === 'skipped') {
        acc.skippedCount += 1;
      } else {
        acc.failedCount += 1;
      }
      return acc;
    },
    {
      fetched: 0,
      newlyDetected: 0,
      potentialApplications: 0,
      otherRecruitment: 0,
      skippedExisting: 0,
      totalAccounts: connections.length,
      succeededCount: 0,
      failedCount: 0,
      skippedCount: 0,
    }
  );

  const message =
    totals.failedCount > 0 && totals.succeededCount > 0
      ? `Synced ${totals.succeededCount} of ${totals.totalAccounts} accounts (${totals.newlyDetected} new email${totals.newlyDetected === 1 ? '' : 's'}). ${totals.failedCount} account failed.`
      : totals.failedCount > 0 && totals.succeededCount === 0
      ? 'Gmail sync failed for all connected accounts. Review account errors below.'
      : totals.newlyDetected > 0
      ? `Synced ${totals.newlyDetected} new email${totals.newlyDetected === 1 ? '' : 's'} across ${totals.succeededCount} account${totals.succeededCount === 1 ? '' : 's'}.`
      : 'All connected Gmail accounts are up to date.';

  res.status(200).json({
    success: true,
    message,
    summary: totals,
    results,
  });
};

/**
 * POST /api/gmail/sync or POST /api/gmail/sync/:connectionId
 * Syncs a single Gmail connection (or all connections when multiple exist without a target connectionId).
 */
export const syncGmail = async (req, res, next) => {
  await ensureGmailIndexes();
  const targetConnectionId = req.params.connectionId || req.body?.connectionId || '';

  if (!targetConnectionId && req.body?.syncAll === true) {
    return syncAllGmail(req, res, next);
  }

  const config = ensureGoogleOAuthConfigured();

  let connectionIdToSync = targetConnectionId;
  if (!connectionIdToSync) {
    const connections = await GmailConnection.find({ user: req.user._id }).sort({ createdAt: 1 });
    if (connections.length === 0) {
      return next(new AppError('Please connect your Gmail account first.', 400));
    }
    if (connections.length > 1) {
      return syncAllGmail(req, res, next);
    }
    connectionIdToSync = String(connections[0]._id);
  }

  const pageToken = typeof req.body?.pageToken === 'string' ? req.body.pageToken.trim() : '';
  const maxResults = Number(req.body?.maxResults) || 20;

  const summary = await syncSingleConnection(connectionIdToSync, req.user._id, config, {
    pageToken,
    maxResults,
  });

  res.status(200).json({
    success: true,
    message:
      summary.newlyDetected > 0
        ? `Synced ${summary.newlyDetected} new email${summary.newlyDetected === 1 ? '' : 's'} from ${summary.gmailEmail}.`
        : `${summary.gmailEmail} is up to date. No new recruitment emails found.`,
    summary,
  });
};

/**
 * GET /api/gmail/detected
 * Lists detected emails belonging to the authenticated user, with optional connection and classification filters.
 */
export const getDetectedEmails = async (req, res) => {
  await ensureGmailIndexes();
  const { reviewStatus = 'pending', classification, connectionId } = req.query;
  const filter = { user: req.user._id };

  if (reviewStatus && reviewStatus !== 'all') {
    filter.reviewStatus = reviewStatus;
  }
  if (classification) {
    filter.classification = classification;
  }
  if (connectionId && connectionId !== 'all') {
    filter.gmailConnection = connectionId;
  }

  const emails = await DetectedEmail.find(filter)
    .sort({ receivedAt: -1, createdAt: -1 })
    .limit(100);

  // Enrich other recruitment updates with matching existing applications by company name for user review
  const companyNames = Array.from(
    new Set(emails.map((e) => e.companyName).filter(Boolean))
  );
  const userApps = companyNames.length
    ? await Application.find({
        user: req.user._id,
        companyName: {
          $in: companyNames.map(
            (name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
          ),
        },
      }).select('_id companyName jobTitle status appliedDate')
    : [];

  const enrichedEmails = emails.map((email) => {
    const obj = email.toJSON();
    if (obj.companyName) {
      const match = userApps.find(
        (app) => app.companyName.toLowerCase() === obj.companyName.toLowerCase()
      );
      if (match) {
        obj.matchedApplication = match;
      }
    }
    return obj;
  });

  res.status(200).json({
    success: true,
    emails: enrichedEmails,
    total: enrichedEmails.length,
  });
};

/**
 * POST /api/gmail/detected/:id/confirm
 * Confirms a detected potential application and saves a new Application after duplicate checks.
 */
export const confirmDetectedEmail = async (req, res, next) => {
  await ensureGmailIndexes();
  const detected = await DetectedEmail.findOne({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!detected) {
    return next(new AppError('Detected email not found.', 404));
  }

  if (detected.classification !== 'application_confirmation') {
    return next(
      new AppError(
        'Only potential application confirmations can be converted directly into new applications.',
        400
      )
    );
  }

  if (detected.reviewStatus === 'confirmed') {
    return next(new AppError('This detected email has already been confirmed.', 409));
  }

  const companyName = (req.body.companyName ?? detected.companyName ?? '').trim();
  const jobTitle = (req.body.jobTitle ?? detected.jobTitle ?? '').trim();
  const appliedDate = req.body.applicationDate || detected.applicationDate || detected.receivedAt;

  if (!companyName) {
    return next(new AppError('Company name is required to confirm an application.', 400));
  }
  if (!jobTitle) {
    return next(new AppError('Job title is required to confirm an application.', 400));
  }

  // Connection-scoped message/thread duplicate check so different Gmail accounts cannot conflict on identical message IDs
  const connScope = detected.gmailConnection || null;
  const duplicateQuery = [
    { user: req.user._id, gmailConnection: connScope, gmailMessageId: detected.gmailMessageId },
  ];
  if (detected.gmailThreadId) {
    duplicateQuery.push({
      user: req.user._id,
      gmailConnection: connScope,
      gmailThreadId: detected.gmailThreadId,
    });
  }

  const existingByGmail = await Application.findOne({ $or: duplicateQuery });
  if (existingByGmail) {
    return next(
      new AppError('An application for this Gmail message or thread already exists.', 409)
    );
  }

  const dayStart = new Date(appliedDate);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(appliedDate);
  dayEnd.setUTCHours(23, 59, 59, 999);

  const escapeRegex = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingByDetails = await Application.findOne({
    user: req.user._id,
    companyName: new RegExp(`^${escapeRegex(companyName)}$`, 'i'),
    jobTitle: new RegExp(`^${escapeRegex(jobTitle)}$`, 'i'),
    appliedDate: { $gte: dayStart, $lte: dayEnd },
  });

  if (existingByDetails) {
    return next(
      new AppError('A matching application for this role and date already exists.', 409)
    );
  }

  const application = await Application.create({
    user: req.user._id,
    companyName,
    jobTitle,
    jobType: 'Full-time',
    status: 'Applied',
    appliedDate,
    notes: detected.subject
      ? `Imported from Gmail: ${detected.subject}`.slice(0, 2000)
      : 'Imported from Gmail',
    source: 'gmail',
    gmailConnection: detected.gmailConnection || null,
    gmailAccountEmail: detected.gmailAccountEmail || null,
    gmailMessageId: detected.gmailMessageId,
    gmailThreadId: detected.gmailThreadId || null,
  });

  detected.companyName = companyName;
  detected.jobTitle = jobTitle;
  detected.applicationDate = appliedDate;
  detected.reviewStatus = 'confirmed';
  detected.confirmedApplication = application._id;
  await detected.save();

  res.status(201).json({
    success: true,
    message: 'Application confirmed and added to CareerTrack.',
    application,
    detectedEmail: detected,
  });
};

/**
 * POST /api/gmail/detected/:id/ignore
 * Marks a detected email as ignored for the authenticated user.
 */
export const ignoreDetectedEmail = async (req, res, next) => {
  const detected = await DetectedEmail.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { reviewStatus: 'ignored' } },
    { returnDocument: 'after' }
  );

  if (!detected) {
    return next(new AppError('Detected email not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Detected email ignored.',
    detectedEmail: detected,
  });
};

const revokeConnectionToken = async (connection) => {
  const tokenToRevoke = connection.encryptedRefreshToken
    ? decryptToken(connection.encryptedRefreshToken)
    : connection.encryptedAccessToken
    ? decryptToken(connection.encryptedAccessToken)
    : '';
  await revokeGoogleToken(tokenToRevoke);
};

/**
 * DELETE /api/gmail/disconnect-all
 * Revokes stored Google OAuth tokens and removes all Gmail connections for the authenticated user.
 */
export const disconnectAllGmail = async (req, res) => {
  const connections = await GmailConnection.find({ user: req.user._id }).select(
    '+encryptedRefreshToken +encryptedAccessToken'
  );

  if (connections.length > 0) {
    await Promise.allSettled(connections.map((conn) => revokeConnectionToken(conn)));
    await GmailConnection.deleteMany({ user: req.user._id });
    const disconnectedEmails = connections.map((c) => c.gmailEmail).filter(Boolean);
    if (disconnectedEmails.length > 0) {
      await GmailAccessRequest.updateMany(
        {
          userId: req.user._id,
          email: { $in: disconnectedEmails },
          status: 'CONNECTED',
        },
        { $set: { status: 'APPROVED' } }
      );
    }
  }

  res.status(200).json({
    success: true,
    message:
      connections.length > 1
        ? 'All Gmail accounts disconnected successfully.'
        : 'Gmail disconnected successfully.',
    disconnectedCount: connections.length,
  });
};

/**
 * DELETE /api/gmail/disconnect or DELETE /api/gmail/disconnect/:connectionId
 * Revokes stored Google OAuth token and removes a specific Gmail connection (or all when no ID is given).
 */
export const disconnectGmail = async (req, res, next) => {
  const targetConnectionId =
    req.params.connectionId || req.query.connectionId || req.body?.connectionId || '';

  if (!targetConnectionId) {
    return disconnectAllGmail(req, res);
  }

  if (!mongoose.Types.ObjectId.isValid(targetConnectionId)) {
    return next(new AppError('Invalid connectionId parameter.', 400));
  }

  const connection = await GmailConnection.findOne({
    _id: targetConnectionId,
    user: req.user._id,
  }).select('+encryptedRefreshToken +encryptedAccessToken');

  if (!connection) {
    return next(new AppError('Gmail connection not found.', 404));
  }

  await revokeConnectionToken(connection);
  await GmailConnection.deleteOne({ _id: connection._id, user: req.user._id });
  await GmailAccessRequest.updateOne(
    {
      userId: req.user._id,
      email: connection.gmailEmail,
      status: 'CONNECTED',
    },
    { $set: { status: 'APPROVED' } }
  );

  res.status(200).json({
    success: true,
    message: `Disconnected ${connection.gmailEmail} successfully.`,
    disconnectedConnectionId: String(connection._id),
    gmailEmail: connection.gmailEmail,
  });
};
