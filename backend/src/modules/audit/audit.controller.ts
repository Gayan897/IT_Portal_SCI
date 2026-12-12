import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private auditService: AuditService) {}

  @Get()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'List enterprise security & activity audit logs' })
  findAll(@Query('entityType') entityType?: string, @Query('limit') limit?: number) {
    return this.auditService.findAll(entityType, limit ? Number(limit) : 50);
  }

  @Get('entity/:entityId')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Get audit logs for specific entity ID' })
  getEntityHistory(@Param('entityId') entityId: string) {
    return this.auditService.getEntityHistory(entityId);
  }
}

