import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminApiKeyGuard } from '../common/admin-api.guard';
import {
  CreateBankDto,
  CreateProductDto,
  CreateProductVersionDto,
  TransitionProductVersionDto,
} from './product-catalogue.dto';
import { ProductCatalogueService } from './product-catalogue.service';

@ApiTags('lender-products')
@ApiSecurity('api-key')
@ApiSecurity('actor-id')
@UseGuards(AdminApiKeyGuard)
@Controller('v1')
export class ProductCatalogueController {
  constructor(private readonly service: ProductCatalogueService) {}

  @Get('financing-banks')
  listBanks(@Query('countryCode') countryCode?: string) {
    return this.service.listBanks(countryCode);
  }

  @Post('financing-banks')
  createBank(@Body() dto: CreateBankDto, @Headers('x-actor-id') actor?: string) {
    return this.service.createBank(dto, this.actor(actor));
  }

  @Get('products')
  listProducts(
    @Query('countryCode') countryCode?: string,
    @Query('financingBankId') financingBankId?: string,
  ) {
    return this.service.listProducts(countryCode, financingBankId);
  }

  @Post('products')
  createProduct(@Body() dto: CreateProductDto, @Headers('x-actor-id') actor?: string) {
    return this.service.createProduct(dto, this.actor(actor));
  }

  @Get('products/:productId/versions')
  listVersions(@Param('productId', ParseUUIDPipe) productId: string) {
    return this.service.listVersions(productId);
  }

  @Post('products/:productId/versions')
  createVersion(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: CreateProductVersionDto,
    @Headers('x-actor-id') actor?: string,
  ) {
    return this.service.createVersion(productId, dto, this.actor(actor));
  }

  @Get('product-versions/:id')
  getVersion(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getVersion(id);
  }

  @Get('product-versions/:id/history')
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.versionHistory(id);
  }

  @Post('product-versions/:id/submit')
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionProductVersionDto,
    @Headers('x-actor-id') actor?: string,
  ) {
    return this.service.transitionVersion(id, 'SUBMIT', this.actor(actor), dto.reason);
  }

  @Post('product-versions/:id/approve')
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionProductVersionDto,
    @Headers('x-actor-id') actor?: string,
  ) {
    return this.service.transitionVersion(id, 'APPROVE', this.actor(actor), dto.reason);
  }

  @Post('product-versions/:id/activate')
  activate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionProductVersionDto,
    @Headers('x-actor-id') actor?: string,
  ) {
    return this.service.transitionVersion(id, 'ACTIVATE', this.actor(actor), dto.reason);
  }

  @Post('product-versions/:id/retire')
  retire(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionProductVersionDto,
    @Headers('x-actor-id') actor?: string,
  ) {
    return this.service.transitionVersion(id, 'RETIRE', this.actor(actor), dto.reason);
  }

  private actor(actor?: string) {
    const value = actor?.trim();
    if (!value) throw new BadRequestException('x-actor-id header is required');
    return value;
  }
}
