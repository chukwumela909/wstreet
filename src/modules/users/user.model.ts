import mongoose, { Document, Schema, Types } from 'mongoose';

// Provider types for OAuth
export interface IProvider {
  provider: 'google' | 'apple' | 'facebook';
  providerUserId: string;
}

// User roles
export type UserRole = 'USER' | 'INSTRUCTOR' | 'ADMIN';

// KYC status
export type KycStatus = 'none' | 'pending' | 'approved' | 'rejected';

// User interface
export interface IUser {
  email: string;
  passwordHash?: string;
  role: UserRole;
  kycStatus: KycStatus;
  providers: IProvider[];
  emailVerified: boolean;
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;
  passwordResetToken?: string;
  passwordResetExpires?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// User document interface (with Mongoose methods)
export interface IUserDocument extends IUser, Document {
  _id: Types.ObjectId;
}

// Provider schema
const providerSchema = new Schema<IProvider>(
  {
    provider: {
      type: String,
      required: true,
      enum: ['google', 'apple', 'facebook'],
    },
    providerUserId: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

// User schema
const userSchema = new Schema<IUserDocument>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: false,
    },
    role: {
      type: String,
      required: true,
      enum: ['USER', 'INSTRUCTOR', 'ADMIN'],
      default: 'USER',
    },
    kycStatus: {
      type: String,
      required: true,
      enum: ['none', 'pending', 'approved', 'rejected'],
      default: 'none',
    },
    providers: {
      type: [providerSchema],
      default: [],
    },
    emailVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    emailVerificationToken: {
      type: String,
      required: false,
      select: false,
    },
    emailVerificationExpires: {
      type: Date,
      required: false,
      select: false,
    },
    passwordResetToken: {
      type: String,
      required: false,
      select: false,
    },
    passwordResetExpires: {
      type: Date,
      required: false,
      select: false,
    },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

// Compound index for OAuth provider lookup
userSchema.index(
  { 'providers.provider': 1, 'providers.providerUserId': 1 },
  { sparse: true }
);

// Index for email verification token lookup
userSchema.index({ emailVerificationToken: 1 }, { sparse: true });

// Index for password reset token lookup
userSchema.index({ passwordResetToken: 1 }, { sparse: true });

export const User = mongoose.model<IUserDocument>('User', userSchema);
