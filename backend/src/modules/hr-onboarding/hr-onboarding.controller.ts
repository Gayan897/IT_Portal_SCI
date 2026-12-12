import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';
import { HrOnboardingService } from './hr-onboarding.service';

@ApiTags('hr-onboarding')
@ApiBearerAuth()
@Controller('hr-onboarding')
export class HrOnboardingController {
  constructor(private readonly hrOnboardingService: HrOnboardingService) {}

  @Get('access')
  @ApiOperation({ summary: 'Check if current user is authorized for HR Onboarding portal' })
  async checkAccess(@CurrentUser() currentUser: any) {
    return {
      authorized: await this.hrOnboardingService.isAuthorizedUser(currentUser),
    };
  }

  @Get('check-duplicate')
  @ApiOperation({ summary: 'Check if an employee is already submitted or admitted' })
  async checkDuplicate(
    @CurrentUser() currentUser: any,
    @Query('name') name?: string,
    @Query('nic') nic?: string,
    @Query('epfNo') epfNo?: string,
    @Query('email') email?: string,
    @Query('company') company?: string,
  ) {
    await this.hrOnboardingService.assertAuthorizedUser(currentUser);
    return this.hrOnboardingService.checkDuplicate({
      name,
      nic,
      epfNo,
      email,
      company,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List all HR onboarding admissions (HR team & Admins)' })
  async list(@CurrentUser() currentUser: any) {
    return this.hrOnboardingService.listSubmissions(currentUser);
  }

  @Post()
  @ApiOperation({ summary: 'Submit a new member for onboarding review (duplicate-protected)' })
  async create(@Body() body: any, @CurrentUser() currentUser: any) {
    return this.hrOnboardingService.createSubmission(body, currentUser);
  }

  @Post(':id/admit')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Review and admit a new member into Corporate Staff Directory' })
  async admit(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() currentUser: any,
  ) {
    return this.hrOnboardingService.admitSubmission(id, currentUser, body);
  }

  @Post(':id/reject')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Return or reject an HR onboarding submission' })
  async reject(
    @Param('id') id: string,
    @Body() body: { reviewNotes?: string },
    @CurrentUser() currentUser: any,
  ) {
    return this.hrOnboardingService.rejectSubmission(id, currentUser, body?.reviewNotes);
  }
}
