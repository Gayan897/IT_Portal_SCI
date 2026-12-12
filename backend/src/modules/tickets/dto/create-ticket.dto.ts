import {
  IsString, IsNotEmpty, IsEnum, IsOptional, IsArray, IsInt, Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Impact, Urgency, TicketPriority } from '../../../common/interfaces/types';

export class CreateTicketDto {
  @ApiProperty({ example: 'Cannot access email' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'I am unable to access my Outlook email since this morning...' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ enum: Impact })
  @IsEnum(Impact)
  impact: Impact;

  @ApiProperty({ enum: Urgency })
  @IsEnum(Urgency)
  urgency: Urgency;

  @ApiPropertyOptional({ enum: TicketPriority })
  @IsEnum(TicketPriority)
  @IsOptional()
  priority?: TicketPriority;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  categoryId: string;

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
  requesterName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  requesterEmail?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  company?: string;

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
  supportGroupId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  supportGroupName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  dueDate?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  channel?: string;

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

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  assetIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional()
  @IsArray()
  @IsOptional()
  attachments?: any[];
}

