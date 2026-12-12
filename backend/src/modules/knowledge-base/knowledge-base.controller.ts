import {
  Controller, Get, Post, Param, Body, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { KnowledgeBaseService } from './knowledge-base.service';
import { CurrentUser, Roles, Public } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('knowledge-base')
@ApiBearerAuth()
@Controller('knowledge-base')
export class KnowledgeBaseController {
  constructor(private kbService: KnowledgeBaseService) {}

  @Post()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Create knowledge article' })
  create(@Body() body: any, @CurrentUser() user: any) {
    return this.kbService.create(body, user);
  }

  @Get()
  @ApiOperation({ summary: 'List published articles with optional search/category' })
  findAll(@Query('category') category?: string, @Query('search') search?: string) {
    return this.kbService.findAll(category, search);
  }

  @Get('suggest')
  @ApiOperation({ summary: 'Auto-suggest articles based on ticket query text' })
  suggest(@Query('q') q: string) {
    return this.kbService.suggestArticles(q || '');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get article by ID (increments view count)' })
  findOne(@Param('id') id: string) {
    return this.kbService.findById(id);
  }

  @Post(':id/vote')
  @ApiOperation({ summary: 'Vote article helpful / not helpful' })
  vote(@Param('id') id: string, @Body('isHelpful') isHelpful: boolean) {
    return this.kbService.vote(id, Boolean(isHelpful));
  }
}

