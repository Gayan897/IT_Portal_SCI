import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';
import { FirebaseService } from '../../firebase/firebase.service';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { Role } from '../../common/interfaces/types';
import Redis from 'ioredis';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private redis: Redis;
  private isRedisConnected = false;
  private memoryTokenStore = new Map<string, string>();

  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
    private firebaseService: FirebaseService,
    private usersService: UsersService,
  ) {
    const redisHost = this.configService.get<string>('redis.host', 'localhost');
    const redisPort = this.configService.get<number>('redis.port', 6379);
    const redisPassword = this.configService.get<string>('redis.password');
    this.redis = new Redis({
      host: redisHost,
      port: redisPort,
      password: redisPassword || undefined,
      lazyConnect: true,
      retryStrategy: () => null, // Don't infinite retry if Redis is not installed
    });

    this.redis.on('connect', () => {
      this.isRedisConnected = true;
      this.logger.log('Connected to Redis');
    });

    this.redis.on('error', (err) => {
      this.isRedisConnected = false;
    });

    this.redis.connect().catch(() => {
      this.isRedisConnected = false;
      this.logger.warn('Redis offline. Running in-memory token cache fallback.');
    });
  }

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    // Find user by email
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Account is deactivated');
    }

    // Check account lockout
    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      throw new UnauthorizedException(
        'Account is locked. Please try again later.',
      );
    }

    // Verify password
    const isPasswordValid = await argon2.verify(user.passwordHash, password);
    if (!isPasswordValid) {
      // Increment failed attempts
      const failedAttempts = (user.failedLoginAttempts || 0) + 1;
      const updates: any = { failedLoginAttempts: failedAttempts };

      if (failedAttempts >= 5) {
        // Lock for 30 minutes
        updates.lockedUntil = new Date(
          Date.now() + 30 * 60 * 1000,
        ).toISOString();
        this.logger.warn(`Account locked for user ${email} after ${failedAttempts} failed attempts`);
      }

      await this.firebaseService.doc('users', user.id).update(updates);
      throw new UnauthorizedException('Invalid email or password');
    }

    // Reset failed attempts on successful login
    await this.firebaseService.doc('users', user.id).update({
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLogin: new Date().toISOString(),
    });

    // Generate tokens
    const tokens = await this.generateTokens(user);

    // Log login history
    await this.firebaseService.collection('login_history').add({
      userId: user.id,
      email: user.email,
      loginAt: new Date().toISOString(),
      ipAddress: loginDto.ipAddress || 'unknown',
      userAgent: loginDto.userAgent || 'unknown',
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        displayName: user.displayName,
        role: user.role,
        company: user.company || '',
        departmentName: user.departmentName || '',
        departmentId: user.departmentId,
        hodName: user.hodName || '',
        avatar: user.avatar,
      },
      ...tokens,
    };
  }

  async register(registerDto: RegisterDto) {
    throw new ForbiddenException(
      'Public account registration has been disabled. All user accounts must be provisioned by the IT Administrator, and login credentials will be dispatched directly to your official working email.',
    );
  }

  async refreshToken(refreshToken: string) {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
      });

      // Check if refresh token is in Redis (valid)
      const storedToken = await this.getToken(`refresh_token:${payload.sub}`);
      if (storedToken !== refreshToken) {
        // Token reuse detected - invalidate all tokens for this user
        await this.delToken(`refresh_token:${payload.sub}`);
        throw new UnauthorizedException('Token reuse detected. Please login again.');
      }

      const user = await this.usersService.findById(payload.sub);
      if (!user || !user.isActive) {
        throw new UnauthorizedException('User not found or deactivated');
      }

      // Rotate refresh token
      const tokens = await this.generateTokens(user);
      return tokens;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async logout(userId: string) {
    await this.delToken(`refresh_token:${userId}`);
    return { message: 'Logged out successfully' };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const isValid = await argon2.verify(user.passwordHash, currentPassword);
    if (!isValid) {
      throw new BadRequestException('Current password is incorrect');
    }

    const newHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    await this.firebaseService.doc('users', userId).update({
      passwordHash: newHash,
      updatedAt: new Date().toISOString(),
    });

    // Invalidate refresh token to force re-login
    await this.delToken(`refresh_token:${userId}`);

    return { message: 'Password changed successfully' };
  }

  private async setToken(key: string, value: string) {
    if (this.isRedisConnected) {
      try {
        await this.redis.set(key, value, 'EX', 7 * 24 * 60 * 60);
        return;
      } catch {}
    }
    this.memoryTokenStore.set(key, value);
  }

  private async getToken(key: string): Promise<string | null> {
    if (this.isRedisConnected) {
      try {
        return await this.redis.get(key);
      } catch {}
    }
    return this.memoryTokenStore.get(key) || null;
  }

  private async delToken(key: string) {
    if (this.isRedisConnected) {
      try {
        await this.redis.del(key);
      } catch {}
    }
    this.memoryTokenStore.delete(key);
  }

  async getItManagerRegistrationStatus() {
    const existingManagersSnap = await this.firebaseService
      .collection('users')
      .where('role', '==', Role.IT_MANAGER)
      .where('isActive', '==', true)
      .get();

    const hasItManager = !existingManagersSnap.empty;
    let managerEmail: string | null = null;
    let managerName: string | null = null;

    if (hasItManager) {
      const data = existingManagersSnap.docs[0].data();
      managerEmail = data.email;
      managerName = data.displayName || `${data.firstName} ${data.lastName}`;
    }

    return {
      hasItManager,
      managerEmail,
      managerName,
      maxAllowed: 1,
    };
  }

  async getItAssistantRegistrationStatus() {
    const existingAssistantSnap = await this.firebaseService
      .collection('users')
      .where('role', '==', Role.IT_ASSISTANT)
      .where('isActive', '==', true)
      .get();

    const hasItAssistant = !existingAssistantSnap.empty;
    let assistantEmail: string | null = null;
    let assistantName: string | null = null;

    if (hasItAssistant) {
      const data = existingAssistantSnap.docs[0].data();
      assistantEmail = data.email;
      assistantName = data.displayName || `${data.firstName} ${data.lastName}`;
    }

    return {
      hasItAssistant,
      assistantEmail,
      assistantName,
      maxAllowed: 1,
    };
  }

  async getRegistrationStatus() {
    const [managerStatus, assistantStatus] = await Promise.all([
      this.getItManagerRegistrationStatus(),
      this.getItAssistantRegistrationStatus(),
    ]);

    return {
      itManager: managerStatus,
      itAssistant: assistantStatus,
    };
  }

  private async generateTokens(user: any) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      displayName: user.displayName,
      departmentId: user.departmentId,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('jwt.secret'),
        expiresIn: this.configService.get<string>('jwt.expiration', '15m'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
        expiresIn: this.configService.get<string>('jwt.refreshExpiration', '7d'),
      }),
    ]);

    // Store refresh token with TTL
    await this.setToken(`refresh_token:${user.id}`, refreshToken);

    return { accessToken, refreshToken };
  }
}

