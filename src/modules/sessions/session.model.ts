import mongoose, { Document, Schema, Types } from 'mongoose';

// Session interface
export interface ISession {
  userId: Types.ObjectId;
  refreshTokenHash: string;
  deviceId: string;
  ipAddress: string;
  userAgent: string;
  revokedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
}

// Session document interface
export interface ISessionDocument extends ISession, Document {
  _id: Types.ObjectId;
}

// Session schema
const sessionSchema = new Schema<ISessionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
    },
    deviceId: {
      type: String,
      required: true,
    },
    ipAddress: {
      type: String,
      required: true,
    },
    userAgent: {
      type: String,
      required: true,
      maxlength: 512,
    },
    revokedAt: {
      type: Date,
      required: false,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'sessions',
  }
);

// Compound index for faster session lookups
sessionSchema.index({ userId: 1, revokedAt: 1 });

// Index for cleanup of expired sessions
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.model<ISessionDocument>('Session', sessionSchema);
