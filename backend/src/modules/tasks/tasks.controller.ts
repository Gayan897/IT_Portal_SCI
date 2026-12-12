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
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role, TaskStatus } from '../../common/interfaces/types';

@ApiTags('tasks')
@ApiBearerAuth()
@Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER, Role.IT_ASSISTANT)
@Controller('tasks')
export class TasksController {
  constructor(private tasksService: TasksService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new daily operational task' })
  create(@Body() dto: CreateTaskDto, @CurrentUser() user: any) {
    return this.tasksService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'List daily tasks with filters' })
  findAll(
    @CurrentUser() user: any,
    @Query('date') date?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('company') company?: string,
    @Query('department') department?: string,
    @Query('assignedToId') assignedToId?: string,
    @Query('search') search?: string,
  ) {
    return this.tasksService.findAll(
      { date, status, priority, category, company, department, assignedToId, search },
      user,
    );
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get daily task summary metrics' })
  getStats(@CurrentUser() user: any) {
    return this.tasksService.getStats(user);
  }

  @Get('assignees')
  @ApiOperation({ summary: 'Get available daily task assignees based on role' })
  getAssignees(@CurrentUser() user: any) {
    return this.tasksService.getAssignees(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get task by ID' })
  findOne(@Param('id') id: string) {
    return this.tasksService.findById(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update daily task details' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentUser() user: any,
  ) {
    return this.tasksService.update(id, dto, user);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update task execution status' })
  changeStatus(
    @Param('id') id: string,
    @Body()
    body: {
      status: TaskStatus;
      notes?: string;
      blockReason?: string;
    },
    @CurrentUser() user: any,
  ) {
    return this.tasksService.changeStatus(
      id,
      body.status,
      body.notes,
      body.blockReason,
      user,
    );
  }

  @Patch(':id/checklist/:itemId')
  @ApiOperation({ summary: 'Toggle subtask checklist item state' })
  toggleChecklist(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: { done: boolean },
    @CurrentUser() user: any,
  ) {
    return this.tasksService.toggleChecklistItem(id, itemId, body.done, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a task' })
  delete(@Param('id') id: string, @CurrentUser() user: any) {
    return this.tasksService.delete(id, user);
  }
}

