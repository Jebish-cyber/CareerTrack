import GmailAccessRequest, {
  GMAIL_ACCESS_REQUEST_STATUSES,
} from '../models/GmailAccessRequest.js';
import GmailConnection from '../models/GmailConnection.js';
import User from '../models/User.js';
import {
  sendAdminAccessRequestNotification,
  sendUserAccessDecisionNotification,
} from '../services/emailService.js';
import AppError from '../utils/AppError.js';

const serializeUserAccessRequest = (doc) => ({
  id: String(doc._id),
  _id: doc._id,
  userId: String(doc.userId),
  email: doc.email,
  status: doc.status,
  requestedAt: doc.requestedAt,
  reviewedAt: doc.reviewedAt || null,
  adminNotes: doc.adminNotes || '',
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const serializeAdminAccessRequest = (doc) => {
  const userObj = doc.userId && typeof doc.userId === 'object' ? doc.userId : null;
  const reviewerObj =
    doc.reviewedBy && typeof doc.reviewedBy === 'object' ? doc.reviewedBy : null;

  return {
    id: String(doc._id),
    _id: doc._id,
    userId: userObj ? String(userObj._id) : String(doc.userId),
    userName: userObj?.name || 'Unknown User',
    userEmail: userObj?.email || '',
    email: doc.email,
    status: doc.status,
    requestedAt: doc.requestedAt,
    reviewedAt: doc.reviewedAt || null,
    reviewedBy: reviewerObj
      ? {
          id: String(reviewerObj._id),
          name: reviewerObj.name,
          email: reviewerObj.email,
        }
      : doc.reviewedBy
      ? String(doc.reviewedBy)
      : null,
    adminNotes: doc.adminNotes || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

/**
 * POST /api/gmail/access-requests
 * Creates a Gmail synchronization access request for the authenticated user and notifies the admin.
 */
export const createGmailAccessRequest = async (req, res, next) => {
  const { email } = req.body;

  const existingSameEmail = await GmailAccessRequest.findOne({
    userId: req.user._id,
    email,
  });

  if (existingSameEmail) {
    const messagesByStatus = {
      PENDING: 'You already have a pending Gmail access request for this email address.',
      APPROVED: 'This Gmail address is already approved. Click Connect Gmail to link your account.',
      CONNECTED: 'This Gmail address is already connected to your CareerTrack account.',
      REJECTED: 'A Gmail access request for this email address was already submitted and declined.',
    };
    return next(
      new AppError(
        messagesByStatus[existingSameEmail.status] ||
          'A Gmail access request for this email address already exists.',
        409
      )
    );
  }

  const existingPending = await GmailAccessRequest.findOne({
    userId: req.user._id,
    status: 'PENDING',
  });

  if (existingPending) {
    return next(
      new AppError(
        `You already have a pending access request (${existingPending.email}) awaiting administrator approval.`,
        409
      )
    );
  }

  const existingConnection = await GmailConnection.findOne({
    user: req.user._id,
    gmailEmail: email,
  });

  if (existingConnection) {
    return next(
      new AppError('This Gmail account is already connected to your CareerTrack profile.', 409)
    );
  }

  let request;
  try {
    request = await GmailAccessRequest.create({
      userId: req.user._id,
      email,
      status: 'PENDING',
      requestedAt: new Date(),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return next(
        new AppError('A Gmail access request for this email address already exists.', 409)
      );
    }
    throw err;
  }

  const emailNotification = await sendAdminAccessRequestNotification({
    request,
    user: req.user,
  });

  res.status(201).json({
    success: true,
    message:
      'Gmail synchronization access request submitted. Your request will be reviewed by the administrator.',
    request: serializeUserAccessRequest(request),
    emailNotification,
  });
};

/**
 * GET /api/gmail/access-requests/my
 * Returns only the authenticated user's Gmail access requests.
 */
export const getMyGmailAccessRequests = async (req, res) => {
  const requests = await GmailAccessRequest.find({ userId: req.user._id }).sort({
    requestedAt: -1,
    createdAt: -1,
  });

  const serialized = requests.map(serializeUserAccessRequest);

  res.status(200).json({
    success: true,
    requests: serialized,
    latestRequest: serialized[0] || null,
  });
};

/**
 * GET /api/admin/gmail/access-requests
 * Lists Gmail synchronization access requests for administrators.
 */
export const listAdminGmailAccessRequests = async (req, res) => {
  const { status } = req.query;
  const filter = {};
  if (status && status !== 'all') {
    filter.status = status;
  }

  const [requests, groupedCounts] = await Promise.all([
    GmailAccessRequest.find(filter)
      .populate('userId', 'name email')
      .populate('reviewedBy', 'name email')
      .sort({ requestedAt: -1, createdAt: -1 }),
    GmailAccessRequest.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const counts = {
    all: 0,
    ...Object.fromEntries(GMAIL_ACCESS_REQUEST_STATUSES.map((s) => [s, 0])),
  };
  for (const row of groupedCounts) {
    if (row._id && Object.prototype.hasOwnProperty.call(counts, row._id)) {
      counts[row._id] = row.count;
      counts.all += row.count;
    }
  }

  res.status(200).json({
    success: true,
    requests: requests.map(serializeAdminAccessRequest),
    counts,
  });
};

/**
 * PATCH /api/admin/gmail/access-requests/:id/approve
 * Approves a pending Gmail access request after confirming Google test user addition.
 */
export const approveGmailAccessRequest = async (req, res, next) => {
  const existing = await GmailAccessRequest.findById(req.params.id);
  if (!existing) {
    return next(new AppError('Gmail access request not found.', 404));
  }

  if (String(existing.userId) === String(req.user._id)) {
    return next(
      new AppError('Administrators cannot approve their own Gmail access requests.', 403)
    );
  }

  if (existing.status === 'APPROVED') {
    return next(new AppError('This Gmail access request is already approved.', 409));
  }
  if (existing.status === 'CONNECTED') {
    return next(new AppError('This Gmail account is already connected.', 409));
  }
  if (existing.status !== 'PENDING') {
    return next(new AppError('Only pending access requests can be approved.', 409));
  }

  const updated = await GmailAccessRequest.findOneAndUpdate(
    {
      _id: existing._id,
      status: 'PENDING',
      userId: { $ne: req.user._id },
    },
    {
      $set: {
        status: 'APPROVED',
        reviewedAt: new Date(),
        reviewedBy: req.user._id,
        adminNotes: req.body.adminNotes || '',
      },
    },
    { returnDocument: 'after' }
  )
    .populate('userId', 'name email')
    .populate('reviewedBy', 'name email');

  if (!updated) {
    return next(new AppError('Request status changed before approval could complete.', 409));
  }

  const targetUser =
    updated.userId && typeof updated.userId === 'object'
      ? updated.userId
      : await User.findById(existing.userId).select('name email');

  const emailNotification = await sendUserAccessDecisionNotification({
    request: updated,
    user: targetUser,
    decision: 'APPROVED',
    adminNotes: updated.adminNotes,
  });

  res.status(200).json({
    success: true,
    message: `Approved Gmail synchronization access for ${updated.email}.`,
    request: serializeAdminAccessRequest(updated),
    emailNotification,
  });
};

/**
 * PATCH /api/admin/gmail/access-requests/:id/reject
 * Rejects a pending Gmail access request and notifies the user.
 */
export const rejectGmailAccessRequest = async (req, res, next) => {
  const existing = await GmailAccessRequest.findById(req.params.id);
  if (!existing) {
    return next(new AppError('Gmail access request not found.', 404));
  }

  if (existing.status === 'REJECTED') {
    return next(new AppError('This Gmail access request has already been rejected.', 409));
  }
  if (existing.status !== 'PENDING') {
    return next(new AppError('Only pending access requests can be rejected.', 409));
  }

  const updated = await GmailAccessRequest.findOneAndUpdate(
    {
      _id: existing._id,
      status: 'PENDING',
    },
    {
      $set: {
        status: 'REJECTED',
        reviewedAt: new Date(),
        reviewedBy: req.user._id,
        adminNotes: req.body.adminNotes || '',
      },
    },
    { returnDocument: 'after' }
  )
    .populate('userId', 'name email')
    .populate('reviewedBy', 'name email');

  if (!updated) {
    return next(new AppError('Request status changed before rejection could complete.', 409));
  }

  const targetUser =
    updated.userId && typeof updated.userId === 'object'
      ? updated.userId
      : await User.findById(existing.userId).select('name email');

  const emailNotification = await sendUserAccessDecisionNotification({
    request: updated,
    user: targetUser,
    decision: 'REJECTED',
    adminNotes: updated.adminNotes,
  });

  res.status(200).json({
    success: true,
    message: `Rejected Gmail synchronization access request for ${updated.email}.`,
    request: serializeAdminAccessRequest(updated),
    emailNotification,
  });
};
