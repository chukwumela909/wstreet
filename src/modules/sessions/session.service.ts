import { Types } from 'mongoose';
import { Session, ISessionDocument } from './session.model';
import { hashToken, generateSecureToken, generateDeviceId } from '../../utils/crypto';
import { config } from '../../config';

export interface CreateSessionInput {
  userId: string;
  ipAddress: string;
  userAgent: string;
  deviceId?: string;
}

export interface SessionWithToken {
  session: ISessionDocument;
  refreshToken: string;
}

class SessionService {
  async findById(id: string): Promise<ISessionDocument | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    return Session.findById(id);
  }

  async findByRefreshToken(refreshToken: string): Promise<ISessionDocument | null> {
    const tokenHash = hashToken(refreshToken);
    return Session.findOne({
      refreshTokenHash: tokenHash,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    });
  }

  async findActiveByUserId(userId: string): Promise<ISessionDocument[]> {
    if (!Types.ObjectId.isValid(userId)) {
      return [];
    }
    return Session.find({
      userId: new Types.ObjectId(userId),
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
  }

  async create(input: CreateSessionInput): Promise<SessionWithToken> {
    const refreshToken = generateSecureToken(32);
    const tokenHash = hashToken(refreshToken);
    const deviceId = input.deviceId || generateDeviceId();

    const expiresAt = new Date(Date.now() + config.jwt.refreshTokenTTL * 1000);

    const session = await Session.create({
      userId: new Types.ObjectId(input.userId),
      refreshTokenHash: tokenHash,
      deviceId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent.substring(0, 512),
      expiresAt,
    });

    return { session, refreshToken };
  }

  async rotate(sessionId: string, ipAddress: string, userAgent: string): Promise<SessionWithToken | null> {
    const session = await this.findById(sessionId);
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      return null;
    }

    // Revoke the old session
    session.revokedAt = new Date();
    await session.save();

    // Create a new session with rotated refresh token
    return this.create({
      userId: session.userId.toString(),
      ipAddress,
      userAgent,
      deviceId: session.deviceId,
    });
  }

  async revoke(sessionId: string): Promise<boolean> {
    const session = await this.findById(sessionId);
    if (!session) {
      return false;
    }

    session.revokedAt = new Date();
    await session.save();

    return true;
  }

  async revokeByRefreshToken(refreshToken: string): Promise<boolean> {
    const session = await this.findByRefreshToken(refreshToken);
    if (!session) {
      return false;
    }

    session.revokedAt = new Date();
    await session.save();

    return true;
  }

  async revokeAllForUser(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) {
      return 0;
    }

    const result = await Session.updateMany(
      {
        userId: new Types.ObjectId(userId),
        revokedAt: { $exists: false },
      },
      {
        $set: { revokedAt: new Date() },
      }
    );

    return result.modifiedCount;
  }

  async revokeAllForUserExcept(userId: string, sessionId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(sessionId)) {
      return 0;
    }

    const result = await Session.updateMany(
      {
        userId: new Types.ObjectId(userId),
        _id: { $ne: new Types.ObjectId(sessionId) },
        revokedAt: { $exists: false },
      },
      {
        $set: { revokedAt: new Date() },
      }
    );

    return result.modifiedCount;
  }

  async cleanupExpired(): Promise<number> {
    const result = await Session.deleteMany({
      expiresAt: { $lt: new Date() },
    });

    return result.deletedCount;
  }
}

export const sessionService = new SessionService();
