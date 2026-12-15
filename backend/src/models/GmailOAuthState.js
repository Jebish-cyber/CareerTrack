import mongoose from 'mongoose';

export const GMAIL_OAUTH_OPERATIONS = ['connect', 'add', 'reconnect'];

const gmailOAuthStateSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    stateHash: {
      type: String,
      required: true,
      unique: true,
    },
    operation: {
      type: String,
      enum: GMAIL_OAUTH_OPERATIONS,
      default: 'connect',
    },
    targetConnection: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailConnection',
      default: null,
    },
    accessRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailAccessRequest',
      default: null,
    },
    expectedGmailEmail: {
      type: String,
      lowercase: true,
      trim: true,
      default: '',
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
    usedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const GmailOAuthState = mongoose.model('GmailOAuthState', gmailOAuthStateSchema);

export default GmailOAuthState;
