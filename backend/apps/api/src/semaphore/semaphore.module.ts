import { Module } from '@nestjs/common';
import { SemaphoreController } from './semaphore.controller';
import { SemaphoreService } from './semaphore.service';

@Module({
  controllers: [SemaphoreController],
  providers: [SemaphoreService],
  exports: [SemaphoreService],
})
export class SemaphoreModule {}
