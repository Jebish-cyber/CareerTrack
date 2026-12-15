import mongoose from 'mongoose';

export const GMAIL_ACCESS_REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CONNECTED',
];

const GMAIL_EMAIL_REGEX =
  /^(?!\.)(?!.*\.\.)[a-z0-9._+-]+(?<!\.)@(gmail|googlemail)\.com$/;

/**
 * Normalizes and validates a Gmail email address.
 */
export const normalizeGmailAddress = (email) =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';

export const isValidGmailAddress = (email) => {
  const normalized = normalizeGmailAddress(email);
  if (!normalized || normalized.length > 254) {
    return false;
  }
  return GMAIL_EMAIL_REGEX.test(normalized);
};

const gmailAccessRequestSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: [true, 'Gmail address is required'],
      lowercase: true,
      trim: true,
      maxlength: [254, 'Gmail address cannot exceed 254 characters'],
      validate: {
        validator: isValidGmailAddress,
        message: 'Please provide a valid Gmail address (e.g., name@gmail.com).',
      },
    },
    status: {
      type: String,
      enum: GMAIL_ACCESS_REQUEST_STATUSES,
      default: 'PENDING',
      index: true,
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: [500, 'Admin notes cannot exceed 500 characters'],
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret.__v;
        return ret;
      },
    },
  }
);

gmailAccessRequestSchema.index({ userId: 1, email: 1 }, { unique: true });
gmailAccessRequestSchema.index({ userId: 1, status: 1 });
gmailAccessRequestSchema.index({ status: 1, requestedAt: -1 });

const GmailAccessRequest = mongoose.model('GmailAccessRequest', gmailAccessRequestSchema);

export default GmailAccessRequest;
