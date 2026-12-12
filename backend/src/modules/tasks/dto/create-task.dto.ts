import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateNested,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TaskStatus, TaskPriority } from '../../../common/interfaces/types';

export class ChecklistItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  id: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  text: string;

  @ApiProperty()
  @IsBoolean()
  done: boolean;
}

export class CreateTaskDto {
  @ApiProperty({ example: 'Morning Network & Firewall Diagnostics' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional({ example: 'Verify core switches, check VPN throughput and review gateway firewall drops' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: 'Network & Connectivity' })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ example: 'SCI' })
  @IsString()
  @IsOptional()
  company?: string;

  @ApiPropertyOptional({ example: 'IT' })
  @IsString()
  @IsOptional()
  department?: string;

  @ApiPropertyOptional({ enum: TaskPriority, default: TaskPriority.MEDIUM })
  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @ApiPropertyOptional({ enum: TaskStatus, default: TaskStatus.TODO })
  @IsEnum(TaskStatus)
  @IsOptional()
  status?: TaskStatus;

  @ApiPropertyOptional({ example: 'usr-assistant' })
  @IsString()
  @IsOptional()
  assignedToId?: string;

  @ApiPropertyOptional({ example: 'Alex Vance' })
  @IsString()
  @IsOptional()
  assignedToName?: string;

  @ApiPropertyOptional({ example: 'it.assistant@sci.local' })
  @IsString()
  @IsOptional()
  assignedToEmail?: string;

  @ApiPropertyOptional({ example: 'IT_ASSISTANT' })
  @IsString()
  @IsOptional()
  assignedToRole?: string;

  @ApiPropertyOptional({ example: '2026-11-15' })
  @IsString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-11-16' })
  @IsString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ example: '2026-11-15' })
  @IsString()
  @IsOptional()
  dueDate?: string;

  @ApiPropertyOptional({ type: [ChecklistItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChecklistItemDto)
  @IsOptional()
  checklist?: ChecklistItemDto[];
}

