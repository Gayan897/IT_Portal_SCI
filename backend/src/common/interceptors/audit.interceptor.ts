import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { FirebaseService } from '../../firebase/firebase.service';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(private firebaseService: FirebaseService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const method = request.method;

    // Only audit mutating operations
    if (['GET', 'OPTIONS', 'HEAD'].includes(method)) {
      return next.handle();
    }

    // Skip high-frequency telemetry/heartbeat and notification read-state writes.
    // Auditing these created a new Firestore document every few seconds.
    const auditUrl = String(request.originalUrl || request.url || '').split('?')[0];
    const skipAuditPatterns = [
      '/rmm/session-checkin',
      '/rmm/session-offline',
      '/rmm/report-error',
      '/rmm/agent/',
      '/notifications',
      '/auth/logout',
      '/auth/refresh',
    ];
    if (skipAuditPatterns.some((pattern) => auditUrl.includes(pattern))) {
      return next.handle();
    }

    const user = request.user;
    const startTime = Date.now();

    return next.handle().pipe(
      tap(async (responseData) => {
        try {
          const auditEntry = {
            action: `${method} ${request.route?.path || request.url}`,
            entityType: this.extractEntityType(request.url),
            entityId: request.params?.id || null,
            performedById: user?.sub || 'anonymous',
            performedByName: user?.displayName || 'anonymous',
            performedByRole: user?.role || 'unknown',
            changes: method === 'DELETE' ? null : this.sanitizeBody(request.body),
            ipAddress: request.ip || request.connection?.remoteAddress,
            userAgent: request.headers['user-agent'] || '',
            duration: Date.now() - startTime,
            createdAt: new Date().toISOString(),
          };

          await this.firebaseService
            .collection('audit_logs')
            .add(auditEntry);
        } catch (error) {
          this.logger.error('Failed to write audit log', error);
        }
      }),
    );
  }

  private extractEntityType(url: string): string {
    const parts = url.replace(/^\/api\//, '').split('/');
    return parts[0] || 'unknown';
  }

  private sanitizeBody(body: any): any {
    if (!body) return null;
    const sanitized = { ...body };
    // Remove sensitive fields
    delete sanitized.password;
    delete sanitized.currentPassword;
    delete sanitized.newPassword;
    delete sanitized.refreshToken;
    return sanitized;
  }
}

