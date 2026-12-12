import { IsString, IsEnum, IsOptional, IsArray, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TicketPriority, Impact, Urgency } from '../../../common/interfaces/types';

export class UpdateTicketDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ enum: TicketPriority })
  @IsEnum(TicketPriority)
  @IsOptional()
  priority?: TicketPriority;

  @ApiPropertyOptional({ enum: Impact })
  @IsEnum(Impact)
  @IsOptional()
  impact?: Impact;

  @ApiPropertyOptional({ enum: Urgency })
  @IsEnum(Urgency)
  @IsOptional()
  urgency?: Urgency;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  categoryName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  departmentName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  company?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  dueDate?: string | null;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  @IsOptional()
  timeSpentMinutes?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  ccEmails?: string[];

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  supportGroupId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  supportGroupName?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  assetIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  tags?: string[];
}

