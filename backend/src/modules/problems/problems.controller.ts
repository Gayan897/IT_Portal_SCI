import {
  Controller, Get, Post, Patch, Param, Body, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ProblemsService } from './problems.service';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('problems')
@ApiBearerAuth()
@Controller('problems')
export class ProblemsController {
  constructor(private problemsService: ProblemsService) {}

  @Post()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Create a problem record' })
  create(@Body() body: any, @CurrentUser() user: any) {
    return this.problemsService.create(body, user);
  }

  @Get()
  @ApiOperation({ summary: 'List all problems' })
  findAll(@Query('status') status?: string) {
    return this.problemsService.findAll(status);
  }

  @Get('known-errors')
  @ApiOperation({ summary: 'List known errors database (KEDB)' })
  getKnownErrors() {
    return this.problemsService.getKnownErrors();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get problem record' })
  findOne(@Param('id') id: string) {
    return this.problemsService.findById(id);
  }

  @Patch(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update problem record or root cause' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.problemsService.update(id, body);
  }
}

