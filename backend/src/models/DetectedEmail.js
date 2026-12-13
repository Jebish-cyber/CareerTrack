import mongoose from 'mongoose';

export const EMAIL_CLASSIFICATIONS = [
  'application_confirmation',
  'interview_invitation',
  'assessment_invitation',
  'rejection',
  'other_recruitment',
];

export const EMAIL_REVIEW_STATUSES = ['pending', 'confirmed', 'ignored'];

const detectedEmailSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    gmailConnection: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailConnection',
      default: null,
      index: true,
    },
    gmailAccountEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [200, 'Gmail account email cannot exceed 200 characters'],
      default: '',
    },
    gmailMessageId: {
      type: String,
      required: true,
      trim: true,
    },
    gmailThreadId: {
      type: String,
      trim: true,
      default: '',
    },
    subject: {
      type: String,
      trim: true,
      maxlength: [300, 'Subject cannot exceed 300 characters'],
      default: '',
    },
    senderEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [200, 'Sender email cannot exceed 200 characters'],
      default: '',
    },
    senderName: {
      type: String,
      trim: true,
      maxlength: [120, 'Sender name cannot exceed 120 characters'],
      default: '',
    },
    snippet: {
      type: String,
      trim: true,
      maxlength: [500, 'Snippet cannot exceed 500 characters'],
      default: '',
    },
    receivedAt: {
      type: Date,
      required: true,
    },
    companyName: {
      type: String,
      trim: true,
      maxlength: [120, 'Company name cannot exceed 120 characters'],
      default: '',
    },
    jobTitle: {
      type: String,
      trim: true,
      maxlength: [120, 'Job title cannot exceed 120 characters'],
      default: '',
    },
    applicationDate: {
      type: Date,
      default: null,
    },
    classification: {
      type: String,
      enum: EMAIL_CLASSIFICATIONS,
      required: true,
    },
    confidence: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    reviewStatus: {
      type: String,
      enum: EMAIL_REVIEW_STATUSES,
      default: 'pending',
      index: true,
    },
    confirmedApplication: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

detectedEmailSchema.index({ user: 1, gmailConnection: 1, gmailMessageId: 1 }, { unique: true });
detectedEmailSchema.index({ user: 1, reviewStatus: 1, receivedAt: -1 });
detectedEmailSchema.index({ user: 1, gmailConnection: 1, reviewStatus: 1, receivedAt: -1 });

const DetectedEmail = mongoose.model('DetectedEmail', detectedEmailSchema);

export default DetectedEmail;
