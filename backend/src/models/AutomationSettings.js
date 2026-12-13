import mongoose from 'mongoose';

export const SYNC_INTERVAL_MINUTES_OPTIONS = [15, 30, 60, 180, 360, 720, 1440];

const automationSettingsSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    gmailAutoSyncEnabled: {
      type: Boolean,
      default: false,
    },
    gmailSyncIntervalMinutes: {
      type: Number,
      enum: SYNC_INTERVAL_MINUTES_OPTIONS,
      default: 60,
    },
    lastGmailAutoSyncAt: {
      type: Date,
      default: null,
    },
    interviewReminderEnabled: {
      type: Boolean,
      default: true,
    },
    interviewReminderHoursBefore: {
      type: Number,
      min: [1, 'Interview reminder timing must be at least 1 hour'],
      max: [168, 'Interview reminder timing cannot exceed 168 hours'],
      default: 24,
    },
    assessmentReminderEnabled: {
      type: Boolean,
      default: true,
    },
    assessmentReminderHoursBefore: {
      type: Number,
      min: [1, 'Assessment reminder timing must be at least 1 hour'],
      max: [168, 'Assessment reminder timing cannot exceed 168 hours'],
      default: 24,
    },
    followUpReminderEnabled: {
      type: Boolean,
      default: true,
    },
    followUpIntervalDays: {
      type: Number,
      min: [1, 'Follow-up interval must be at least 1 day'],
      max: [60, 'Follow-up interval cannot exceed 60 days'],
      default: 7,
    },
    includeRejectedOrOfferedFollowUp: {
      type: Boolean,
      default: false,
    },
    timezone: {
      type: String,
      trim: true,
      maxlength: [80, 'Timezone cannot exceed 80 characters'],
      default: 'UTC',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

const AutomationSettings = mongoose.model('AutomationSettings', automationSettingsSchema);

export default AutomationSettings;
