import mongoose from 'mongoose';

export const JOB_TYPES = ['Full-time', 'Internship', 'Part-time', 'Contract'];

export const APPLICATION_STATUSES = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
];

const applicationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      minlength: [1, 'Company name cannot be empty'],
      maxlength: [120, 'Company name cannot exceed 120 characters'],
    },
    jobTitle: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
      minlength: [1, 'Job title cannot be empty'],
      maxlength: [120, 'Job title cannot exceed 120 characters'],
    },
    jobType: {
      type: String,
      enum: {
        values: JOB_TYPES,
        message: `Job type must be one of: ${JOB_TYPES.join(', ')}`,
      },
      default: 'Full-time',
    },
    location: {
      type: String,
      trim: true,
      maxlength: [120, 'Location cannot exceed 120 characters'],
      default: '',
    },
    salary: {
      type: Number,
      min: [0, 'Salary must be a non-negative number'],
      default: null,
    },
    jobLink: {
      type: String,
      trim: true,
      maxlength: [500, 'Job link cannot exceed 500 characters'],
      default: '',
    },
    appliedDate: {
      type: Date,
      required: [true, 'Applied date is required'],
    },
    assessmentDate: {
      type: Date,
      default: null,
    },
    interviewDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: APPLICATION_STATUSES,
        message: `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`,
      },
      default: 'Applied',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [2000, 'Notes cannot exceed 2000 characters'],
      default: '',
    },
    source: {
      type: String,
      enum: ['manual', 'extension', 'gmail'],
      default: 'manual',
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
      default: null,
    },
    gmailMessageId: {
      type: String,
      trim: true,
      default: null,
    },
    gmailThreadId: {
      type: String,
      trim: true,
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

applicationSchema.index({ user: 1, appliedDate: -1 });
applicationSchema.index({ user: 1, status: 1 });
applicationSchema.index({ user: 1, assessmentDate: 1 });
applicationSchema.index({ user: 1, interviewDate: 1 });
applicationSchema.index(
  { user: 1, gmailConnection: 1, gmailMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { gmailMessageId: { $type: 'string' } },
  }
);

const Application = mongoose.model('Application', applicationSchema);

export default Application;
