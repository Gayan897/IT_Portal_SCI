import {
  Controller, Get, Post, Patch, Param, Body, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { IncidentsService } from './incidents.service';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('incidents')
@ApiBearerAuth()
@Controller('incidents')
export class IncidentsController {
  constructor(private incidentsService: IncidentsService) {}

  @Post()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Register an incident / major incident' })
  create(@Body() body: any, @CurrentUser() user: any) {
    return this.incidentsService.create(body, user);
  }

  @Get()
  @ApiOperation({ summary: 'List incidents' })
  findAll(@Query() query: any) {
    return this.incidentsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get incident details' })
  findOne(@Param('id') id: string) {
    return this.incidentsService.findById(id);
  }

  @Patch(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update incident status / resolution' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.incidentsService.update(id, body);
  }

  @Post(':id/link-tickets')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Link multiple tickets to this incident' })
  linkTickets(@Param('id') id: string, @Body('ticketIds') ticketIds: string[]) {
    return this.incidentsService.linkTickets(id, ticketIds);
  }
}

