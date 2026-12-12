import {
  Controller, Get, Post, Patch, Delete, Param, Body, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AssetsService } from './assets.service';
import { Roles, CurrentUser } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('assets')
@ApiBearerAuth()
@Controller('assets')
export class AssetsController {
  constructor(private assetsService: AssetsService) {}

  @Post()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Register a new IT asset' })
  create(@Body() body: any) {
    return this.assetsService.create(body);
  }

  @Post('bulk-create')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Register and assign multiple IT assets at once' })
  bulkCreate(@Body() body: { assignee?: any; items: any[] }) {
    return this.assetsService.bulkCreate(body);
  }

  @Post('bulk-assign')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Assign multiple existing IT assets to one employee or HOD' })
  bulkAssign(
    @Body()
    body: {
      assetIds: string[];
      userId?: string;
      userName: string;
      userEmail?: string;
      company?: string;
      departmentId?: string;
      departmentName?: string;
      designation?: string;
    },
  ) {
    return this.assetsService.bulkAssign(body);
  }

  @Get()
  @ApiOperation({ summary: 'List IT assets with role-based visibility' })
  findAll(
    @Query('type') type?: string,
    @Query('status') status?: string,
    @Query('company') company?: string,
    @Query('allocationStatus') allocationStatus?: string,
    @Query('department') department?: string,
    @CurrentUser() user?: any,
  ) {
    return this.assetsService.findAll(type, status, user, company, allocationStatus, department);
  }

  @Post('seed-inventory')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Seed or re-sync IT assets inventory' })
  seedInventory() {
    return this.assetsService.seedInventory();
  }

  @Post('unassign-all')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Unassign all existing IT assets from users' })
  unassignAll() {
    return this.assetsService.unassignAll();
  }

  @Post('clear-all')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Remove all IT assets from inventory' })
  clearAll() {
    return this.assetsService.clearAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get IT asset details' })
  findOne(@Param('id') id: string) {
    return this.assetsService.findById(id);
  }

  @Patch(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update IT asset' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.assetsService.update(id, body);
  }

  @Delete(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Delete IT asset' })
  remove(@Param('id') id: string) {
    return this.assetsService.remove(id);
  }

  @Post(':id/assign')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Assign asset to an employee' })
  assign(
    @Param('id') id: string,
    @Body()
    body: {
      userId: string;
      userName: string;
      userEmail?: string;
      company?: string;
      departmentId?: string;
      departmentName?: string;
      designation?: string;
    },
  ) {
    return this.assetsService.assign(id, body);
  }

  @Post(':id/unassign')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Unassign / Return asset to IT Pool' })
  unassign(@Param('id') id: string) {
    return this.assetsService.unassign(id);
  }

  @Post(':id/maintenance')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Record maintenance activity' })
  recordMaintenance(
    @Param('id') id: string,
    @Body() body: { description: string; cost?: number; performedBy: string },
  ) {
    return this.assetsService.addMaintenanceRecord(id, body);
  }
}
