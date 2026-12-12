import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

const production = () => ['prod','production'].includes(String(process.env.NODE_MODE || process.env.NODE_ENV || 'development').toLowerCase());

async function bootstrap() {
  if (production()) {
    const required = ['ORIGINATION_API_KEY','ORIGINATION_IDENTITY_HASH_KEY','CREDIT_RULE_EVALUATION_API_KEY'];
    const missing = required.filter((key) => !String(process.env[key] || '').trim());
    if (missing.length) throw new Error(`Production configuration is incomplete: ${missing.join(', ')}`);
  }
  const app = await NestFactory.create(AppModule, { logger: ['log','error','warn','debug'] });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  if (!production()) {
    const config = new DocumentBuilder().setTitle('Finify Loan Origination API')
      .setDescription('Traceable loan applications, credit decisions, offers, and account hand-off.')
      .setVersion('1.0').addApiKey({type:'apiKey',in:'header',name:'x-api-key'},'api-key')
      .addApiKey({type:'apiKey',in:'header',name:'idempotency-key'},'idempotency-key').build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs-json' });
  }
  app.enableShutdownHooks();
  const port = Number(process.env.ORIGINATION_HTTP_PORT ?? 5009);
  await app.listen(port, '0.0.0.0');
  Logger.log(`Finify loan-origination service is running on port ${port}`, 'Bootstrap');
}
bootstrap().catch((error: unknown) => { Logger.error(error instanceof Error ? error.stack ?? error.message : String(error)); process.exitCode=1; });
