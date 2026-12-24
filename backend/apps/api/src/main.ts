import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { resolvePublicReportBaseUrl } from './common/config/public-report-url';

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
  await app.listen(port, process.env.HOST ?? '0.0.0.0');
}

function validateProductionEnvironment() {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const requiredSecrets = [
    ...(process.env.AMPLIFY_BACKEND_BRANCH_ARN ? [] : ['DATABASE_URL']),
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'CORS_ORIGINS',
    'PUBLIC_REPORT_BASE_URL',
  ];
  const missing = requiredSecrets.filter((name) => !process.env[name]);

  if (missing.length) {
    throw new Error(
      `Missing production environment variables: ${missing.join(', ')}`,
    );
  }

  resolvePublicReportBaseUrl(
    process.env.PUBLIC_REPORT_BASE_URL,
    process.env.NODE_ENV,
  );

  const allowedAccreditations = process.env.LAB_ALLOWED_ACCREDITATIONS;
  if (
    allowedAccreditations &&
    allowedAccreditations
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
      .some((value) => !/^[^:,]+:[^,]+$/.test(value))
  ) {
    throw new Error(
      'LAB_ALLOWED_ACCREDITATIONS must contain comma-separated BODY:NUMBER entries.',
    );
  }

  for (const name of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
    if ((process.env[name]?.length ?? 0) < 32) {
      throw new Error(
        `${name} must contain at least 32 characters in production.`,
      );
    }
  }

  if (
    process.env.LAB_WEBHOOK_SECRET &&
    process.env.LAB_WEBHOOK_SECRET.length < 32
  ) {
    throw new Error(
      'LAB_WEBHOOK_SECRET must contain at least 32 characters when configured.',
    );
  }

  const cloudinaryCloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const hasCloudinary = !!(
    cloudinaryCloudName &&
    process.env.CLOUDINARY_API_KEY?.trim() &&
    process.env.CLOUDINARY_API_SECRET?.trim()
  );
  const hasSupabase = !!(
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  const hasS3 = Boolean(
    process.env.BUCKET_NAME?.trim() && process.env.BUCKET_REGION?.trim(),
  );

  if (!hasCloudinary && !hasSupabase && !hasS3) {
    throw new Error(
      'Either Cloudinary, Supabase Storage or the Amplify S3 integration (BUCKET_NAME, BUCKET_REGION) must be configured in production.',
    );
  }

  if (hasCloudinary && cloudinaryCloudName) {
    if (!/^[a-z][a-z0-9-]{1,127}$/i.test(cloudinaryCloudName)) {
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
