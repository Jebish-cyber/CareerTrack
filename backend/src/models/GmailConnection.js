import mongoose from 'mongoose';

export const GMAIL_CONNECTION_STATUSES = ['connected', 'expired', 'revoked'];

const gmailConnectionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    gmailEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    encryptedRefreshToken: {
      type: String,
      required: true,
      select: false,
    },
    encryptedAccessToken: {
      type: String,
      default: '',
      select: false,
    },
    accessTokenExpiresAt: {
      type: Date,
      default: null,
    },
    scope: {
      type: String,
      default: 'https://www.googleapis.com/auth/gmail.readonly',
    },
    status: {
      type: String,
      enum: GMAIL_CONNECTION_STATUSES,
      default: 'connected',
    },
    lastSyncedAt: {
      type: Date,
      default: null,
    },
    lastSyncPageToken: {
      type: String,
      default: '',
    },
    lastSyncError: {
      type: String,
      default: '',
      maxlength: [500, 'Sync error message cannot exceed 500 characters'],
    },
    lastSyncErrorAt: {
      type: Date,
      default: null,
    },
    syncInProgress: {
      type: Boolean,
      default: false,
    },
    syncStartedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.encryptedRefreshToken;
        delete ret.encryptedAccessToken;
        delete ret.__v;
        return ret;
      },
    },
  }
);

gmailConnectionSchema.index({ user: 1, gmailEmail: 1 }, { unique: true });
gmailConnectionSchema.index({ user: 1, createdAt: 1 });

const GmailConnection = mongoose.model('GmailConnection', gmailConnectionSchema);

export default GmailConnection;
