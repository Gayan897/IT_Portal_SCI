import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Public } from '../../common/decorators';
import { FirebaseService } from '../../firebase/firebase.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly firebaseService: FirebaseService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health check endpoint' })
  check() {
    return {
      status: 'ok',
      service: 'itsm-platform-backend',
      firebaseConfigured: this.firebaseService.isConfigured,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: '1.0.0',
    };
  }
}

