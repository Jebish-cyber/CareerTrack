import mongoose from 'mongoose';

const savedJobSchema = new mongoose.Schema(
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
    location: {
      type: String,
      trim: true,
      maxlength: [120, 'Location cannot exceed 120 characters'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: [5000, 'Description cannot exceed 5000 characters'],
      default: '',
    },
    jobUrl: {
      type: String,
      trim: true,
      maxlength: [1000, 'Job URL cannot exceed 1000 characters'],
      default: '',
    },
    normalizedJobUrl: {
      type: String,
      trim: true,
      default: '',
    },
    sourceWebsite: {
      type: String,
      trim: true,
      maxlength: [100, 'Source website cannot exceed 100 characters'],
      default: 'Company Website',
    },
    capturedAt: {
      type: Date,
      default: Date.now,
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

savedJobSchema.index({ user: 1, capturedAt: -1 });
savedJobSchema.index(
  { user: 1, normalizedJobUrl: 1 },
  {
    unique: true,
    partialFilterExpression: { normalizedJobUrl: { $gt: '' } },
  }
);

const SavedJob = mongoose.model('SavedJob', savedJobSchema);

export default SavedJob;
