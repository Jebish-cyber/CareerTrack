import mongoose from 'mongoose';

const automationLockSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    owner: {
      type: String,
      required: true,
      trim: true,
    },
    lockedUntil: {
      type: Date,
      required: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  {
    timestamps: true,
  }
);

const AutomationLock = mongoose.model('AutomationLock', automationLockSchema);

export default AutomationLock;
