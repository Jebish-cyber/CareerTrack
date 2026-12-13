import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'upcoming_interview',
  'upcoming_assessment',
  'followup_reminder',
  'new_application_confirmation',
  'gmail_sync_failure',
];

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: [200, 'Notification title cannot exceed 200 characters'],
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: [500, 'Notification message cannot exceed 500 characters'],
    },
    relatedApplication: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      default: null,
    },
    relatedDetectedEmail: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DetectedEmail',
      default: null,
    },
    relatedReminder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Reminder',
      default: null,
    },
    relatedConnection: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailConnection',
      default: null,
    },
    link: {
      type: String,
      trim: true,
      maxlength: [300, 'Notification link cannot exceed 300 characters'],
      default: '',
    },
    dedupeKey: {
      type: String,
      required: true,
      trim: true,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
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

notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
