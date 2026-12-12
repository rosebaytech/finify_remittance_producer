import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

const isProduction = () => ['prod', 'production'].includes(String(
  process.env.NODE_MODE || process.env.NODE_ENV || 'development',
).toLowerCase());

async function bootstrap() {
  if (isProduction() && !String(process.env.LENDER_PRODUCT_ADMIN_API_KEY || '').trim()) {
    throw new Error('LENDER_PRODUCT_ADMIN_API_KEY is required in production');
  }
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn', 'debug'],
  });
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }));
  if (!isProduction()) {
    const swagger = new DocumentBuilder()
      .setTitle('Finify Lender and Product API')
      .setDescription('Country and financing-bank scoped products with immutable, maker-checker approved versions.')
      .setVersion('1.0')
      .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'api-key')
      .addApiKey({ type: 'apiKey', in: 'header', name: 'x-actor-id' }, 'actor-id')
      .build();
    const document = SwaggerModule.createDocument(app, swagger);
    SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs-json' });
  }
  app.enableShutdownHooks();
  const port = Number(process.env.LENDER_PRODUCT_HTTP_PORT ?? 5007);
  await app.listen(port, '0.0.0.0');
  Logger.log(`Finify lender-product service is running on port ${port}`, 'Bootstrap');
}

bootstrap().catch((error: unknown) => {
  Logger.error(error instanceof Error ? error.stack ?? error.message : String(error), undefined, 'Bootstrap');
  process.exitCode = 1;
});
