import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { Roles } from '../../common/decorators';
import { Role } from '../../common/interfaces/types';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private reportsService: ReportsService) {}

  @Get('dashboard-stats')
  @ApiOperation({ summary: 'Enterprise dashboard high-level KPIs' })
  getDashboardStats() {
    return this.reportsService.getDashboardKpis();
  }

  @Get('technician-performance')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Technician workload & performance metrics' })
  getTechnicianPerformance() {
    return this.reportsService.getTechnicianPerformance();
  }

  @Get('export')
  @Roles(Role.SYSTEM_ADMIN, Role.IT_MANAGER)
  @ApiOperation({ summary: 'Export reporting data in CSV or JSON' })
  export(@Query('format') format: 'csv' | 'json') {
    return this.reportsService.exportReportData(format || 'json');
  }
}

