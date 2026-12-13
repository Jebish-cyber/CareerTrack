import mongoose from 'mongoose';

export const REMINDER_TYPES = ['interview', 'assessment', 'followup'];
export const REMINDER_SOURCES = ['auto', 'custom'];
export const REMINDER_STATUSES = ['pending', 'completed', 'dismissed', 'cancelled'];

const reminderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: REMINDER_TYPES,
      required: true,
    },
    source: {
      type: String,
      enum: REMINDER_SOURCES,
      default: 'auto',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: [200, 'Reminder title cannot exceed 200 characters'],
    },
    message: {
      type: String,
      trim: true,
      maxlength: [500, 'Reminder message cannot exceed 500 characters'],
      default: '',
    },
    eventDate: {
      type: Date,
      default: null,
    },
    dueAt: {
      type: Date,
      required: true,
    },
    timezone: {
      type: String,
      trim: true,
      maxlength: [80, 'Timezone cannot exceed 80 characters'],
      default: 'UTC',
    },
    status: {
      type: String,
      enum: REMINDER_STATUSES,
      default: 'pending',
    },
    dedupeKey: {
      type: String,
      required: true,
      trim: true,
    },
    notifiedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    dismissedAt: {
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

reminderSchema.index({ user: 1, dedupeKey: 1 }, { unique: true });
reminderSchema.index({ user: 1, status: 1, dueAt: 1 });
reminderSchema.index({ user: 1, application: 1, type: 1 });

const Reminder = mongoose.model('Reminder', reminderSchema);

export default Reminder;
