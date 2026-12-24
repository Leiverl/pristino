import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AssistantModule } from './assistant/assistant.module';
import { AuthModule } from './auth/auth.module';
import { BlockchainModule } from './blockchain/blockchain.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { CompaniesModule } from './companies/companies.module';
import { DemoModule } from './demo/demo.module';
import { InspectionsModule } from './inspections/inspections.module';
import { LotsModule } from './lots/lots.module';
import { MaintenanceService } from './maintenance/maintenance.service';
import { MarketRulesModule } from './market-rules/market-rules.module';
import { PhotosModule } from './photos/photos.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReportsModule } from './reports/reports.module';
import { SemaphoreModule } from './semaphore/semaphore.module';
import { StorageModule } from './storage/storage.module';
import { TraceabilityModule } from './traceability/traceability.module';
import { UsersModule } from './users/users.module';
import { WebhooksModule } from './webhooks/webhooks.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 100 }],
    }),
    PrismaModule,
    StorageModule,
    AuthModule,
    AssistantModule,
    UsersModule,
    CompaniesModule,
    DemoModule,
    LotsModule,
    MarketRulesModule,
    PhotosModule,
    SemaphoreModule,
    InspectionsModule,
    TraceabilityModule,
    ReportsModule,
    BlockchainModule,
    WebhooksModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    MaintenanceService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
