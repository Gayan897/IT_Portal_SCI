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
  @ApiOperation({ summary: 'Check if current user is authorized for HR Onboarding workflow and get role' })
  async checkAccess(@CurrentUser() currentUser: any) {
    const hrRole = await this.hrOnboardingService.getUserHrRole(currentUser);
    return {
      authorized: hrRole !== 'NONE',
      hrRole,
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
  @ApiOperation({ summary: 'List all HR onboarding admissions (HR Enterers, Certifiers, HOD HR & IT Admins)' })
  async list(@CurrentUser() currentUser: any) {
    return this.hrOnboardingService.listSubmissions(currentUser);
  }

  @Post()
  @ApiOperation({ summary: 'Enter and submit a new member for HR certification (Enterer role)' })
  async create(@Body() body: any, @CurrentUser() currentUser: any) {
    return this.hrOnboardingService.createSubmission(body, currentUser);
  }

  @Post(':id/certify')
  @ApiOperation({ summary: 'Certify an HR onboarding submission and forward to HOD HR (Certifier role)' })
  async certify(
    @Param('id') id: string,
    @Body() body: { certifyNotes?: string },
    @CurrentUser() currentUser: any,
  ) {
    return this.hrOnboardingService.certifySubmission(id, currentUser, body?.certifyNotes);
  }

  @Post(':id/authorize')
  @ApiOperation({ summary: 'Authorize a certified HR onboarding submission and forward to IT Admin (HOD HR)' })
  async authorize(
    @Param('id') id: string,
    @Body() body: { authorizeNotes?: string },
    @CurrentUser() currentUser: any,
  ) {
    return this.hrOnboardingService.authorizeSubmission(id, currentUser, body?.authorizeNotes);
  }

  @Post(':id/admit')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Review and admit an authorized member into Corporate Staff Directory (IT Admin)' })
  async admit(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() currentUser: any,
  ) {
    return this.hrOnboardingService.admitSubmission(id, currentUser, body);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Return or reject an HR onboarding submission at the active review stage' })
  async reject(
    @Param('id') id: string,
    @Body() body: { reviewNotes?: string },
    @CurrentUser() currentUser: any,
  ) {
    return this.hrOnboardingService.rejectSubmission(id, currentUser, body?.reviewNotes);
  }
}
