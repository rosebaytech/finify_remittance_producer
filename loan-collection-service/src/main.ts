import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Finify Loan Collection Service').setVersion('0.1.0').addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'api-key').build());
  SwaggerModule.setup('docs', app, document);
  await app.listen(Number(process.env.COLLECTION_HTTP_PORT || 5011), '0.0.0.0');
}
void bootstrap();
