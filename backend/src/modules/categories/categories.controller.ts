import { Controller, Get, Post, Patch, Delete, Param, Body, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { CategoriesService } from './categories.service';
import { Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'List all ticket categories' })
  findAll(@Query('includeInactive') includeInactive?: string) {
    return this.categoriesService.findAll(includeInactive === 'true');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get category by ID' })
  findOne(@Param('id') id: string) {
    return this.categoriesService.findById(id);
  }

  @Post('seed-defaults')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Initialize default ITSM ticket categories' })
  seedDefaults() {
    return this.categoriesService.seedDefaults();
  }

  @Post()
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Create category' })
  create(@Body() body: { name: string; description?: string; subcategories?: string[] }) {
    return this.categoriesService.create(body);
  }

  @Patch(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Update category' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.categoriesService.update(id, body);
  }

  @Delete(':id')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Delete category' })
  remove(@Param('id') id: string) {
    return this.categoriesService.remove(id);
  }
}

