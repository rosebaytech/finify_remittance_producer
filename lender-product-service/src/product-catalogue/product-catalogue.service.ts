import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  CreateBankDto,
  CreateProductDto,
  CreateProductVersionDto,
} from './product-catalogue.dto';

type DatabaseError = Error & { code?: string; detail?: string };

@Injectable()
export class ProductCatalogueService {
  constructor(private readonly dataSource: DataSource) {}

  async listBanks(countryCode?: string) {
    return this.dataSource.query(
      `SELECT id::text,code,name,country_code AS "countryCode",legal_entity_ref AS "legalEntityRef",status,
              created_at AS "createdAt"
         FROM lending_product.financing_banks
        WHERE ($1::text IS NULL OR country_code=$1)
        ORDER BY country_code,code`,
      [countryCode?.toUpperCase() || null],
    );
  }

  async createBank(dto: CreateBankDto, actor: string) {
    return this.one(
      `INSERT INTO lending_product.financing_banks(code,name,country_code,legal_entity_ref,created_by)
       VALUES(upper($1),$2,upper($3),$4,$5)
       RETURNING id::text,code,name,country_code AS "countryCode",legal_entity_ref AS "legalEntityRef",status`,
      [dto.code, dto.name, dto.countryCode, dto.legalEntityRef, actor],
      'Financing bank was not created',
    );
  }

  async listProducts(countryCode?: string, financingBankId?: string) {
    return this.dataSource.query(
      `SELECT p.id::text,p.code,p.name,p.family_code AS "familyCode",p.currency,p.status,
              b.id::text AS "financingBankId",b.code AS "financingBankCode",b.name AS "financingBankName",
              b.country_code AS "countryCode",p.created_at AS "createdAt"
         FROM lending_product.products p
         JOIN lending_product.financing_banks b ON b.id=p.financing_bank_id
        WHERE ($1::text IS NULL OR b.country_code=$1)
          AND ($2::uuid IS NULL OR b.id=$2)
        ORDER BY b.country_code,b.code,p.code`,
      [countryCode?.toUpperCase() || null, financingBankId || null],
    );
  }

  async createProduct(dto: CreateProductDto, actor: string) {
    return this.one(
      `INSERT INTO lending_product.products(financing_bank_id,family_code,code,name,currency,created_by)
       VALUES($1,$2,upper($3),$4,upper($5),$6)
       RETURNING id::text,financing_bank_id::text AS "financingBankId",family_code AS "familyCode",
                 code,name,currency,status`,
      [dto.financingBankId, dto.familyCode, dto.code, dto.name, dto.currency, actor],
      'Product was not created',
    );
  }

  async listVersions(productId: string) {
    return this.dataSource.query(
      `SELECT id::text,product_id::text AS "productId",version,status,effective_from AS "effectiveFrom",
              effective_to AS "effectiveTo",configuration,created_by AS "createdBy",submitted_by AS "submittedBy",
              approved_by AS "approvedBy",activated_by AS "activatedBy",created_at AS "createdAt",
              submitted_at AS "submittedAt",approved_at AS "approvedAt",activated_at AS "activatedAt"
         FROM lending_product.product_versions WHERE product_id=$1 ORDER BY version DESC`,
      [productId],
    );
  }

  async getVersion(id: string) {
    const rows = await this.dataSource.query(
      `SELECT v.id::text,v.product_id::text AS "productId",v.version,v.status,
              v.effective_from AS "effectiveFrom",v.effective_to AS "effectiveTo",v.configuration,
              p.code AS "productCode",p.name AS "productName",p.family_code AS "familyCode",p.currency,
              b.id::text AS "financingBankId",b.code AS "financingBankCode",b.country_code AS "countryCode",
              v.created_by AS "createdBy",v.submitted_by AS "submittedBy",v.approved_by AS "approvedBy",
              v.activated_by AS "activatedBy",v.created_at AS "createdAt",v.updated_at AS "updatedAt"
         FROM lending_product.product_versions v
         JOIN lending_product.products p ON p.id=v.product_id
         JOIN lending_product.financing_banks b ON b.id=p.financing_bank_id
        WHERE v.id=$1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Product version was not found');
    return rows[0];
  }

  async createVersion(productId: string, dto: CreateProductVersionDto, actor: string) {
    return this.one(
      `SELECT * FROM lending_product.create_product_version($1,$2::jsonb,$3::date,$4::date,$5)`,
      [productId, JSON.stringify(dto.configuration), dto.effectiveFrom, dto.effectiveTo || null, actor],
      'Product version was not created',
    );
  }

  async transitionVersion(id: string, action: 'SUBMIT' | 'APPROVE' | 'ACTIVATE' | 'RETIRE', actor: string, reason?: string) {
    return this.one(
      `SELECT * FROM lending_product.transition_product_version($1,$2,$3,$4)`,
      [id, action, actor, reason || null],
      'Product version transition failed',
    );
  }

  async versionHistory(id: string) {
    await this.getVersion(id);
    return this.dataSource.query(
      `SELECT id::text,from_status AS "fromStatus",to_status AS "toStatus",action,actor,reason,
              occurred_at AS "occurredAt"
         FROM lending_product.product_version_history
        WHERE product_version_id=$1 ORDER BY occurred_at,id`,
      [id],
    );
  }

  private async one(sql: string, params: unknown[], notFoundMessage: string) {
    try {
      const rows = await this.dataSource.query(sql, params);
      if (!rows[0]) throw new NotFoundException(notFoundMessage);
      return rows[0];
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      const databaseError = error as DatabaseError;
      if (databaseError.code === '23505') throw new ConflictException(databaseError.detail || 'The record already exists');
      if (['23503', '23514', 'P0001'].includes(databaseError.code || '')) {
        throw new BadRequestException(databaseError.message);
      }
      throw error;
    }
  }
}
