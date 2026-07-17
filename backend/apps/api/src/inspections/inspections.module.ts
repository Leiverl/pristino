import { Module } from '@nestjs/common';
import { SemaphoreModule } from '../semaphore/semaphore.module';
import { InspectionsController } from './inspections.controller';
import { InspectionsService } from './inspections.service';
import { LotsInspectionsController } from './lots-inspections.controller';

@Module({
  imports: [SemaphoreModule],
  controllers: [InspectionsController, LotsInspectionsController],
  providers: [InspectionsService],
  exports: [InspectionsService],
})
export class InspectionsModule {}
