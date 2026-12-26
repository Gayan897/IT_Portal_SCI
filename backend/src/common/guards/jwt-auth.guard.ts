import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { IS_PUBLIC_KEY } from '../decorators';
import { FirebaseService } from '../../firebase/firebase.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  // Access tokens are already verified by JWT. Cache the active-account lookup
  // briefly so polling/API requests do not cost one Firestore read per call.
  private readonly userActiveCache = new Map<string, { active: boolean; at: number }>();
  private readonly USER_ACTIVE_CACHE_TTL_MS = 2 * 60_000;

  constructor(
    private reflector: Reflector,
    private jwtService: JwtService,
    private configService: ConfigService,
    private firebaseService: FirebaseService,
  ) {}

  private async isUserActive(userId: string): Promise<boolean> {
    const cached = this.userActiveCache.get(userId);
    if (cached && Date.now() - cached.at < this.USER_ACTIVE_CACHE_TTL_MS) {
      return cached.active;
    }
    try {
      const userDoc = await this.firebaseService.doc('users', userId).get();
      const active = Boolean(userDoc.exists && userDoc.data()?.isActive);
      this.userActiveCache.set(userId, { active, at: Date.now() });
      if (this.userActiveCache.size > 2000) {
        const oldestKey = this.userActiveCache.keys().next().value;
        if (oldestKey) this.userActiveCache.delete(oldestKey);
      }
      return active;
    } catch (err) {
      // During transient Firestore/quota failures keep already-verified sessions alive.
      if (cached) return cached.active;
      throw err;
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('Access token required');
    }

    try {
      const payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('jwt.secret'),
      });

      if (!(await this.isUserActive(payload.sub))) {
        throw new UnauthorizedException('Account is deactivated');
      }

      request.user = payload;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid or expired access token');
    }

    return true;
  }

  private extractTokenFromHeader(request: any): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}

