import { Controller, Get, Patch, Post, Body, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { MailService } from '../mail/mail.service';
import { Roles, CurrentUser } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(
    private settingsService: SettingsService,
    private mailService: MailService,
  ) {}

  @Get()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Get enterprise platform settings' })
  getSettings() {
    return this.settingsService.getSettings();
  }

  @Patch()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update enterprise platform settings' })
  updateSettings(@Body() body: any, @CurrentUser() user: any) {
    const actor = user?.displayName || user?.email || 'IT Administrator';
    return this.settingsService.updateSettings(body, actor);
  }

  @Post('test-email')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Send a live SMTP test email' })
  sendTestEmail(@Body() body: { toEmail: string }) {
    const toEmail = String(body?.toEmail || '').trim();
    if (!toEmail) {
      throw new BadRequestException('Recipient email address is required.');
    }
    return this.mailService.sendTestEmail(toEmail);
  }
}
