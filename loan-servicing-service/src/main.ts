import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder,SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
async function bootstrap(){const app=await NestFactory.create(AppModule);const c=app.get(ConfigService);app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));
if(String(c.get('NODE_MODE')||'development')!=='production'){SwaggerModule.setup('docs',app,SwaggerModule.createDocument(app,new DocumentBuilder().setTitle('Finify Loan Servicing').setVersion('1.0').addApiKey({type:'apiKey',in:'header',name:'x-api-key'},'api-key').build()));}
await app.listen(Number(c.get('SERVICING_HTTP_PORT')||5010),'0.0.0.0');} void bootstrap();
