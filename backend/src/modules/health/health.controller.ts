import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Public } from '../../common/decorators';
import { FirebaseService } from '../../firebase/firebase.service';
import { DatabaseService } from '../../database/database.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly firebaseService: FirebaseService,
    private readonly databaseService: DatabaseService,
  ) {}

  private async safePostgresHealth(): Promise<boolean> {
    if (!this.databaseService.isConfigured) return false;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        this.databaseService.checkHealth(),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), 2000);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health check endpoint' })
  async check() {
    const postgresConfigured = this.databaseService.isConfigured;
    const postgresHealthy = postgresConfigured
      ? await this.safePostgresHealth()
      : false;
    return {
      status: 'ok',
      service: 'itsm-platform-backend',
      firebaseConfigured: this.firebaseService.isConfigured,
      storageBackend: this.firebaseService.backend,
      postgresConfigured,
      postgresHealthy,
      postgresMirrorEnabled: this.firebaseService.isPostgresMirrorEnabled,
      firebaseMirrorEnabled: this.firebaseService.isFirebaseMirrorEnabled,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: '1.0.0',
    };
  }
}
