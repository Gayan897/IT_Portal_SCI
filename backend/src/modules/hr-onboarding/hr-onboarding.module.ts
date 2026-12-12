import { Module } from '@nestjs/common';
import { HrOnboardingController } from './hr-onboarding.controller';
import { HrOnboardingService } from './hr-onboarding.service';
import { UsersModule } from '../users/users.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [UsersModule, NotificationsModule],
  controllers: [HrOnboardingController],
  providers: [HrOnboardingService],
  exports: [HrOnboardingService],
})
export class HrOnboardingModule {}
