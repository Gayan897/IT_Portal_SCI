import {
  Controller, Get, Post, Patch, Param, Body, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ChangesService } from './changes.service';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role, ChangeStatus } from '../../common/interfaces/types';

@ApiTags('changes')
@ApiBearerAuth()
@Controller('changes')
export class ChangesController {
  constructor(private changesService: ChangesService) {}

  @Post()
  @ApiOperation({ summary: 'Submit a change request (RFC)' })
  create(@Body() body: any, @CurrentUser() user: any) {
    return this.changesService.create(body, user);
  }

  @Get()
  @ApiOperation({ summary: 'List all change requests' })
  findAll(@Query('status') status?: string) {
    return this.changesService.findAll(status);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get change request details' })
  findOne(@Param('id') id: string) {
    return this.changesService.findById(id);
  }

  @Post(':id/approve')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Approve change request (CAB / Manager)' })
  approve(
    @Param('id') id: string,
    @Body('comments') comments: string,
    @CurrentUser() user: any,
  ) {
    return this.changesService.approve(id, user, comments);
  }

  @Post(':id/reject')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Reject change request' })
  reject(
    @Param('id') id: string,
    @Body('comments') comments: string,
    @CurrentUser() user: any,
  ) {
    return this.changesService.reject(id, user, comments);
  }

  @Patch(':id/status')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update change implementation status' })
  updateStatus(@Param('id') id: string, @Body('status') status: ChangeStatus) {
    return this.changesService.updateStatus(id, status);
  }
}

