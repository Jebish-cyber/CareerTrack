import mongoose from 'mongoose';

export const AUTOMATION_TYPES = [
  'gmail_sync',
  'interview_reminder',
  'assessment_reminder',
  'followup_reminder',
];

export const AUTOMATION_TRIGGERS = ['scheduled', 'manual', 'retry'];
export const AUTOMATION_STATUSES = ['success', 'partial', 'failed', 'skipped'];

const automationLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    automationType: {
      type: String,
      enum: AUTOMATION_TYPES,
      required: true,
    },
    trigger: {
      type: String,
      enum: AUTOMATION_TRIGGERS,
      default: 'scheduled',
    },
    status: {
      type: String,
      enum: AUTOMATION_STATUSES,
      required: true,
    },
    gmailConnection: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailConnection',
      default: null,
    },
    gmailAccountEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [200, 'Gmail account email cannot exceed 200 characters'],
      default: '',
    },
    emailsProcessed: {
      type: Number,
      default: 0,
      min: 0,
    },
    newDetections: {
      type: Number,
      default: 0,
      min: 0,
    },
    remindersCreated: {
      type: Number,
      default: 0,
      min: 0,
    },
    notificationsCreated: {
      type: Number,
      default: 0,
      min: 0,
    },
    message: {
      type: String,
      trim: true,
      maxlength: [500, 'Message cannot exceed 500 characters'],
      default: '',
    },
    errorMessage: {
      type: String,
      trim: true,
      maxlength: [500, 'Error message cannot exceed 500 characters'],
      default: '',
    },
    retryable: {
      type: Boolean,
      default: false,
    },
    retriedFromLog: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AutomationLog',
      default: null,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    durationMs: {
      type: Number,
      default: 0,
      min: 0,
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

automationLogSchema.index({ user: 1, createdAt: -1 });
automationLogSchema.index({ user: 1, automationType: 1, status: 1, createdAt: -1 });

const AutomationLog = mongoose.model('AutomationLog', automationLogSchema);

export default AutomationLog;
