import { Controller, Get, Post, Patch, Param, Body } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SlaService } from './sla.service';
import { Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('sla')
@ApiBearerAuth()
@Controller('sla')
export class SlaController {
  constructor(private slaService: SlaService) {}

  @Get('compliance')
  @ApiOperation({ summary: 'Get SLA compliance statistics' })
  getCompliance() {
    return this.slaService.getComplianceStats();
  }

  @Get('policies')
  @ApiOperation({ summary: 'Get all SLA policies' })
  getPolicies() {
    return this.slaService.getAllPolicies();
  }

  @Post('policies/init-defaults')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Initialize default P1-P4 SLA policies' })
  initDefaults() {
    return this.slaService.initDefaultPolicies();
  }

  @Post('policies')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Create an SLA policy' })
  createPolicy(@Body() policyData: any) {
    return this.slaService.createPolicy(policyData);
  }

  @Patch('policies/:id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update an SLA policy' })
  updatePolicy(@Param('id') id: string, @Body() updates: any) {
    return this.slaService.updatePolicy(id, updates);
  }

  @Get('ticket/:ticketId')
  @ApiOperation({ summary: 'Get SLA record for a ticket' })
  getTicketSla(@Param('ticketId') ticketId: string) {
    return this.slaService.getTicketSla(ticketId);
  }
}

