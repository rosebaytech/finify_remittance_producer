'use client';

import {
  Braces,
  Calculator,
  CheckCircle2,
  CopyPlus,
  FlaskConical,
  Plus,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CreditPolicyRequest } from './CreditPolicyWorkspace';
import styles from './CreditPolicyWorkspace.module.css';

type Notice = { tone: 'success' | 'error'; text: string };
type CatalogueEntry = {
  id: string;
  name: string;
  status: string;
  version: number;
  makerId?: string;
  checkerId?: string;
  configuration: Record<string, unknown>;
};
export type PolicyParameter = CatalogueEntry & { parameterCode: string };
export type FormulaDefinition = CatalogueEntry & { formulaCode: string };
type MonthInput = {
  month: string;
  complete: boolean;
  totalCredits: number;
  loanDrawdowns: number;
  internalTransfers: number;
  otherIneligibleCredits: number;
};
type RmiResult = {
  outcome?: string;
  recognisedMonthlyIncome?: number;
  preHaircutRmi?: number;
  medianSixMonths?: number;
  averageLatestThreeMonths?: number;
  latestCompleteMonth?: number;
  coefficientOfVariation?: number;
  volatilityHaircut?: number;
  reasonCodes?: string[];
  trace?: Array<Record<string, unknown>>;
  sideEffects?: string;
};

const requestKey = () => crypto.randomUUID();
const json = (value: unknown) => JSON.stringify(value, null, 2);
const money = (value?: number, currency = 'KES') =>
  value === undefined
    ? '—'
    : new Intl.NumberFormat('en-KE', {
        style: 'currency',
        currency,
        maximumFractionDigits: 2,
      }).format(value);

const defaultMonths = (): MonthInput[] => {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6 + index, 1));
    return {
      month: date.toISOString().slice(0, 7),
      complete: true,
      totalCredits: 120000 + index * 5000,
      loanDrawdowns: 0,
      internalTransfers: 0,
      otherIneligibleCredits: 0,
    };
  });
};

export default function PolicyParametersPanel({
  parameters,
  formulas,
  canMake,
  canCheck,
  request,
  reload,
  notify,
}: {
  parameters: PolicyParameter[];
  formulas: FormulaDefinition[];
  canMake: boolean;
  canCheck: boolean;
  request: CreditPolicyRequest;
  reload: () => Promise<void>;
  notify: (notice: Notice) => void;
}) {
  const [showCreate, setShowCreate] = useState<'parameter' | 'formula' | null>(null);
  const [createForm, setCreateForm] = useState({
    code: '',
    name: '',
    configuration: json({ dataType: 'DECIMAL', unit: 'RATIO', value: 0 }),
  });
  const [currency, setCurrency] = useState('KES');
  const [months, setMonths] = useState<MonthInput[]>(defaultMonths);
  const [ownerMatched, setOwnerMatched] = useState(true);
  const [integrityPassed, setIntegrityPassed] = useState(true);
  const [result, setResult] = useState<RmiResult | null>(null);
  const [running, setRunning] = useState(false);

  const activeParameters = useMemo(
    () => parameters.filter((item) => item.status === 'ACTIVE'),
    [parameters],
  );

  const send = async <T,>(route: string, body?: unknown, method = 'POST') => {
    try {
      const value = await request<T>(route, {
        method,
        body,
        headers: { 'idempotency-key': requestKey() },
      });
      await reload();
      return value;
    } catch (error) {
      notify({ tone: 'error', text: (error as Error).message });
      return null;
    }
  };

  const create = async () => {
    try {
      const configuration = JSON.parse(createForm.configuration) as Record<string, unknown>;
      const plural = showCreate === 'formula' ? 'formula-definitions' : 'policy-parameters';
      const codeKey = showCreate === 'formula' ? 'formulaCode' : 'parameterCode';
      const created = await send(`/${'admin/operations/credit-policy'}/${plural}`, {
        [codeKey]: createForm.code.trim().toUpperCase(),
        name: createForm.name,
        configuration,
      });
      if (created) {
        setShowCreate(null);
        notify({ tone: 'success', text: 'Draft catalogue entry created.' });
      }
    } catch {
      notify({ tone: 'error', text: 'Configuration must be valid JSON.' });
    }
  };

  const govern = async (kind: 'parameter' | 'formula', item: CatalogueEntry, action: string) => {
    const plural = kind === 'formula' ? 'formula-definitions' : 'policy-parameters';
    const value = await send(`/admin/operations/credit-policy/${plural}/${item.id}/${action}`, {
      version: item.version,
      comment: `${action} from Finify Admin`,
    });
    if (value) notify({ tone: 'success', text: `${action.replaceAll('-', ' ')} completed.` });
  };

  const revise = async (kind: 'parameter' | 'formula', item: CatalogueEntry) => {
    const plural = kind === 'formula' ? 'formula-definitions' : 'policy-parameters';
    const value = await send(`/admin/operations/credit-policy/${plural}/${item.id}/revisions`);
    if (value) notify({ tone: 'success', text: `Version ${item.version + 1} draft created with the current values.` });
  };

  const simulate = async () => {
    setRunning(true);
    try {
      const first = new Date(`${months[0].month}-01T00:00:00.000Z`);
      const lastMonth = months[months.length - 1].month;
      const [year, month] = lastMonth.split('-').map(Number);
      const end = new Date(Date.UTC(year, month, 0, 23, 59, 59));
      const value = await request<RmiResult>('/admin/operations/credit-policy/calculations/rmi/simulations', {
        method: 'POST',
        body: {
          requestId: requestKey(),
          formulaCode: 'RECOGNISED_MONTHLY_INCOME',
          currency,
          statementStartDate: first.toISOString(),
          statementEndDate: end.toISOString(),
          statementOwnerMatched: ownerMatched,
          statementIntegrityPassed: integrityPassed,
          months,
        },
        headers: { 'idempotency-key': requestKey() },
      });
      setResult(value);
      notify({ tone: 'success', text: 'RMI simulation completed with no customer or limit changes.' });
    } catch (error) {
      notify({ tone: 'error', text: (error as Error).message });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className={styles.stack}>
      <div className={styles.sectionHead}>
        <div>
          <span>DYNAMIC UNDERWRITING FOUNDATION</span>
          <h2>Parameters, formulas and calculated values</h2>
          <p>Keep policy sequence fixed, govern thresholds separately, accept runtime customer data, and produce explainable calculated values.</p>
        </div>
        <div className={styles.heroActions}>
          <button disabled={!canMake} onClick={() => setShowCreate('parameter')}><Plus /> Parameter</button>
          <button disabled={!canMake} onClick={() => setShowCreate('formula')}><Braces /> Formula</button>
        </div>
      </div>

      {showCreate && (
        <div className={styles.inlineForm}>
          <div className={styles.testHeading}>
            <div><span>MAKER DRAFT</span><h3>New {showCreate}</h3></div>
            <button onClick={() => setShowCreate(null)}>Close</button>
          </div>
          <div className={styles.formGrid}>
            <label>Code<input value={createForm.code} onChange={(event) => setCreateForm({ ...createForm, code: event.target.value })} placeholder="MAX_DSR_RATIO" /></label>
            <label>Name<input value={createForm.name} onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })} placeholder="Maximum DSR ratio" /></label>
          </div>
          <label>Typed configuration JSON<textarea rows={9} value={createForm.configuration} onChange={(event) => setCreateForm({ ...createForm, configuration: event.target.value })} /></label>
          <button className={styles.primary} disabled={!createForm.code || !createForm.name} onClick={() => void create()}><Plus /> Create governed draft</button>
        </div>
      )}

      <div className={styles.catalogueGrid}>
        <section>
          <div className={styles.panelTitle}><div><span>POLICY PARAMETERS</span><h3>{activeParameters.length} active thresholds</h3></div><ShieldCheck /></div>
          {parameters.map((item) => <CatalogueCard key={item.id} kind="parameter" item={item} code={item.parameterCode} canMake={canMake} canCheck={canCheck} onGovern={govern} onRevise={revise} />)}
        </section>
        <section>
          <div className={styles.panelTitle}><div><span>FORMULA DEFINITIONS</span><h3>Versioned calculation logic</h3></div><Braces /></div>
          {formulas.map((item) => <CatalogueCard key={item.id} kind="formula" item={item} code={item.formulaCode} canMake={canMake} canCheck={canCheck} onGovern={govern} onRevise={revise} />)}
        </section>
      </div>

      <div className={styles.rmiStudio}>
        <div className={styles.testHeading}>
          <div><span>SIDE-EFFECT-FREE SIMULATOR</span><h3>Recognised Monthly Income (RMI)</h3><small>RMI is the minimum of the six-month median, latest-three-month average, and latest complete month, followed by the governed volatility haircut.</small></div>
          <button className={styles.primary} disabled={running || months.length !== 6} onClick={() => void simulate()}><FlaskConical /> {running ? 'Running…' : 'Run simulation'}</button>
        </div>
        <div className={styles.rmiControls}>
          <label>Currency<input maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} /></label>
          <label className={styles.checkbox}><input type="checkbox" checked={ownerMatched} onChange={(event) => setOwnerMatched(event.target.checked)} /> Statement owner matched</label>
          <label className={styles.checkbox}><input type="checkbox" checked={integrityPassed} onChange={(event) => setIntegrityPassed(event.target.checked)} /> Integrity checks passed</label>
        </div>
        <div className={styles.rmiTable}>
          <table><thead><tr><th>Month</th><th>Total credits</th><th>Loan drawdowns</th><th>Internal transfers</th><th>Other excluded</th><th>Eligible preview</th></tr></thead>
            <tbody>{months.map((item, index) => {
              const eligible = Math.max(0, item.totalCredits - item.loanDrawdowns - item.internalTransfers - item.otherIneligibleCredits);
              const update = (field: keyof MonthInput, value: string | boolean) => setMonths((current) => current.map((month, position) => position === index ? { ...month, [field]: typeof value === 'boolean' ? value : Number(value) } : month));
              return <tr key={item.month}><td><strong>{item.month}</strong><label className={styles.compactCheck}><input type="checkbox" checked={item.complete} onChange={(event) => update('complete', event.target.checked)} /> complete</label></td><td><input type="number" min="0" value={item.totalCredits} onChange={(event) => update('totalCredits', event.target.value)} /></td><td><input type="number" min="0" value={item.loanDrawdowns} onChange={(event) => update('loanDrawdowns', event.target.value)} /></td><td><input type="number" min="0" value={item.internalTransfers} onChange={(event) => update('internalTransfers', event.target.value)} /></td><td><input type="number" min="0" value={item.otherIneligibleCredits} onChange={(event) => update('otherIneligibleCredits', event.target.value)} /></td><td><b>{money(eligible, currency)}</b></td></tr>;
            })}</tbody></table>
        </div>
        {result ? <div className={styles.rmiResult}>
          <article><span>OUTCOME</span><strong>{result.outcome || '—'}</strong><small>{result.reasonCodes?.join(', ') || 'No exception reason'}</small></article>
          <article><span>RECOGNISED MONTHLY INCOME</span><strong>{money(result.recognisedMonthlyIncome, currency)}</strong><small>Haircut {(Number(result.volatilityHaircut || 0) * 100).toFixed(0)}%</small></article>
          <article><span>6-MONTH MEDIAN</span><strong>{money(result.medianSixMonths, currency)}</strong><small>Conservative candidate</small></article>
          <article><span>LATEST 3-MONTH AVERAGE</span><strong>{money(result.averageLatestThreeMonths, currency)}</strong><small>Recent performance</small></article>
          <article><span>LATEST COMPLETE MONTH</span><strong>{money(result.latestCompleteMonth, currency)}</strong><small>Most recent observation</small></article>
          <article><span>VOLATILITY</span><strong>{result.coefficientOfVariation?.toFixed(4) ?? '—'}</strong><small>{result.sideEffects}</small></article>
          <details><summary><Calculator /> Explain calculation trace</summary><pre>{json(result.trace || [])}</pre></details>
        </div> : <div className={styles.rmiEmpty}><Calculator /><span>Enter representative M-Pesa monthly values and run a simulation.</span><small>No evaluation, customer limit, or calculation-audit row is created by simulation.</small></div>}
      </div>
    </div>
  );
}

function CatalogueCard({ kind, item, code, canMake, canCheck, onGovern, onRevise }: {
  kind: 'parameter' | 'formula'; item: CatalogueEntry; code: string; canMake: boolean; canCheck: boolean;
  onGovern: (kind: 'parameter' | 'formula', item: CatalogueEntry, action: string) => Promise<void>;
  onRevise: (kind: 'parameter' | 'formula', item: CatalogueEntry) => Promise<void>;
}) {
  return <article className={styles.catalogueCard}><header><div><strong>{item.name}</strong><code>{code} · v{item.version}</code></div><span className={styles.pill}>{item.status}</span></header><pre>{json(item.configuration)}</pre><footer><small>Maker: {item.makerId || '—'}{item.checkerId ? ` · Checker: ${item.checkerId}` : ''}</small><div className={styles.rowButtons}>{item.status === 'DRAFT' && <button disabled={!canMake} onClick={() => void onGovern(kind, item, 'submit')}><Send /> Submit</button>}{item.status === 'PENDING_APPROVAL' && <><button disabled={!canCheck} onClick={() => void onGovern(kind, item, 'approve')}><CheckCircle2 /> Approve</button><button disabled={!canCheck} onClick={() => void onGovern(kind, item, 'reject')}>Reject</button></>}{item.status === 'APPROVED' && <button disabled={!canCheck} onClick={() => void onGovern(kind, item, 'activate')}><ShieldCheck /> Activate</button>}{['ACTIVE', 'APPROVED', 'SUPERSEDED'].includes(item.status) && <button disabled={!canMake} onClick={() => void onRevise(kind, item)}><CopyPlus /> New revision</button>}</div></footer></article>;
}
