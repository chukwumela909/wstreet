import { Types } from 'mongoose';
import { User, IUserDocument, UserRole, KycStatus, IProvider } from './user.model';
import { hashPassword } from '../../utils/password';
import { hashToken, generateEmailVerificationToken } from '../../utils/crypto';
import { config } from '../../config';

export interface CreateUserInput {
  email: string;
  password?: string;
  role?: UserRole;
  provider?: IProvider;
}

export interface UpdateUserInput {
  email?: string;
  role?: UserRole;
  kycStatus?: KycStatus;
  emailVerified?: boolean;
}

class UserService {
  async findById(id: string): Promise<IUserDocument | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    return User.findById(id);
  }

  async findByEmail(email: string): Promise<IUserDocument | null> {
    return User.findOne({ email: email.toLowerCase() });
  }

  async findByEmailWithSecrets(email: string): Promise<IUserDocument | null> {
    return User.findOne({ email: email.toLowerCase() })
      .select('+passwordHash +emailVerificationToken +emailVerificationExpires');
  }

  async findByProvider(
    provider: string,
    providerUserId: string
  ): Promise<IUserDocument | null> {
    return User.findOne({
      'providers.provider': provider,
      'providers.providerUserId': providerUserId,
    });
  }

  async findByVerificationToken(token: string): Promise<IUserDocument | null> {
    const hashedToken = hashToken(token);
    return User.findOne({
      emailVerificationToken: hashedToken,
      emailVerificationExpires: { $gt: new Date() },
    }).select('+emailVerificationToken +emailVerificationExpires');
  }

  async findByPasswordResetToken(token: string): Promise<IUserDocument | null> {
    const hashedToken = hashToken(token);
    return User.findOne({
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetToken +passwordResetExpires');
  }

  async create(input: CreateUserInput): Promise<{ user: IUserDocument; verificationToken?: string }> {
    const email = input.email.toLowerCase();

    // Check if user already exists
    const existingUser = await this.findByEmail(email);
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    const userData: Partial<IUserDocument> = {
      email,
      role: input.role || 'USER',
      kycStatus: 'none',
      emailVerified: false,
      providers: input.provider ? [input.provider] : [],
    };

    // Hash password if provided
    if (input.password) {
      userData.passwordHash = await hashPassword(input.password);
    }

    // Generate email verification token
    const verificationToken = generateEmailVerificationToken();
    userData.emailVerificationToken = hashToken(verificationToken);
    userData.emailVerificationExpires = new Date(
      Date.now() + config.emailVerification.ttl * 1000
    );

    const user = await User.create(userData);

    return { user, verificationToken };
  }

  async update(id: string, input: UpdateUserInput): Promise<IUserDocument | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }

    return User.findByIdAndUpdate(
      id,
      { $set: input },
      { new: true, runValidators: true }
    );
  }

  async verifyEmail(token: string): Promise<IUserDocument | null> {
    const user = await this.findByVerificationToken(token);
    if (!user) {
      return null;
    }

    user.emailVerified = true;
    user.emailVerificationToken = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();

    return user;
  }

  async generateNewVerificationToken(userId: string): Promise<string | null> {
    const user = await User.findById(userId);
    if (!user) {
      return null;
    }

    const verificationToken = generateEmailVerificationToken();
    user.emailVerificationToken = hashToken(verificationToken);
    user.emailVerificationExpires = new Date(
      Date.now() + config.emailVerification.ttl * 1000
    );
    await user.save();

    return verificationToken;
  }

  async generatePasswordResetToken(email: string): Promise<string | null> {
    const user = await this.findByEmail(email);
    if (!user) {
      return null;
    }

    const resetToken = generateEmailVerificationToken();
    user.passwordResetToken = hashToken(resetToken);
    user.passwordResetExpires = new Date(Date.now() + 3600000); // 1 hour
    await user.save();

    return resetToken;
  }

  async resetPassword(token: string, newPassword: string): Promise<boolean> {
    const user = await this.findByPasswordResetToken(token);
    if (!user) {
      return false;
    }

    user.passwordHash = await hashPassword(newPassword);
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save();

    return true;
  }

  async updatePassword(userId: string, newPassword: string): Promise<boolean> {
    const user = await User.findById(userId);
    if (!user) {
      return false;
    }

    user.passwordHash = await hashPassword(newPassword);
    await user.save();

    return true;
  }

  async addProvider(userId: string, provider: IProvider): Promise<boolean> {
    const user = await User.findById(userId);
    if (!user) {
      return false;
    }

    // Check if provider already linked
    const existingProvider = user.providers.find(
      (p) => p.provider === provider.provider && p.providerUserId === provider.providerUserId
    );
    if (existingProvider) {
      return true;
    }

    user.providers.push(provider);
    await user.save();

    return true;
  }

  async removeProvider(userId: string, provider: string): Promise<boolean> {
    const user = await User.findById(userId);
    if (!user) {
      return false;
    }

    // Don't allow removing the last authentication method
    const hasPassword = !!user.passwordHash;
    const otherProviders = user.providers.filter((p) => p.provider !== provider);
    
    if (!hasPassword && otherProviders.length === 0) {
      throw new Error('Cannot remove the last authentication method');
    }

    user.providers = otherProviders;
    await user.save();

    return true;
  }
}

export const userService = new UserService();
