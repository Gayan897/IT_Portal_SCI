import {
  Controller, Get, Post, Patch, Param, Body,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ServiceRequestsService } from './service-requests.service';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role, ServiceRequestStatus } from '../../common/interfaces/types';

@ApiTags('service-requests')
@ApiBearerAuth()
@Controller('service-requests')
export class ServiceRequestsController {
  constructor(private serviceRequestsService: ServiceRequestsService) {}

  @Get('catalog')
  @ApiOperation({ summary: 'Get available service catalog items' })
  getCatalog() {
    return this.serviceRequestsService.getCatalog();
  }

  @Post('catalog')
  @Roles(Role.SYSTEM_ADMIN)
  @ApiOperation({ summary: 'Create service catalog item (admin only)' })
  createCatalogItem(@Body() body: any) {
    return this.serviceRequestsService.createCatalogItem(body);
  }

  @Post()
  @ApiOperation({ summary: 'Submit a new service request' })
  create(@Body() body: any, @CurrentUser() user: any) {
    return this.serviceRequestsService.createRequest(body, user);
  }

  @Get()
  @ApiOperation({ summary: 'List user / department service requests' })
  findAll(@CurrentUser() user: any) {
    return this.serviceRequestsService.findAll(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get service request by ID' })
  findOne(@Param('id') id: string) {
    return this.serviceRequestsService.findById(id);
  }

  @Post(':id/approve')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Approve service request' })
  approve(@Param('id') id: string, @CurrentUser() user: any) {
    return this.serviceRequestsService.approve(id, user);
  }

  @Patch(':id/status')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update fulfillment status' })
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: ServiceRequestStatus,
  ) {
    return this.serviceRequestsService.updateStatus(id, status);
  }
}

