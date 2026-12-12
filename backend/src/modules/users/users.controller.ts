import {
  Controller, Get, Post, Patch, Delete, Param, Body, Query, Req, BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { UsersService } from './users.service';
import { Roles, CurrentUser } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

function resolveLoginUrl(req: Request): string | undefined {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('host');
  return host ? `${proto}://${host}/login` : undefined;
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Post('hod')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Register a new Head of Department (HOD)' })
  async registerHod(@Body() body: any, @Req() req: Request) {
    return this.usersService.registerHod({ ...body, portalUrl: body?.portalUrl || resolveLoginUrl(req) });
  }

  @Post('provision')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Provision a user account and dispatch login credentials to working email' })
  async provisionUser(@Body() body: any, @Req() req: Request) {
    return this.usersService.provisionUser({ ...body, portalUrl: body?.portalUrl || resolveLoginUrl(req) });
  }

  @Post(':id/dispatch-credentials')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Re-send / reset user credentials and dispatch to working email' })
  async dispatchCredentials(@Param('id') id: string, @Body() body: { password?: string }, @Req() req: Request) {
    return this.usersService.dispatchCredentials(id, body?.password, resolveLoginUrl(req));
  }

  @Get('hods')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'List all registered Department Heads' })
  async getHods() {
    return this.usersService.findAllHods();
  }

  @Get('hod-assignments')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'List company & department-wise HOD assignments and overrides' })
  async getHodAssignments() {
    return this.usersService.getHodAssignments();
  }

  @Post('hod-assignments')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Assign, change, or create company/department HOD record' })
  async upsertHodAssignment(@Body() body: any) {
    return this.usersService.upsertHodAssignment(body);
  }

  @Patch('hod-assignments/:id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update or change a company/department HOD assignment' })
  async updateHodAssignment(@Param('id') id: string, @Body() body: any) {
    return this.usersService.upsertHodAssignment({ ...body, id });
  }

  @Delete('hod-assignments/:id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Remove HOD from a department or delete custom department HOD entry' })
  async removeHodAssignment(
    @Param('id') id: string,
    @Query('company') company?: string,
    @Query('departmentName') departmentName?: string,
    @Query('linkedUserId') linkedUserId?: string,
    @Query('removeDepartment') removeDepartment?: string,
    @Query('deleteUserAccount') deleteUserAccount?: string,
  ) {
    return this.usersService.removeHodAssignment(id, {
      company,
      departmentName,
      linkedUserId,
      removeDepartment: removeDepartment === 'true',
      deleteUserAccount: deleteUserAccount === 'true',
    });
  }

  @Get('me/profile')
  @ApiOperation({ summary: 'Get authenticated user full profile and directory details' })
  async getMyProfile(@CurrentUser() currentUser: any) {
    const user = await this.usersService.findById(currentUser.sub);
    if (!user) return null;
    const { passwordHash, ...safeUser } = user;
    const overrides: any[] = await this.usersService.getDirectoryOverrides();
    const emailLower = String(safeUser.email || '').toLowerCase();
    const matchedOverride = overrides.find(
      (o) =>
        !o?.deleted &&
        ((o.linkedUserId && o.linkedUserId === safeUser.id) ||
          (o.email && emailLower && o.email.toLowerCase() === emailLower)),
    );
    return {
      user: safeUser,
      directoryOverride: matchedOverride || null,
    };
  }

  @Get('my-hod')
  @ApiOperation({ summary: 'Get the Head of Department for the currently authenticated user' })
  async getMyHod(@CurrentUser() currentUser: any) {
    return this.usersService.findMyHod(currentUser.sub);
  }

  @Get('email-dispatches')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'List recent company email credential dispatches' })
  async getEmailDispatches() {
    return this.usersService.getEmailDispatches();
  }

  @Get('test-smtp')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Test SMTP server connection and authentication' })
  async testSmtp() {
    return this.usersService.testSmtp();
  }

  @Get('directory-overrides')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'List Corporate Staff Directory custom/edited/deleted entries' })
  async getDirectoryOverrides() {
    return this.usersService.getDirectoryOverrides();
  }

  @Post('directory')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Add a new employee to Corporate Staff Directory' })
  async createDirectoryEmployee(@Body() body: any) {
    return this.usersService.createDirectoryEmployee(body);
  }

  @Patch('directory/:id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update an employee in Corporate Staff Directory' })
  async updateDirectoryEmployee(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() currentUser: any,
  ) {
    return this.usersService.updateDirectoryEmployee(id, body, currentUser?.sub);
  }

  @Delete('directory/:id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Delete an employee from Corporate Staff Directory' })
  async deleteDirectoryEmployee(
    @Param('id') id: string,
    @Query('linkedUserId') linkedUserId?: string,
    @Query('name') name?: string,
    @CurrentUser() currentUser?: any,
  ) {
    return this.usersService.deleteDirectoryEmployee(id, {
      linkedUserId,
      name,
      currentUserId: currentUser?.sub,
    });
  }

  @Get()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'List all users' })
  async findAll(
    @Query('role') role?: Role,
    @Query('departmentId') departmentId?: string,
    @Query('isActive') isActive?: boolean,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.usersService.findAll({ role, departmentId, isActive, page, limit });
  }

  @Get('agents')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'List support agents' })
  async findAgents(@Query('supportGroupId') supportGroupId?: string) {
    return this.usersService.findSupportAgents(supportGroupId);
  }

  @Get('agents/workload')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Get agent workload' })
  async getWorkload() {
    return this.usersService.getAgentWorkload();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user by ID' })
  async findOne(@Param('id') id: string, @CurrentUser() currentUser: any) {
    // Users can view their own profile, admins/managers can view anyone
    const targetId =
      currentUser.sub !== id &&
      ![Role.SYSTEM_ADMIN, Role.IT_MANAGER].includes(currentUser.role)
        ? currentUser.sub
        : id;
    const user = await this.usersService.findById(targetId);
    if (!user) return null;
    const { passwordHash, ...safeUser } = user;
    return safeUser;
  }

  @Patch(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update user' })
  async update(
    @Param('id') id: string,
    @Body() updateData: any,
    @CurrentUser() currentUser: any,
  ) {
    if (currentUser?.sub === id && updateData?.isActive === false) {
      throw new BadRequestException('You cannot deactivate your own currently active account.');
    }
    return this.usersService.update(id, updateData);
  }

  @Patch(':id/deactivate')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Deactivate user' })
  async deactivate(@Param('id') id: string, @CurrentUser() currentUser: any) {
    if (currentUser?.sub === id) {
      throw new BadRequestException('You cannot deactivate your own currently active account.');
    }
    return this.usersService.deactivate(id);
  }

  @Patch(':id/activate')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Activate user' })
  async activate(@Param('id') id: string) {
    return this.usersService.activate(id);
  }

  @Delete(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Delete user account' })
  async remove(@Param('id') id: string, @CurrentUser() currentUser: any) {
    if (currentUser?.sub === id) {
      throw new BadRequestException('You cannot delete your own currently active account.');
    }
    return this.usersService.deleteUser(id);
  }
}

