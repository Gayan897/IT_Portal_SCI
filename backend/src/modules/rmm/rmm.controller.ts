import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUser, Public, Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';
import { RmmService } from './rmm.service';

@ApiTags('rmm')
@Controller('rmm')
export class RmmController {
  constructor(private readonly rmmService: RmmService) {}

  @Get('overview')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Get RMM dashboard overview, devices, alerts, and recent commands' })
  getOverview(@CurrentUser() user: any) {
    return this.rmmService.getOverview(user?.role);
  }

  @Get('devices')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'List monitored endpoints and network devices' })
  listDevices() {
    return this.rmmService.listDevices();
  }

  @Post('devices')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Register a monitored device, server, or HTTP/TCP service probe' })
  createDevice(@Body() body: any) {
    return this.rmmService.createDevice(body);
  }

  @Patch('devices/:id')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Update monitored device properties' })
  updateDevice(@Param('id') id: string, @Body() body: any) {
    return this.rmmService.updateDevice(id, body);
  }

  @Delete('devices/:id')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Remove a monitored device' })
  deleteDevice(@Param('id') id: string) {
    return this.rmmService.deleteDevice(id);
  }

  @Post('devices/:id/probe')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Run an immediate connectivity / health probe on a device' })
  probeDevice(@Param('id') id: string) {
    return this.rmmService.probeDevice(id);
  }

  @Post('probe-all')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Run health checks across all monitored devices and probes' })
  probeAll() {
    return this.rmmService.probeAll();
  }

  @Get('devices/:id/commands')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Get queued and executed remote commands for a device' })
  listCommands(@Param('id') id: string) {
    return this.rmmService.listDeviceCommands(id);
  }

  @Post('devices/:id/commands')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Queue a remote command for the endpoint agent to run on next check-in' })
  queueCommand(
    @Param('id') id: string,
    @Body() body: { command: string; presetName?: string },
    @CurrentUser() user: any,
  ) {
    return this.rmmService.queueCommand(id, body, user);
  }

  @Post('devices/:id/sync-asset')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Sync or link a monitored device with the IT Assets Inventory' })
  syncAsset(@Param('id') id: string) {
    return this.rmmService.syncDeviceToAsset(id);
  }

  @Get('alerts')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'List RMM threshold and offline alerts' })
  listAlerts() {
    return this.rmmService.listAlerts();
  }

  @Patch('alerts/:id/acknowledge')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Acknowledge an RMM alert' })
  acknowledgeAlert(@Param('id') id: string, @CurrentUser() user: any) {
    return this.rmmService.acknowledgeAlert(id, user);
  }

  @Patch('alerts/:id/resolve')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Resolve an RMM alert' })
  resolveAlert(@Param('id') id: string, @CurrentUser() user: any) {
    return this.rmmService.resolveAlert(id, user);
  }

  @Post('alerts/:id/create-ticket')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Convert an RMM alert into a Help Desk Ticket' })
  createTicketFromAlert(@Param('id') id: string, @CurrentUser() user: any) {
    return this.rmmService.createTicketFromAlert(id, user);
  }

  @Get('settings')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Get RMM monitoring thresholds and enrollment key' })
  getSettings() {
    return this.rmmService.getSettings();
  }

  @Patch('settings')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update RMM thresholds and auto-ticket behavior' })
  updateSettings(@Body() body: any) {
    return this.rmmService.updateSettings(body);
  }

  @Post('settings/regenerate-key')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Regenerate RMM agent enrollment key' })
  regenerateKey() {
    return this.rmmService.regenerateEnrollmentKey();
  }

  @Get('agent-script')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Generate ready-to-run Windows, LAN Scanner, and Linux/macOS RMM scripts' })
  getAgentScripts(@Req() req: Request) {
    const proto =
      (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() ||
      req.protocol ||
      'https';
    const host = req.get('host') || 'localhost:3000';
    return this.rmmService.getAgentScripts(`${proto}://${host}`);
  }

  @Public()
  @Post('agent/checkin')
  @ApiOperation({ summary: 'Public endpoint for installed RMM agents to push telemetry & pull commands' })
  async agentCheckin(
    @Headers('x-rmm-key') key: string,
    @Body() body: any,
  ) {
    await this.rmmService.validateAgentKey(key);
    return this.rmmService.handleAgentCheckin(body);
  }

  @Public()
  @Post('agent/network-scan')
  @ApiOperation({ summary: 'Public endpoint for LAN scanner collector to push subnet discovery results' })
  async networkScan(
    @Headers('x-rmm-key') key: string,
    @Body() body: any,
  ) {
    await this.rmmService.validateAgentKey(key);
    return this.rmmService.handleNetworkScan(body);
  }
}
