import { Controller, Post, Body, Get, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AiService } from './ai.service';

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private aiService: AiService) {}

  @Post('classify-ticket')
  @ApiOperation({ summary: 'Auto-classify ticket category and priority using NLP' })
  classify(@Body() body: { title: string; description: string }) {
    return this.aiService.classifyTicket(body.title, body.description);
  }

  @Post('suggest-assignment')
  @ApiOperation({ summary: 'Suggest best support agent based on workload and skills' })
  suggestAssignment(@Body('categoryId') categoryId: string) {
    return this.aiService.suggestAssignment(categoryId);
  }

  @Get('summarize/:ticketId')
  @ApiOperation({ summary: 'Generate executive summary of ticket lifecycle' })
  summarize(@Param('ticketId') ticketId: string) {
    return this.aiService.summarizeTicket(ticketId);
  }

  @Post('sentiment')
  @ApiOperation({ summary: 'Analyze sentiment of requester message or comment' })
  analyzeSentiment(@Body('text') text: string) {
    return this.aiService.analyzeSentiment(text);
  }

  @Post('suggest-solutions')
  @ApiOperation({ summary: 'Find troubleshooting solutions and relevant KB articles' })
  suggestSolutions(@Body() body: { title: string; description: string }) {
    return this.aiService.suggestSolutions(body.title, body.description);
  }
}

