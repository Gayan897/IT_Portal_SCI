import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { CurrentUser, Public, Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';
import { CleanupScope, RmmService } from './rmm.service';

@ApiTags('rmm')
@Controller('rmm')
export class RmmController {
  constructor(private readonly rmmService: RmmService) {}

  private resolveOrigin(req: Request): string {
    const proto =
      (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() ||
      req.protocol ||
      'https';
    const host = req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  }

  @Get('overview')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Get RMM dashboard overview, devices, alerts, and pending cleanup authorizations' })
  getOverview(@CurrentUser() user: any, @Query('fresh') fresh?: string) {
    return this.rmmService.getOverview(
      user?.role,
      fresh === '1' || fresh === 'true',
    );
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

  @Post('devices/:id/investigate')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Queue a read-only disk & process investigation on the endpoint' })
  investigateDevice(@Param('id') id: string, @CurrentUser() user: any) {
    return this.rmmService.queueInvestigation(id, user);
  }

  @Post('devices/:id/authorized-cleanup')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({
    summary:
      'Execute an authorized cleanup (IT Manager/Admin) or submit cleanup authorization request (IT Assistant)',
  })
  authorizedCleanup(
    @Param('id') id: string,
    @Body()
    body: {
      scope?: CleanupScope;
      reason?: string;
      alertId?: string;
      ticketId?: string;
    },
    @CurrentUser() user: any,
  ) {
    return this.rmmService.requestOrRunAuthorizedCleanup(id, body, user);
  }

  @Post('commands/:cmdId/authorize')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Authorize a pending remote cleanup command requested by an IT Assistant' })
  authorizeCleanup(@Param('cmdId') cmdId: string, @CurrentUser() user: any) {
    return this.rmmService.authorizeCleanupCommand(cmdId, user);
  }

  @Post('commands/:cmdId/reject')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Decline a pending remote cleanup command request' })
  rejectCleanup(
    @Param('cmdId') cmdId: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: any,
  ) {
    return this.rmmService.rejectCleanupCommand(cmdId, user, body?.reason);
  }

  @Post('devices/:id/sync-asset')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Sync or link a monitored device with the IT Assets Inventory' })
  syncAsset(@Param('id') id: string) {
    return this.rmmService.syncDeviceToAsset(id);
  }

  @Post('devices/:id/clear-errors')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Clear active defect/error flags on a device and resolve related error alerts' })
  clearDeviceErrors(@Param('id') id: string, @CurrentUser() user: any) {
    return this.rmmService.clearDeviceErrors(id, user);
  }

  @Post('session-checkin')
  @ApiBearerAuth()
  @Roles(
    Role.EMPLOYEE,
    Role.HOD,
    Role.IT_ASSISTANT,
    Role.IT_MANAGER,
    Role.SYSTEM_ADMIN,
  )
  @ApiOperation({
    summary:
      'Zero-script RMM enrollment & heartbeat called automatically on successful portal login',
  })
  sessionCheckin(@Req() req: Request, @Body() body: any, @CurrentUser() user: any) {
    const forwarded = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim();
    const clientIp = forwarded || req.ip || '';
    return this.rmmService.handleSessionCheckin(body, user, clientIp);
  }

  @Post('session-offline')
  @ApiBearerAuth()
  @Roles(
    Role.EMPLOYEE,
    Role.HOD,
    Role.IT_ASSISTANT,
    Role.IT_MANAGER,
    Role.SYSTEM_ADMIN,
  )
  @ApiOperation({
    summary:
      'Mark the current user web-session RMM device offline immediately on logout or network disconnect',
  })
  sessionOffline(@Body() body: any, @CurrentUser() user: any) {
    return this.rmmService.handleSessionOffline(body, user);
  }

  @Post('report-error')
  @ApiBearerAuth()
  @Roles(
    Role.EMPLOYEE,
    Role.HOD,
    Role.IT_ASSISTANT,
    Role.IT_MANAGER,
    Role.SYSTEM_ADMIN,
  )
  @ApiOperation({ summary: 'Report an endpoint hardware defect or user error immediately to IT Admin notifications' })
  reportError(
    @Body()
    body: {
      title?: string;
      message?: string;
      category?: string;
      severity?: 'CRITICAL' | 'WARNING';
      hostname?: string;
    },
    @CurrentUser() user: any,
  ) {
    return this.rmmService.reportUserDeviceError(body, user);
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

  @Get('my-agent-installer')
  @ApiBearerAuth()
  @Roles(
    Role.EMPLOYEE,
    Role.HOD,
    Role.IT_ASSISTANT,
    Role.IT_MANAGER,
    Role.SYSTEM_ADMIN,
  )
  @ApiOperation({
    summary:
      'Get pre-configured Windows RMM agent installer download URLs for the logged-in Employee or HOD',
  })
  getMyAgentInstaller(@Req() req: Request, @CurrentUser() user: any) {
    return this.rmmService.getSelfServiceInstaller(this.resolveOrigin(req), user);
  }

  @Get('agent-script')
  @ApiBearerAuth()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Generate persistent installer, one-line GPO deploy, LAN Scanner, and Linux/macOS scripts' })
  getAgentScripts(@Req() req: Request) {
    return this.rmmService.getAgentScripts(this.resolveOrigin(req));
  }

  @Public()
  @Get('agent/download/install-agent.ps1')
  @ApiOperation({ summary: 'Download persistent Windows RMM silent installer script (requires ?key=...)' })
  async downloadWindowsInstaller(
    @Req() req: Request,
    @Res() res: Response,
    @Query('key') key?: string,
    @Headers('x-rmm-key') headerKey?: string,
    @Query('company') company?: string,
    @Query('department') department?: string,
    @Query('ownerRole') ownerRole?: string,
    @Query('assignedToName') assignedToName?: string,
    @Query('assignedToEmail') assignedToEmail?: string,
  ) {
    await this.rmmService.validateAgentKey(key || headerKey);
    const script = await this.rmmService.buildWindowsInstallerScript(this.resolveOrigin(req), {
      company,
      department,
      ownerRole,
      assignedToName,
      assignedToEmail,
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Install-SCI-RMM-Agent.ps1"');
    return res.send(script);
  }

  @Public()
  @Get('agent/download/install-agent.bat')
  @ApiOperation({ summary: 'Download double-click Windows batch launcher for Employee & HOD RMM agent installation (requires ?key=...)' })
  async downloadWindowsBatInstaller(
    @Req() req: Request,
    @Res() res: Response,
    @Query('key') key?: string,
    @Headers('x-rmm-key') headerKey?: string,
    @Query('company') company?: string,
    @Query('department') department?: string,
    @Query('ownerRole') ownerRole?: string,
    @Query('assignedToName') assignedToName?: string,
    @Query('assignedToEmail') assignedToEmail?: string,
  ) {
    await this.rmmService.validateAgentKey(key || headerKey);
    const bat = await this.rmmService.buildWindowsBatInstaller(this.resolveOrigin(req), {
      company,
      department,
      ownerRole,
      assignedToName,
      assignedToEmail,
    });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="Install-SCI-RMM-Agent.bat"');
    return res.send(bat);
  }

  @Public()
  @Get('agent/download/auto-deploy.ps1')
  @ApiOperation({
    summary:
      'Download zero-touch logon auto-deploy script (installs/repairs the RMM agent automatically on first Windows logon; requires ?key=...)',
  })
  async downloadWindowsAutoDeployPs1(
    @Req() req: Request,
    @Res() res: Response,
    @Query('key') key?: string,
    @Headers('x-rmm-key') headerKey?: string,
    @Query('company') company?: string,
    @Query('department') department?: string,
    @Query('ownerRole') ownerRole?: string,
  ) {
    await this.rmmService.validateAgentKey(key || headerKey);
    const script = await this.rmmService.buildWindowsAutoDeployScript(this.resolveOrigin(req), {
      company,
      department,
      ownerRole,
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="SCI-RMM-AutoDeploy.ps1"');
    return res.send(script);
  }

  @Public()
  @Get('agent/download/auto-deploy.cmd')
  @ApiOperation({
    summary:
      'Download zero-touch Windows launcher (.cmd) for Group Policy Startup/Logon Script or Intune (requires ?key=...)',
  })
  async downloadWindowsAutoDeployCmd(
    @Req() req: Request,
    @Res() res: Response,
    @Query('key') key?: string,
    @Headers('x-rmm-key') headerKey?: string,
    @Query('company') company?: string,
    @Query('department') department?: string,
    @Query('ownerRole') ownerRole?: string,
  ) {
    await this.rmmService.validateAgentKey(key || headerKey);
    const cmd = await this.rmmService.buildWindowsAutoDeployCmdScript(this.resolveOrigin(req), {
      company,
      department,
      ownerRole,
    });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="SCI-RMM-AutoDeploy.cmd"');
    return res.send(cmd);
  }

  @Public()
  @Get('agent/download/setup-domain-gpo.ps1')
  @ApiOperation({
    summary:
      'Download one-time Active Directory GPO setup script to auto-deploy the RMM agent to all domain computers (requires ?key=...)',
  })
  async downloadWindowsDomainGpoSetupPs1(
    @Req() req: Request,
    @Res() res: Response,
    @Query('key') key?: string,
    @Headers('x-rmm-key') headerKey?: string,
    @Query('company') company?: string,
    @Query('department') department?: string,
    @Query('ownerRole') ownerRole?: string,
  ) {
    await this.rmmService.validateAgentKey(key || headerKey);
    const script = await this.rmmService.buildWindowsDomainGpoSetupScript(
      this.resolveOrigin(req),
      { company, department, ownerRole },
    );
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Setup-SCI-RMM-DomainGPO.ps1"');
    return res.send(script);
  }

  @Public()
  @Post('agent/checkin')
  @ApiOperation({ summary: 'Public endpoint for installed RMM agents to push telemetry & pull commands' })
  async agentCheckin(@Headers('x-rmm-key') key: string, @Body() body: any) {
    await this.rmmService.validateAgentKey(key);
    return this.rmmService.handleAgentCheckin(body);
  }

  @Public()
  @Post('agent/network-scan')
  @ApiOperation({ summary: 'Public endpoint for LAN scanner collector to push subnet discovery results' })
  async networkScan(@Headers('x-rmm-key') key: string, @Body() body: any) {
    await this.rmmService.validateAgentKey(key);
    return this.rmmService.handleNetworkScan(body);
  }
}
