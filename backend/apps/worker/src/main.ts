import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required.');
  }

  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? process.env.WORKER_PORT ?? 3002);
  await app.listen(port, '0.0.0.0');
}

void bootstrap().catch((error) => {
  console.error('Worker startup failed.', error);
  process.exitCode = 1;
});
