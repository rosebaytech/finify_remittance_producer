import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { CalculateScheduleDto } from './schedule.dto';
import { ScheduleEngine } from './schedule-engine';

export type CalculationContext = { idempotencyKey: string; correlationId?: string; causationId?: string };
type DatabaseError = Error & { code?: string };

@Injectable()
export class ScheduleService {
  private readonly engine = new ScheduleEngine();
  constructor(private readonly dataSource: DataSource) {}

  async calculate(input: CalculateScheduleDto, context: CalculationContext) {
    let result;
    try { result = this.engine.calculate(input); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : String(error)); }
    const trace = {
      idempotencyKey: context.idempotencyKey,
      correlationId: context.correlationId || randomUUID(),
      causationId: context.causationId || null,
    };
    try {
      const rows = await this.dataSource.query(
        `SELECT * FROM calculation.record_schedule_calculation($1::jsonb,$2::jsonb,$3::jsonb)`,
        [JSON.stringify(input), JSON.stringify(result), JSON.stringify(trace)],
      );
      return { calculationId: rows[0].calculation_id, duplicate: rows[0].duplicate, correlationId: rows[0].correlation_id, ...result };
    } catch (error) {
      const databaseError = error as DatabaseError;
      if (databaseError.code === '23505' || databaseError.code === 'P0001') throw new ConflictException(databaseError.message);
      if (['23503', '23514', '22P02'].includes(databaseError.code || '')) throw new BadRequestException(databaseError.message);
      throw error;
    }
  }

  async getCalculation(id: string) {
    const rows = await this.dataSource.query(
      `SELECT id::text AS "calculationId",formula_version AS "formulaVersion",product_version_id::text AS "productVersionId",
              country_code AS "countryCode",financing_bank_id::text AS "financingBankId",currency,
              business_date AS "businessDate",
              request_snapshot AS request,result_snapshot AS result,correlation_id::text AS "correlationId",
              causation_id::text AS "causationId",created_at AS "createdAt"
         FROM calculation.schedule_calculations WHERE id=$1`, [id],
    );
    if (!rows[0]) throw new NotFoundException('Calculation was not found');
    return rows[0];
  }

  async getTrace(id: string) {
    const calculation = await this.getCalculation(id);
    const links = await this.dataSource.query(
      `SELECT relation_type AS "relationType",target_type AS "targetType",target_id AS "targetId",
              target_version AS "targetVersion",created_at AS "createdAt"
         FROM calculation.trace_links WHERE calculation_id=$1 ORDER BY relation_type,target_type,target_id`, [id],
    );
    return { subject: { type: 'SCHEDULE_CALCULATION', id }, correlationId: calculation.correlationId, causationId: calculation.causationId, links };
  }
}
