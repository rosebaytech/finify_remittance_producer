import { BadGatewayException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type Context = { idempotencyKey: string; actor: string; correlationId?: string; causationId?: string };
@Injectable()
export class ServicingClient {
  constructor(private readonly config: ConfigService) {}
  private base() { return (this.config.get<string>('SERVICING_SERVICE_URL') || 'http://127.0.0.1:5010').replace(/\/+$/, ''); }
  private headers(context?: Context) {
    const headers: Record<string,string> = { accept: 'application/json' };
    const key = this.config.get<string>('SERVICING_API_KEY'); if (key) headers['x-api-key'] = key;
    if (context) { headers['content-type'] = 'application/json'; headers['idempotency-key'] = context.idempotencyKey; headers['x-actor-id'] = context.actor; if (context.correlationId) headers['x-correlation-id'] = context.correlationId; if (context.causationId) headers['x-causation-id'] = context.causationId; }
    return headers;
  }
  async account(id: string) { return this.call(`${this.base()}/v1/loan-accounts/${id}`, { headers: this.headers() }); }
  async postAutoDebit(accountId: string, input: { walletTransactionId: string; amount: string; effectiveDate: string; businessDate: string }, context: Context) {
    return this.call(`${this.base()}/v1/loan-accounts/${accountId}/repayments`, { method: 'POST', headers: this.headers(context), body: JSON.stringify({ source: 'AUTO_DEBIT', ...input }) });
  }
  private async call(url: string, init: RequestInit) {
    let response: Response; try { response = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) }); } catch { throw new BadGatewayException('Loan Servicing Service is unavailable'); }
    const text = await response.text(); let payload: unknown; try { payload = text ? JSON.parse(text) : null; } catch { payload = { message: text }; }
    if (!response.ok) throw new BadGatewayException(payload); return payload;
  }
}
