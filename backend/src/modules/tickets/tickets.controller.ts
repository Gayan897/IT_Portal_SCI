import {
  Controller, Get, Post, Patch, Param, Body, Query, ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { TicketsService } from './tickets.service';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { TicketFilterDto } from './dto/ticket-filter.dto';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role, TicketStatus } from '../../common/interfaces/types';

@ApiTags('tickets')
@ApiBearerAuth()
@Controller('tickets')
export class TicketsController {
  constructor(private ticketsService: TicketsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new ticket' })
  create(@Body() dto: CreateTicketDto, @CurrentUser() user: any) {
    if (user.role === Role.IT_MANAGER) {
      throw new ForbiddenException(
        'IT Managers cannot create new tickets. Tickets must be submitted by Employees or logged by IT Assistants.',
      );
    }
    return this.ticketsService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'List tickets with filters and pagination' })
  findAll(@Query() filters: TicketFilterDto, @CurrentUser() user: any) {
    return this.ticketsService.findAll(filters, user);
  }

  @Post('bulk')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Bulk update tickets (assign, status, priority)' })
  bulkUpdate(
    @Body()
    body: {
      ticketIds: string[];
      action: 'assign' | 'status' | 'priority';
      assignedToId?: string;
      assignedToName?: string;
      status?: TicketStatus;
      priority?: any;
      reason?: string;
    },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.bulkUpdate(body, user);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get ticket status counts for dashboard' })
  getStats(@CurrentUser() user: any) {
    return this.ticketsService.getStatusCounts(user);
  }

  @Get('priority-distribution')
  @ApiOperation({ summary: 'Get tickets by priority' })
  getByPriority(@CurrentUser() user: any) {
    return this.ticketsService.getByPriority(user);
  }

  @Get('department-distribution')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Get tickets by department' })
  getByDepartment() {
    return this.ticketsService.getByDepartment();
  }

  @Get('requester-distribution')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Get ticket counts and history summary by sent person (requester)' })
  getByRequester(
    @Query('company') company?: string,
    @Query('departmentName') departmentName?: string,
  ) {
    return this.ticketsService.getByRequester({ company, departmentName });
  }

  @Get('trends')
  @ApiOperation({ summary: 'Get ticket trends over time' })
  getTrends(@Query('days') days?: number) {
    return this.ticketsService.getTrends(days || 30);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get ticket by ID with comments and activities' })
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.ticketsService.findById(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update ticket fields' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTicketDto,
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.update(id, dto, user);
  }

  @Post(':id/assign')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Assign ticket to an agent' })
  assign(
    @Param('id') id: string,
    @Body() body: { assignedToId: string; assignedToName: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.assign(id, body.assignedToId, body.assignedToName, user);
  }

  @Patch(':id/status')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Update ticket status directly' })
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: TicketStatus; reason?: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.changeStatus(id, body.status, user, body.reason);
  }

  @Post(':id/start')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Start working on ticket' })
  start(@Param('id') id: string, @CurrentUser() user: any) {
    return this.ticketsService.changeStatus(id, TicketStatus.IN_PROGRESS, user);
  }

  @Post(':id/pending')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Put ticket on hold' })
  pending(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.changeStatus(id, TicketStatus.PENDING, user, body.reason);
  }

  @Post(':id/resolve')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
  @ApiOperation({ summary: 'Resolve ticket' })
  resolve(
    @Param('id') id: string,
    @Body() body: { resolution?: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.changeStatus(id, TicketStatus.RESOLVED, user, body.resolution);
  }

  @Post(':id/close')
  @ApiOperation({ summary: 'Close ticket' })
  close(@Param('id') id: string, @CurrentUser() user: any) {
    return this.ticketsService.changeStatus(id, TicketStatus.CLOSED, user);
  }

  @Post(':id/reopen')
  @ApiOperation({ summary: 'Reopen ticket' })
  reopen(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.changeStatus(id, TicketStatus.REOPENED, user, body.reason);
  }

  @Post(':id/escalate')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Escalate ticket' })
  escalate(
    @Param('id') id: string,
    @Body() body: { reason: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.escalate(id, user, body.reason);
  }

  @Post(':id/cancel')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Cancel ticket' })
  cancel(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.changeStatus(id, TicketStatus.CANCELLED, user, body.reason);
  }

  @Post(':id/comments')
  @ApiOperation({ summary: 'Add comment or internal note' })
  addComment(
    @Param('id') id: string,
    @Body() body: { content: string; isInternal?: boolean },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.addComment(id, {
      content: body.content,
      isInternal: body.isInternal || false,
    }, user);
  }

  @Post(':id/attachments')
  @ApiOperation({ summary: 'Add attachment to ticket' })
  addAttachment(
    @Param('id') id: string,
    @Body() body: { fileName: string; fileUrl: string; fileSize?: number; mimeType?: string },
    @CurrentUser() user: any,
  ) {
    return this.ticketsService.addAttachment(id, body, user);
  }
}

