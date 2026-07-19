import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  validateProductionEnvironment();

  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableShutdownHooks();
  const expressApp = app.getHttpAdapter().getInstance() as {
    set: (name: string, value: unknown) => void;
    disable: (name: string) => void;
  };
  expressApp.set('trust proxy', 1);
  expressApp.disable('x-powered-by');

  const corsOrigins = (
    process.env.CORS_ORIGINS?.split(',') ?? ['http://localhost:3000']
  )
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  if (process.env.SWAGGER_ENABLED !== 'false') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Pristino API')
      .setDescription(
        'Control pre-exportacion y trazabilidad sanitaria de lotes.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup(
      'docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );
  }

  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3001);
  await app.listen(port, '0.0.0.0');
}

function validateProductionEnvironment() {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const requiredSecrets = [
    'DATABASE_URL',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'CORS_ORIGINS',
    'PUBLIC_REPORT_BASE_URL',
    'LAB_WEBHOOK_SECRET',
    'LAB_ALLOWED_ACCREDITATIONS',
  ];
  const missing = requiredSecrets.filter((name) => !process.env[name]);

  if (missing.length) {
    throw new Error(
      `Missing production environment variables: ${missing.join(', ')}`,
    );
  }

  if (process.env.LAB_SANDBOX_ENABLED === 'true') {
    if (
      process.env.LAB_SANDBOX_PRODUCTION_CONFIRMATION !==
      'I_ACCEPT_FICTITIOUS_SANDBOX_DATA'
    ) {
      throw new Error(
        'Production sandbox requires LAB_SANDBOX_PRODUCTION_CONFIRMATION=I_ACCEPT_FICTITIOUS_SANDBOX_DATA.',
      );
    }
    if ((process.env.LAB_SANDBOX_WEBHOOK_SECRET?.length ?? 0) < 32) {
      throw new Error(
        'LAB_SANDBOX_WEBHOOK_SECRET must contain at least 32 characters when the sandbox is enabled.',
      );
    }
  }

  const allowedAccreditations = process.env
    .LAB_ALLOWED_ACCREDITATIONS!.split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (
    !allowedAccreditations.length ||
    allowedAccreditations.some((value) => !/^[^:,]+:[^,]+$/.test(value))
  ) {
    throw new Error(
      'LAB_ALLOWED_ACCREDITATIONS must contain comma-separated BODY:NUMBER entries.',
    );
  }

  for (const name of [
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'LAB_WEBHOOK_SECRET',
  ]) {
    if ((process.env[name]?.length ?? 0) < 32) {
      throw new Error(
        `${name} must contain at least 32 characters in production.`,
      );
    }
  }

  const hasCloudinary = !!(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
  const hasSupabase = !!(
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (!hasCloudinary && !hasSupabase) {
    throw new Error(
      'Either Cloudinary (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) or Supabase (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_STORAGE_BUCKET) must be configured in production.',
    );
  }

  if (hasCloudinary && process.env.CLOUDINARY_CLOUD_NAME) {
    if (!/^[a-z0-9]+$/.test(process.env.CLOUDINARY_CLOUD_NAME)) {
      throw new Error('CLOUDINARY_CLOUD_NAME is invalid.');
    }
  }

  if (hasSupabase && !process.env.SUPABASE_URL?.startsWith('https://')) {
    throw new Error('SUPABASE_URL must use HTTPS in production.');
  }

  const blockchainMethod = (
    process.env.BLOCKCHAIN_METHOD ?? 'POESIG'
  ).toUpperCase();
  if (!['POESIG', 'POLYGON'].includes(blockchainMethod)) {
    throw new Error('BLOCKCHAIN_METHOD must be POESIG or POLYGON.');
  }

  const blockchainVariables =
    blockchainMethod === 'POESIG'
      ? ['POESIG_PRIVATE_KEY_BASE64', 'POESIG_PUBLIC_KEY_BASE64']
      : ['POLYGON_RPC_URL', 'POLYGON_PRIVATE_KEY'];
  const missingBlockchainVariables = blockchainVariables.filter(
    (name) => !process.env[name],
  );
  if (missingBlockchainVariables.length) {
    throw new Error(
      `Missing ${blockchainMethod} environment variables: ${missingBlockchainVariables.join(', ')}`,
    );
  }
}

void bootstrap();
