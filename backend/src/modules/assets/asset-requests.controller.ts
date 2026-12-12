import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AssetRequestsService } from './asset-requests.service';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('asset-requests')
@ApiBearerAuth()
@Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT, Role.HOD, Role.EMPLOYEE)
@Controller('asset-requests')
export class AssetRequestsController {
  constructor(private assetRequestsService: AssetRequestsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new Asset Request Form' })
  create(@Body() body: any, @CurrentUser() user: any) {
    return this.assetRequestsService.create(body, user);
  }

  @Get()
  @ApiOperation({ summary: 'List all Asset Requests' })
  findAll(
    @CurrentUser() user: any,
    @Query('company') company?: string,
    @Query('status') status?: string,
  ) {
    return this.assetRequestsService.findAll(user, company, status);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get Asset Request by ID' })
  findOne(@Param('id') id: string) {
    return this.assetRequestsService.findById(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update Asset Request details' })
  update(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    return this.assetRequestsService.update(id, body, user);
  }

  @Post(':id/sign/:stage')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT, Role.HOD)
  @ApiOperation({ summary: 'Sign or approve an Asset Request stage' })
  signApproval(
    @Param('id') id: string,
    @Param('stage') stage: 'headOfDepartment' | 'itDepartment' | 'director' | 'requestor',
    @Body() body: { name?: string; signed: boolean; comments?: string },
    @CurrentUser() user: any,
  ) {
    return this.assetRequestsService.signApproval(id, stage, body, user);
  }

  @Post(':id/hand-over')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Mark asset as handed over and register in ITAM inventory' })
  handOver(
    @Param('id') id: string,
    @Body() body: { handedOverDate?: string },
    @CurrentUser() user: any,
  ) {
    return this.assetRequestsService.handOverAndRegisterAssets(id, body, user);
  }

  @Delete(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Delete an Asset Request' })
  remove(@Param('id') id: string) {
    return this.assetRequestsService.delete(id);
  }
}

