import { Controller, Delete, Get, Patch, Post, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { CurrentUser } from '../../common/decorators';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Get current user notifications' })
  getMyNotifications(@CurrentUser('sub') userId: string) {
    return this.notificationsService.getUserNotifications(userId);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  getUnreadCount(@CurrentUser('sub') userId: string) {
    return this.notificationsService.getUnreadCount(userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark notification as read' })
  markAsRead(@Param('id') id: string, @CurrentUser('sub') userId: string) {
    return this.notificationsService.markAsRead(id, userId);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  markAllAsRead(@CurrentUser('sub') userId: string) {
    return this.notificationsService.markAllAsRead(userId);
  }

  @Patch('mark-all-read')
  @ApiOperation({ summary: 'Mark all notifications as read (alias)' })
  markAllAsReadPatch(@CurrentUser('sub') userId: string) {
    return this.notificationsService.markAllAsRead(userId);
  }

  @Delete('clear-read')
  @ApiOperation({ summary: 'Clear all read notifications' })
  clearRead(@CurrentUser('sub') userId: string) {
    return this.notificationsService.clearReadNotifications(userId);
  }

  @Delete('clear-all')
  @ApiOperation({ summary: 'Delete all notifications for current user' })
  deleteAll(@CurrentUser('sub') userId: string) {
    return this.notificationsService.deleteAllNotifications(userId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a notification' })
  deleteOne(@Param('id') id: string, @CurrentUser('sub') userId: string) {
    return this.notificationsService.deleteNotification(id, userId);
  }
}
