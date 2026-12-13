import mongoose from 'mongoose';

const extensionTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      trim: true,
      maxlength: [80, 'Device name cannot exceed 80 characters'],
      default: 'Chrome Extension',
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    tokenPrefix: {
      type: String,
      required: true,
    },
    scopes: {
      type: [String],
      default: ['saved-jobs:read', 'saved-jobs:write'],
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.tokenHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

const ExtensionToken = mongoose.model('ExtensionToken', extensionTokenSchema);

export default ExtensionToken;
