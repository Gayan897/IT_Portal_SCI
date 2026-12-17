import { Module, forwardRef } from '@nestjs/common';
import { RmmController } from './rmm.controller';
import { RmmService } from './rmm.service';
import { TicketsModule } from '../tickets/tickets.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [forwardRef(() => TicketsModule), NotificationsModule],
  controllers: [RmmController],
  providers: [RmmService],
  exports: [RmmService],
})
export class RmmModule {}
