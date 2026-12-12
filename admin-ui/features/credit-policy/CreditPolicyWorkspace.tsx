'use client';

import {
  Activity,
  AlertTriangle,
  Braces,
  CheckCircle2,
  Database,
  FlaskConical,
  Layers3,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
  Workflow,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './CreditPolicyWorkspace.module.css';
import PolicyParametersPanel, {
  type FormulaDefinition,
  type PolicyParameter,
} from './PolicyParametersPanel';

type RequestInit = { method?: string; body?: unknown; headers?: Record<string, string> };
export type CreditPolicyRequest = <T>(route: string, init?: RequestInit) => Promise<T>;
type Profile = { roles?: string[]; permissions?: string[] };
type Tab = 'policies' | 'parameters' | 'providers' | 'groups' | 'approvals' | 'audit';

type PolicySet = {
  id: string; name: string; description?: string; status: string; version: number;
  isDefault?: boolean; makerId?: string; checkerId?: string; activationAt?: string;
  expiresAt?: string; updatedAt?: string; policies?: Policy[]; grids?: Grid[];
};
type Policy = {
  id: string; name: string; priority: number; version: number; enabled: boolean;
  scope: Record<string, unknown>; outcome: { decision: string; creditLimitAmount: number; currencyCode: string };
};
type Grid = { id: string; name: string; productCode: string; channelCode: string; customerTypes: string[]; cells: unknown[]; version: number };
type Approval = {
  id: string; resourceType: string; resourceId: string; actionType: string; status: string;
  makerId: string; checkerId?: string; submittedAt: string; comment?: string;
};
type Provider = {
  id: string; providerCode: string; name: string; status: string; version: number;
  makerId?: string; checkerId?: string; configuration: Record<string, unknown>;
};
type CustomerGroup = {
  id: string; name: string; description?: string; policySetId: string; status: string;
  version: number; activationAt: string; expiresAt: string; memberCount?: number; makerId?: string;
};
type Evaluation = {
  id: string; requestId: string; msisdn?: string; productCode: string; channelCode: string;
  bankCode: string; status: string; decision?: string; creditLimitAmount?: string; createdAt: string;
};
type IntegrationAttempt = {
  id: string; evaluationId: string; integrationType: string; providerCode: string;
  attemptNumber: number; outcome: string; httpStatus?: number; durationMs?: number; createdAt: string;
};
type SimulationResult = Record<string, unknown>;

const providerTemplate = {
  method: 'POST', baseUrl: 'https://api.provider.example', path: '/v1/decision',
  authentication: { type: 'BEARER', tokenReference: 'env:PROVIDER_TOKEN' },
  timeoutMs: 5000, retry: { maximumAttempts: 2, delayMs: 250 }, successHttpCodes: [200],
};

const json = (value: unknown) => JSON.stringify(value, null, 2);
const parseJson = <T,>(value: string, label: string): T => {
  try { return JSON.parse(value) as T; }
  catch { throw new Error(`${label} must be valid JSON.`); }
};
const requestKey = () => crypto.randomUUID();
const dateTimeLocal = (offsetDays = 0) => {
  const value = new Date(Date.now() + offsetDays * 86400000);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
};
const iso = (value: string) => new Date(value).toISOString();

export default function CreditPolicyWorkspace({ request, profile }: { request: CreditPolicyRequest; profile: Profile }) {
  const [tab, setTab] = useState<Tab>('policies');
  const [sets, setSets] = useState<PolicySet[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [selected, setSelected] = useState<PolicySet | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [parameters, setParameters] = useState<PolicyParameter[]>([]);
  const [formulas, setFormulas] = useState<FormulaDefinition[]>([]);
  const [groups, setGroups] = useState<CustomerGroup[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [attempts, setAttempts] = useState<IntegrationAttempt[]>([]);
  const [busy, setBusy] = useState('load');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const canMake = profile.roles?.includes('super_admin') || profile.permissions?.includes('credit_rules.make');
  const canCheck = profile.roles?.includes('super_admin') || profile.permissions?.includes('credit_rules.check');

  const pendingForSelected = useMemo(() => approvals.find((item) => item.resourceId === selectedId && item.status === 'PENDING'), [approvals, selectedId]);

  const load = useCallback(async () => {
    setBusy('load');
    try {
      const [setResult, providerResult, parameterResult, formulaResult, groupResult, approvalResult, evaluationResult, attemptResult] = await Promise.all([
        request<{ items: PolicySet[] }>('/admin/operations/credit-policy/policy-sets?limit=100'),
        request<Provider[]>('/admin/operations/credit-policy/external-api-providers'),
        request<PolicyParameter[]>('/admin/operations/credit-policy/policy-parameters'),
        request<FormulaDefinition[]>('/admin/operations/credit-policy/formula-definitions'),
        request<CustomerGroup[]>('/admin/operations/credit-policy/customer-groups?limit=100'),
        request<{ items?: Approval[] } | Approval[]>('/admin/operations/credit-policy/approval-requests?limit=100'),
        request<Evaluation[]>('/admin/operations/credit-policy/audit/evaluations?limit=50'),
        request<IntegrationAttempt[]>('/admin/operations/credit-policy/audit/integrations'),
      ]);
      const policySets = (setResult.items || []).filter((item) => item.status !== 'DEACTIVATED');
      setSets(policySets);
      setProviders(providerResult || []);
      setParameters(parameterResult || []);
      setFormulas(formulaResult || []);
      setGroups(groupResult || []);
      setApprovals(Array.isArray(approvalResult) ? approvalResult : approvalResult.items || []);
      setEvaluations(evaluationResult || []);
      setAttempts(attemptResult || []);
      setSelectedId((current) => current || policySets[0]?.id || '');
      setNotice(null);
    } catch (error) { setNotice({ tone: 'error', text: (error as Error).message }); }
    finally { setBusy(''); }
  }, [request]);

  const loadSelected = useCallback(async (id: string) => {
    if (!id) { setSelected(null); return; }
    try { setSelected(await request<PolicySet>(`/admin/operations/credit-policy/policy-sets/${id}`)); }
    catch (error) { setNotice({ tone: 'error', text: (error as Error).message }); }
  }, [request]);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { const timer = window.setTimeout(() => void loadSelected(selectedId), 0); return () => window.clearTimeout(timer); }, [loadSelected, selectedId]);

  const mutate = async <T,>(label: string, route: string, body: unknown, after?: (value: T) => void) => {
    setBusy(label);
    try {
      const value = await request<T>(route, { method: 'POST', body, headers: { 'idempotency-key': requestKey() } });
      after?.(value);
      setNotice({ tone: 'success', text: `${label} completed successfully.` });
      await load();
      if (selectedId) await loadSelected(selectedId);
    } catch (error) { setNotice({ tone: 'error', text: (error as Error).message }); }
    finally { setBusy(''); }
  };

  const policyAction = async (action: string) => {
    if (!selected) return;
    if (action === 'approve' || action === 'reject') {
      if (!pendingForSelected) { setNotice({ tone: 'error', text: 'No pending approval request exists for this policy set.' }); return; }
      await mutate(action, `/admin/operations/credit-policy/policy-sets/${selected.id}/${action}`, {
        version: selected.version, approvalRequestId: pendingForSelected.id,
        comment: `${action} from Finify Admin`,
      });
      return;
    }
    if (action === 'schedule-activation') {
      await mutate('activation request', `/admin/operations/credit-policy/policy-sets/${selected.id}/schedule-activation`, {
        version: selected.version, activationAt: new Date().toISOString(), makeDefault: true,
        comment: 'Activate as the default policy set from Finify Admin',
      });
      return;
    }
    await mutate(action, `/admin/operations/credit-policy/policy-sets/${selected.id}/${action}`, {
      version: selected.version, comment: `${action} from Finify Admin`,
    });
  };

  return (
    <section className={styles.workspace}>
      <header className={styles.hero}>
        <div><span>CREDIT / GOVERNED POLICY CONTROL</span><h1>Decision policy studio</h1>
          <p>Configure score-decile rules, customer segments, bureau and external data, underwriting grids, pilots and controlled customer groups.</p></div>
        <div className={styles.heroActions}><button onClick={() => void load()} disabled={Boolean(busy)}><RefreshCw /> Refresh</button>
          {tab === 'policies' && <button className={styles.primary} onClick={() => setShowCreate(true)} disabled={!canMake}><Plus /> New policy set</button>}</div>
      </header>

      {notice && <div className={`${styles.notice} ${styles[notice.tone]}`}>{notice.tone === 'error' ? <AlertTriangle /> : <CheckCircle2 />}{notice.text}</div>}
      <nav className={styles.tabs}>
        <TabButton active={tab === 'policies'} onClick={() => setTab('policies')} icon={<Workflow />} label="Policies" count={sets.length} />
        <TabButton active={tab === 'parameters'} onClick={() => setTab('parameters')} icon={<Braces />} label="Parameters & formulas" count={parameters.filter((item) => item.status === 'ACTIVE').length + formulas.filter((item) => item.status === 'ACTIVE').length} />
        <TabButton active={tab === 'providers'} onClick={() => setTab('providers')} icon={<Database />} label="API providers" count={providers.length} />
        <TabButton active={tab === 'groups'} onClick={() => setTab('groups')} icon={<Users />} label="Customer groups" count={groups.length} />
        <TabButton active={tab === 'approvals'} onClick={() => setTab('approvals')} icon={<ShieldCheck />} label="Approvals" count={approvals.filter((x) => x.status === 'PENDING').length} />
        <TabButton active={tab === 'audit'} onClick={() => setTab('audit')} icon={<Activity />} label="Execution audit" count={evaluations.length} />
      </nav>

      {busy === 'load' && <div className={styles.loading}><LoaderCircle /> Loading governed credit controls…</div>}
      {tab === 'policies' && <PoliciesPanel sets={sets} selected={selected} selectedId={selectedId} onSelect={setSelectedId}
        canMake={Boolean(canMake)} canCheck={Boolean(canCheck)} pending={pendingForSelected} busy={busy}
        providers={providers} request={request} reload={async () => { await load(); await loadSelected(selectedId); }} notify={setNotice} action={policyAction} />}
      {tab === 'parameters' && <PolicyParametersPanel parameters={parameters} formulas={formulas} canMake={Boolean(canMake)} canCheck={Boolean(canCheck)} request={request} reload={load} notify={setNotice} />}
      {tab === 'providers' && <ProvidersPanel providers={providers} canMake={Boolean(canMake)} canCheck={Boolean(canCheck)} request={request} reload={load} notify={setNotice} />}
      {tab === 'groups' && <GroupsPanel groups={groups} sets={sets} canMake={Boolean(canMake)} canCheck={Boolean(canCheck)} request={request} reload={load} notify={setNotice} />}
      {tab === 'approvals' && <ApprovalsPanel approvals={approvals} sets={sets} onOpen={(id) => { setSelectedId(id); setTab('policies'); }} />}
      {tab === 'audit' && <AuditPanel evaluations={evaluations} attempts={attempts} />}
      {showCreate && <CreatePolicySetDrawer request={request} onClose={() => setShowCreate(false)} onCreated={async (item) => { setShowCreate(false); await load(); setSelectedId(item.id); }} />}
    </section>
  );
}

function TabButton({ active, onClick, icon, label, count }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; count: number }) {
  return <button className={active ? styles.activeTab : ''} onClick={onClick}>{icon}<span>{label}</span><b>{count}</b></button>;
}

function PoliciesPanel({ sets, selected, selectedId, onSelect, canMake, canCheck, pending, busy, providers, request, reload, notify, action }: {
  sets: PolicySet[]; selected: PolicySet | null; selectedId: string; onSelect: (id: string) => void; canMake: boolean; canCheck: boolean;
  pending?: Approval; busy: string; providers: Provider[]; request: CreditPolicyRequest; reload: () => Promise<void>;
  notify: (notice: { tone: 'success' | 'error'; text: string }) => void; action: (action: string) => Promise<void>;
}) {
  const [policyForm, setPolicyForm] = useState({ name: '', priority: '1', productCode: 'UGA_RETAIL_CREDIT', channelCode: 'APP', customerTypes: 'NEW,REPEAT,DORMANT', decision: 'APPROVE', limit: '1000000', currency: 'UGX' });
  const [gridJson, setGridJson] = useState(json([{ bureauSegment: 'BUREAU_PASS_1', scoreGrades: [1, 2], decision: 'APPROVE', creditLimitAmount: 2000000, currencyCode: 'UGX' }]));
  const [externalForm, setExternalForm] = useState({ policyId: '', alias: 'profile', providerCode: '', sequence: '1', requestMapping: json({ body: { msisdn: { source: 'request.msisdn' }, bankCode: { source: 'request.bankCode' }, scoreGrade: { source: 'score.scoreGrade' } } }), responseMapping: json([{ fieldCode: 'EXTERNAL_RISK', sourcePath: 'data.customer.externalRisk', dataType: 'NUMBER', defaultValue: 999 }]), conditions: json([{ field: 'external.profile.EXTERNAL_RISK', comparison: '<=', value: 20 }]) });
  const [controlForm, setControlForm] = useState({ policyId: '', fieldCode: 'CHURN_SCORE', comparison: 'BETWEEN', value: '[1,3]', missingDefault: '10', bureauCriteria: json([{ fieldCode: 'CURRENT_DPD', comparison: '<', value: 30, missingValueDefault: 999 }]), maximumUniqueCustomers: '100' });
  const [showPolicy, setShowPolicy] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showExternal, setShowExternal] = useState(false);
  const [showControl, setShowControl] = useState<'condition' | 'bureau' | 'pilot' | null>(null);
  const [showSimulation, setShowSimulation] = useState(false);
  const [simulationInput, setSimulationInput] = useState({
    msisdn: '+256700000001', bankCode: 'TEST_BANK', productCode: 'UGA_RETAIL_CREDIT',
    channelCode: 'APP', customerType: 'NEW', scoreGrade: '2', churnValue: '3', bureauSegment: 'BUREAU_PASS_1',
  });
  const [simulationResult, setSimulationResult] = useState<SimulationResult | null>(null);
  const draft = selected?.status === 'DRAFT';
  const write = async (route: string, body: unknown, method = 'POST') => {
    try {
      await request(route, { method, body, headers: { 'idempotency-key': requestKey() } });
      notify({ tone: 'success', text: 'Draft updated.' }); await reload();
      return true;
    } catch (error) { notify({ tone: 'error', text: (error as Error).message }); return false; }
  };
  const addPolicy = async () => {
    if (!selected) return;
    const saved = await write(`/admin/operations/credit-policy/policy-sets/${selected.id}/policies`, {
      name: policyForm.name, priority: Number(policyForm.priority), enabled: true,
      scope: { productCodes: [policyForm.productCode], channelCodes: [policyForm.channelCode], customerTypes: policyForm.customerTypes.split(',').map((x) => x.trim()).filter(Boolean) },
      outcome: { decision: policyForm.decision, creditLimitAmount: Number(policyForm.limit), currencyCode: policyForm.currency },
    });
    if (saved) setShowPolicy(false);
  };
  const addGrid = async () => {
    if (!selected) return;
    try {
      const cells = parseJson<Array<Record<string, unknown>>>(gridJson, 'Grid cells');
      const saved = await write(`/admin/operations/credit-policy/policy-sets/${selected.id}/grids`, {
        name: `${policyForm.channelCode} ${policyForm.customerTypes.split(',')[0]} underwriting grid`, productCode: policyForm.productCode,
        channelCode: policyForm.channelCode, customerTypes: policyForm.customerTypes.split(',').map((x) => x.trim()).filter(Boolean), cells,
      });
      if (saved) setShowGrid(false);
    } catch (error) { notify({ tone: 'error', text: (error as Error).message }); }
  };
  const addExternalCall = async () => {
    if (!selected || !externalForm.policyId) return;
    try {
      const saved = await write(`/admin/operations/credit-policy/policy-sets/${selected.id}/policies/${externalForm.policyId}/external-calls`, {
        version: 1, alias: externalForm.alias, providerCode: externalForm.providerCode,
        sequence: Number(externalForm.sequence), callWhen: {},
        requestMapping: parseJson(externalForm.requestMapping, 'Request mapping'),
        responseMapping: parseJson(externalForm.responseMapping, 'Response mapping'),
        conditions: parseJson(externalForm.conditions, 'External conditions'),
        noDataOutcome: 'SKIP_POLICY', technicalFailureOutcome: 'ERROR', enabled: true,
      }, 'PUT');
      if (saved) setShowExternal(false);
    } catch (error) { notify({ tone: 'error', text: (error as Error).message }); }
  };
  const addControl = async () => {
    if (!selected || !controlForm.policyId || !showControl) return;
    try {
      const base = `/admin/operations/credit-policy/policy-sets/${selected.id}/policies/${controlForm.policyId}`;
      const value = parseJson(controlForm.value, 'Condition value');
      if (showControl === 'condition') {
        const saved = await write(`${base}/conditions`, { version: 1, expression: { fieldCode: controlForm.fieldCode, comparison: controlForm.comparison, value, missingValueDefault: Number(controlForm.missingDefault) } });
        if (saved) setShowControl(null);
      } else if (showControl === 'bureau') {
        const saved = await write(`${base}/bureau-rule`, { version: 1, callWhen: {}, criteria: parseJson(controlForm.bureauCriteria, 'Bureau criteria'), noBureauOutcome: 'SKIP_POLICY', technicalFailureOutcome: 'ERROR' }, 'PUT');
        if (saved) setShowControl(null);
      } else {
        const saved = await write(`${base}/pilot`, { version: 1, enabled: true, maximumUniqueCustomers: Number(controlForm.maximumUniqueCustomers), eligibility: {}, afterLimitOutcome: 'SKIP_POLICY' }, 'PUT');
        if (saved) setShowControl(null);
      }
    } catch (error) { notify({ tone: 'error', text: (error as Error).message }); }
  };
  const simulatePolicy = async () => {
    if (!selected) return;
    try {
      const result = await request<SimulationResult>(`/admin/operations/credit-policy/policy-sets/${selected.id}/simulations`, {
        method: 'POST',
        body: {
          simulationRequestId: requestKey(), policySetVersion: selected.version,
          customer: { msisdn: simulationInput.msisdn },
          context: {
            productCode: simulationInput.productCode, channelCode: simulationInput.channelCode,
            customerType: simulationInput.customerType, bankCode: simulationInput.bankCode,
          },
          score: {
            scoreGrade: Number(simulationInput.scoreGrade), modelDecile: Number(simulationInput.scoreGrade),
            churnValue: Number(simulationInput.churnValue),
          },
          bureau: { segment: simulationInput.bureauSegment, fields: {} },
        },
      });
      setSimulationResult(result);
      notify({ tone: 'success', text: 'Policy dry-run completed without changing a customer limit.' });
    } catch (error) { notify({ tone: 'error', text: (error as Error).message }); }
  };
  return <div className={styles.policyLayout}>
    <aside className={styles.rail}><div className={styles.railHead}><span>POLICY SETS</span><b>{sets.length}</b></div>
      {sets.map((item) => <button key={item.id} className={item.id === selectedId ? styles.selectedRecord : ''} onClick={() => onSelect(item.id)}>
        <span>{item.isDefault ? <ShieldCheck /> : <Layers3 />}{item.status.replaceAll('_', ' ')}</span><strong>{item.name}</strong><small>v{item.version} · {item.description || 'No description'}</small>
      </button>)}{!sets.length && <p className={styles.empty}>No policy sets configured.</p>}</aside>
    <main className={styles.policyMain}>{selected ? <>
      <div className={styles.policyHeader}><div><span>POLICY SET / VERSION {selected.version}</span><h2>{selected.name}</h2><p>{selected.description || 'No description provided.'}</p></div>
        <div className={styles.statusBlock}><i className={styles[selected.status.toLowerCase()] || ''} /><strong>{selected.status.replaceAll('_', ' ')}</strong><small>{selected.isDefault ? 'GLOBAL DEFAULT' : 'SELECTIVE POLICY'}</small></div></div>
      <div className={styles.actionBar}>
        {draft && <><button disabled={!canMake || Boolean(busy)} onClick={() => setShowPolicy(!showPolicy)}><Plus /> Add policy</button><button disabled={!canMake || Boolean(busy)} onClick={() => setShowGrid(!showGrid)}><Braces /> Add grid</button><button disabled={!canMake || Boolean(busy) || !selected.policies?.length} onClick={() => setShowControl('condition')}><Workflow /> Add condition</button><button disabled={!canMake || Boolean(busy) || !selected.policies?.length} onClick={() => setShowControl('bureau')}><ShieldCheck /> Bureau rule</button><button disabled={!canMake || Boolean(busy) || !selected.policies?.length} onClick={() => setShowControl('pilot')}><FlaskConical /> Pilot</button><button disabled={!canMake || Boolean(busy) || !selected.policies?.length || !providers.length} onClick={() => setShowExternal(!showExternal)}><Database /> Add API call</button>{!pending && <button className={styles.primary} disabled={!canMake || Boolean(busy)} onClick={() => void action('submit')}><Send /> Submit</button>}</>}
        {pending && <><button className={styles.primary} disabled={!canCheck || Boolean(busy)} onClick={() => void action('approve')}><ShieldCheck /> Approve {pending.actionType.toLowerCase().replaceAll('_', ' ')}</button><button disabled={!canCheck || Boolean(busy)} onClick={() => void action('reject')}><AlertTriangle /> Reject</button></>}
        {selected.status === 'APPROVED' && !pending && <button className={styles.primary} disabled={!canMake || Boolean(busy)} onClick={() => void action('schedule-activation')}><Play /> Activate as default</button>}
        <button disabled={Boolean(busy)} onClick={() => setShowSimulation(!showSimulation)}><FlaskConical /> Simulate policy</button>
      </div>
      {showSimulation && <section className={styles.policySimulator}><div className={styles.simulatorInput}><span><Play /> LIVE POLICY SIMULATION</span><label>MSISDN<input value={simulationInput.msisdn} onChange={(e) => setSimulationInput({ ...simulationInput, msisdn: e.target.value })} /></label><label>Bank code<input value={simulationInput.bankCode} onChange={(e) => setSimulationInput({ ...simulationInput, bankCode: e.target.value.toUpperCase() })} /></label><label>Product<input value={simulationInput.productCode} onChange={(e) => setSimulationInput({ ...simulationInput, productCode: e.target.value.toUpperCase() })} /></label><label>Channel<select value={simulationInput.channelCode} onChange={(e) => setSimulationInput({ ...simulationInput, channelCode: e.target.value })}><option>APP</option><option>USSD</option><option>WEB</option></select></label><label>Customer type<select value={simulationInput.customerType} onChange={(e) => setSimulationInput({ ...simulationInput, customerType: e.target.value })}><option>NEW</option><option>REPEAT</option><option>DORMANT</option></select></label><div className={styles.simulatorPair}><label>Score grade<input type="number" min="1" max="10" value={simulationInput.scoreGrade} onChange={(e) => setSimulationInput({ ...simulationInput, scoreGrade: e.target.value })} /></label><label>Churn<input type="number" min="1" max="10" value={simulationInput.churnValue} onChange={(e) => setSimulationInput({ ...simulationInput, churnValue: e.target.value })} /></label></div><label>Bureau segment<select value={simulationInput.bureauSegment} onChange={(e) => setSimulationInput({ ...simulationInput, bureauSegment: e.target.value })}><option>BUREAU_PASS_1</option><option>BUREAU_PASS_2</option><option>BUREAU_PASS_3</option><option>NO_BUREAU</option><option>BUREAU_FAIL</option></select></label><button className={styles.primary} onClick={() => void simulatePolicy()}><Play /> Run policy</button><small>No API calls, stored decision, or limit change.</small></div><div className={styles.simulatorResults}><div><span>POLICY MATCH</span><strong>{simulationResult?.matchedPolicyId ? 'CONFIRMED' : simulationResult ? 'NO MATCH' : '—'}</strong></div><div><span>DECISION</span><strong className={simulationResult?.decision === 'APPROVE' ? styles.positive : ''}>{String(simulationResult?.decision ?? '—')}</strong></div><div><span>MAXIMUM LIMIT</span><strong>{simulationResult ? `${Number(simulationResult.creditLimitAmount || 0).toLocaleString()} ${String(simulationResult.currencyCode || '')}` : '—'}</strong></div><div><span>POLICY SET VERSION</span><strong>{String(simulationResult?.policySetVersion ?? selected.version)}</strong></div></div><div className={styles.simulatorTrace}>{simulationResult ? <><div><b>01</b><span><strong>Scope resolution</strong><small>{simulationInput.channelCode} · {simulationInput.customerType} · grade {simulationInput.scoreGrade}</small></span><i>PASS</i></div><div><b>02</b><span><strong>Priority match</strong><small>{String(simulationResult.matchedPolicyId || 'Default decline')}</small></span><i>{simulationResult.matchedPolicyId ? 'MATCH' : 'FALLBACK'}</i></div><div><b>03</b><span><strong>Outcome preview</strong><small>Side effects: {String(simulationResult.sideEffects)}</small></span><i>DONE</i></div></> : <div className={styles.emptyTrace}><FlaskConical /><span>Run a sample customer to illuminate the policy path.</span></div>}</div></section>}
      {showPolicy && <div className={styles.inlineForm}><h3>Add priority policy</h3><div className={styles.formGrid}>
        <label>Name<input value={policyForm.name} onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })} /></label>
        <label>Priority<input type="number" min="1" value={policyForm.priority} onChange={(e) => setPolicyForm({ ...policyForm, priority: e.target.value })} /></label>
        <label>Product code<input value={policyForm.productCode} onChange={(e) => setPolicyForm({ ...policyForm, productCode: e.target.value.toUpperCase() })} /></label>
        <label>Channel<select value={policyForm.channelCode} onChange={(e) => setPolicyForm({ ...policyForm, channelCode: e.target.value })}><option>APP</option><option>USSD</option><option>WEB</option><option>ALL</option></select></label>
        <label>Customer types<input value={policyForm.customerTypes} onChange={(e) => setPolicyForm({ ...policyForm, customerTypes: e.target.value.toUpperCase() })} /></label>
        <label>Decision<select value={policyForm.decision} onChange={(e) => setPolicyForm({ ...policyForm, decision: e.target.value })}><option>APPROVE</option><option>DECLINE</option></select></label>
        <label>Maximum limit<input type="number" min="0" value={policyForm.limit} onChange={(e) => setPolicyForm({ ...policyForm, limit: e.target.value })} /></label>
        <label>Currency<input maxLength={3} value={policyForm.currency} onChange={(e) => setPolicyForm({ ...policyForm, currency: e.target.value.toUpperCase() })} /></label>
      </div><button className={styles.primary} disabled={!policyForm.name} onClick={() => void addPolicy()}><CheckCircle2 /> Add to draft</button></div>}
      {showGrid && <div className={styles.inlineForm}><h3>Add underwriting grid</h3><label>Grid cells JSON<textarea rows={8} value={gridJson} onChange={(e) => setGridJson(e.target.value)} /></label><button className={styles.primary} onClick={() => void addGrid()}><CheckCircle2 /> Add grid</button></div>}
      {showExternal && <div className={styles.inlineForm}><h3>Attach external decision API</h3><div className={styles.formGrid}>
        <label>Policy<select value={externalForm.policyId} onChange={(e) => setExternalForm({ ...externalForm, policyId: e.target.value })}><option value="">Select policy</option>{selected.policies?.map((policy) => <option key={policy.id} value={policy.id}>{policy.priority} · {policy.name}</option>)}</select></label>
        <label>Provider<select value={externalForm.providerCode} onChange={(e) => setExternalForm({ ...externalForm, providerCode: e.target.value })}><option value="">Select active provider</option>{providers.filter((provider) => provider.status === 'ACTIVE').map((provider) => <option key={provider.id} value={provider.providerCode}>{provider.providerCode} · {provider.name}</option>)}</select></label>
        <label>Result alias<input value={externalForm.alias} onChange={(e) => setExternalForm({ ...externalForm, alias: e.target.value.replace(/[^a-zA-Z0-9_-]/g, '') })} /></label>
        <label>Sequence<input type="number" min="1" value={externalForm.sequence} onChange={(e) => setExternalForm({ ...externalForm, sequence: e.target.value })} /></label>
      </div><label>Request mapping<textarea rows={7} value={externalForm.requestMapping} onChange={(e) => setExternalForm({ ...externalForm, requestMapping: e.target.value })} /></label><label>Response mapping<textarea rows={8} value={externalForm.responseMapping} onChange={(e) => setExternalForm({ ...externalForm, responseMapping: e.target.value })} /></label><label>Conditions using external.&lt;alias&gt;.&lt;field&gt;<textarea rows={7} value={externalForm.conditions} onChange={(e) => setExternalForm({ ...externalForm, conditions: e.target.value })} /></label><button className={styles.primary} disabled={!externalForm.policyId || !externalForm.providerCode || !externalForm.alias} onClick={() => void addExternalCall()}><CheckCircle2 /> Attach governed API call</button></div>}
      {showControl && <div className={styles.inlineForm}><h3>{showControl === 'condition' ? 'Add decision condition' : showControl === 'bureau' ? 'Configure bureau criteria' : 'Configure unique-customer pilot'}</h3><div className={styles.formGrid}><label>Policy<select value={controlForm.policyId} onChange={(e) => setControlForm({ ...controlForm, policyId: e.target.value })}><option value="">Select policy</option>{selected.policies?.map((policy) => <option key={policy.id} value={policy.id}>{policy.priority} · {policy.name}</option>)}</select></label>{showControl === 'condition' && <><label>Field code<input value={controlForm.fieldCode} onChange={(e) => setControlForm({ ...controlForm, fieldCode: e.target.value.toUpperCase() })} /></label><label>Comparison<select value={controlForm.comparison} onChange={(e) => setControlForm({ ...controlForm, comparison: e.target.value })}><option>BETWEEN</option><option>=</option><option>&lt;</option><option>&lt;=</option><option>&gt;</option><option>&gt;=</option><option>IN</option></select></label><label>Missing-value default<input value={controlForm.missingDefault} onChange={(e) => setControlForm({ ...controlForm, missingDefault: e.target.value })} /></label></>}{showControl === 'pilot' && <label>Maximum unique customers<input type="number" min="1" value={controlForm.maximumUniqueCustomers} onChange={(e) => setControlForm({ ...controlForm, maximumUniqueCustomers: e.target.value })} /></label>}</div>{showControl === 'condition' && <label>Comparison value as JSON<input value={controlForm.value} onChange={(e) => setControlForm({ ...controlForm, value: e.target.value })} /></label>}{showControl === 'bureau' && <label>Bureau criteria JSON<textarea rows={9} value={controlForm.bureauCriteria} onChange={(e) => setControlForm({ ...controlForm, bureauCriteria: e.target.value })} /></label>}<button className={styles.primary} disabled={!controlForm.policyId} onClick={() => void addControl()}><CheckCircle2 /> Save {showControl}</button></div>}
      <div className={styles.metrics}><article><Workflow /><span>Policies</span><strong>{selected.policies?.length || 0}</strong></article><article><Braces /><span>Underwriting grids</span><strong>{selected.grids?.length || 0}</strong></article><article><ShieldCheck /><span>Approval</span><strong>{pending ? pending.actionType : 'CLEAR'}</strong></article></div>
      <div className={styles.cards}><section><div className={styles.panelTitle}><div><span>EXECUTION ORDER</span><h3>Policies</h3></div><Workflow /></div>
        {selected.policies?.map((policy) => <article className={styles.policyCard} key={policy.id}><b>{String(policy.priority).padStart(2, '0')}</b><div><strong>{policy.name}</strong><span>{policy.outcome.decision} · {Number(policy.outcome.creditLimitAmount).toLocaleString()} {policy.outcome.currencyCode}</span><small>{Object.entries(policy.scope).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : String(value)}`).join(' · ')}</small></div></article>)}
        {!selected.policies?.length && <p className={styles.empty}>Add the first policy to this draft.</p>}</section>
        <section><div className={styles.panelTitle}><div><span>RESOLUTION HIERARCHY</span><h3>Underwriting grids</h3></div><Layers3 /></div>
        {selected.grids?.map((grid) => <article className={styles.gridCard} key={grid.id}><strong>{grid.name}</strong><span>{grid.productCode} / {grid.channelCode}</span><small>{grid.customerTypes.join(', ')} · {grid.cells.length} cells</small></article>)}
        {!selected.grids?.length && <p className={styles.empty}>Customer-status → channel → default grids appear here.</p>}</section></div>
    </> : <div className={styles.emptyState}><Workflow /><h2>Select or create a policy set</h2><p>The selected governed policy will appear here.</p></div>}</main>
  </div>;
}

function ProvidersPanel({ providers, canMake, canCheck, request, reload, notify }: { providers: Provider[]; canMake: boolean; canCheck: boolean; request: CreditPolicyRequest; reload: () => Promise<void>; notify: (notice: { tone: 'success' | 'error'; text: string }) => void }) {
  const [form, setForm] = useState({ providerCode: '', name: '', configuration: json(providerTemplate) });
  const [open, setOpen] = useState(false);
  const [testProvider, setTestProvider] = useState<Provider | null>(null);
  const [testInput, setTestInput] = useState({
    context: json({
      request: { msisdn: '+256700000001', bankCode: 'TEST_BANK' },
      score: { scoreGrade: 2 }, customer: { customerType: 'NEW', fields: {} }, external: {},
    }),
    requestMapping: json({ body: { msisdn: { source: 'request.msisdn' }, bankCode: { source: 'request.bankCode' }, scoreGrade: { source: 'score.scoreGrade' } } }),
    responseMapping: json([{ fieldCode: 'EXTERNAL_RISK', sourcePath: 'data.customer.externalRisk', dataType: 'NUMBER', defaultValue: 999 }]),
  });
  const [testResult, setTestResult] = useState<SimulationResult | null>(null);
  const send = async (route: string, body: unknown) => {
    try { await request(route, { method: 'POST', body, headers: { 'idempotency-key': requestKey() } }); notify({ tone: 'success', text: 'Provider governance updated.' }); await reload(); }
    catch (error) { notify({ tone: 'error', text: (error as Error).message }); }
  };
  const create = async () => {
    try { await send('/admin/operations/credit-policy/external-api-providers', { providerCode: form.providerCode, name: form.name, configuration: parseJson(form.configuration, 'Provider configuration') }); setOpen(false); }
    catch (error) { notify({ tone: 'error', text: (error as Error).message }); }
  };
  const testApi = async () => {
    if (!testProvider) return;
    try {
      const context = parseJson<Record<string, Record<string, unknown>>>(testInput.context, 'Test context');
      const result = await request<SimulationResult>(`/admin/operations/credit-policy/external-api-providers/${testProvider.id}/simulations`, {
        method: 'POST',
        body: {
          request: context.request || {}, score: context.score || {}, customer: context.customer || {}, external: context.external || {},
          requestMapping: parseJson(testInput.requestMapping, 'Request mapping'),
          responseMapping: parseJson(testInput.responseMapping, 'Response mapping'),
        },
      });
      setTestResult(result);
      notify({ tone: 'success', text: 'Live API test completed. No credit decision or limit was changed.' });
    } catch (error) { notify({ tone: 'error', text: (error as Error).message }); }
  };
  return <div className={styles.stack}><div className={styles.sectionHead}><div><span>PROVIDER-NEUTRAL CONNECTORS</span><h2>External decision APIs</h2><p>Credentials remain secret references; raw secrets are never stored in policy configuration.</p></div><button className={styles.primary} disabled={!canMake} onClick={() => setOpen(!open)}><Plus /> Add provider</button></div>
    {open && <div className={styles.inlineForm}><div className={styles.formGrid}><label>Provider code<input value={form.providerCode} onChange={(e) => setForm({ ...form, providerCode: e.target.value.toUpperCase() })} /></label><label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label></div><label>Connector configuration<textarea rows={14} value={form.configuration} onChange={(e) => setForm({ ...form, configuration: e.target.value })} /></label><button className={styles.primary} onClick={() => void create()}><CheckCircle2 /> Create draft provider</button></div>}
    {testProvider && <div className={styles.inlineForm}><div className={styles.testHeading}><div><span>CONTROLLED LIVE CALL</span><h3>Test {testProvider.providerCode}</h3></div><small>This calls the configured endpoint and returns only mapped fields, HTTP status and timing. It does not create a credit decision or change a customer limit.</small></div><label>Test context JSON<textarea rows={10} value={testInput.context} onChange={(e) => setTestInput({ ...testInput, context: e.target.value })} /></label><div className={styles.formGrid}><label>Request mapping<textarea rows={11} value={testInput.requestMapping} onChange={(e) => setTestInput({ ...testInput, requestMapping: e.target.value })} /></label><label>Response mapping<textarea rows={11} value={testInput.responseMapping} onChange={(e) => setTestInput({ ...testInput, responseMapping: e.target.value })} /></label></div><div className={styles.rowButtons}><button className={styles.primary} onClick={() => void testApi()}><Play /> Run real API test</button><button onClick={() => { setTestProvider(null); setTestResult(null); }}>Close</button></div>{testResult && <div className={styles.resultPanel}><span>LIVE TEST RESULT</span><pre>{json(testResult)}</pre></div>}</div>}
    <div className={styles.providerGrid}>{providers.map((provider) => <article className={styles.providerCard} key={provider.id}><header><Database /><div><span>{provider.providerCode}</span><h3>{provider.name}</h3></div><b>{provider.status}</b></header><pre>{json(provider.configuration)}</pre><footer><small>v{provider.version} · maker {provider.makerId || '—'}</small><div>
      <button disabled={!canMake && !canCheck} onClick={() => { setTestProvider(provider); setTestResult(null); }}><Play /> Test API</button>
      {provider.status === 'DRAFT' && <button disabled={!canMake} onClick={() => void send(`/admin/operations/credit-policy/external-api-providers/${provider.id}/submit`, { version: provider.version, comment: 'Submit from Finify Admin' })}><Send /> Submit</button>}
      {provider.status === 'PENDING_APPROVAL' && <button disabled={!canCheck} onClick={() => void send(`/admin/operations/credit-policy/external-api-providers/${provider.id}/approve`, { version: provider.version, comment: 'Approve from Finify Admin' })}><ShieldCheck /> Approve</button>}
      {provider.status === 'APPROVED' && <button disabled={!canMake} onClick={() => void send(`/admin/operations/credit-policy/external-api-providers/${provider.id}/schedule-activation`, { version: provider.version, comment: 'Activate from Finify Admin' })}><Play /> Activate</button>}
    </div></footer></article>)}{!providers.length && <p className={styles.empty}>No generic external API providers configured.</p>}</div></div>;
}

function GroupsPanel({ groups, sets, canMake, canCheck, request, reload, notify }: { groups: CustomerGroup[]; sets: PolicySet[]; canMake: boolean; canCheck: boolean; request: CreditPolicyRequest; reload: () => Promise<void>; notify: (notice: { tone: 'success' | 'error'; text: string }) => void }) {
  const [form, setForm] = useState({ name: '', description: '', policySetId: '', activationAt: dateTimeLocal(), expiresAt: dateTimeLocal(30), msisdns: '' });
  const [open, setOpen] = useState(false);
  const send = async (route: string, body: unknown, method = 'POST') => {
    try { const result = await request<CustomerGroup>(route, { method, body, headers: { 'idempotency-key': requestKey() } }); notify({ tone: 'success', text: 'Customer group updated.' }); await reload(); return result; }
    catch (error) { notify({ tone: 'error', text: (error as Error).message }); return null; }
  };
  const create = async () => {
    const group = await send('/admin/operations/credit-policy/customer-groups', { name: form.name, description: form.description, policySetId: form.policySetId, activationAt: iso(form.activationAt), expiresAt: iso(form.expiresAt) });
    if (group && form.msisdns.trim()) await send(`/admin/operations/credit-policy/customer-groups/${group.id}/members`, { version: group.version, msisdns: form.msisdns.split(/[\s,]+/).filter(Boolean) }, 'PUT');
    if (group) setOpen(false);
  };
  return <div className={styles.stack}><div className={styles.sectionHead}><div><span>CONTROLLED EXPERIMENTS</span><h2>Customer A/B groups</h2><p>Assign an expiring unique-MSISDN cohort to a governed policy set.</p></div><button className={styles.primary} disabled={!canMake} onClick={() => setOpen(!open)}><Plus /> New group</button></div>
    {open && <div className={styles.inlineForm}><div className={styles.formGrid}><label>Group name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Policy set<select value={form.policySetId} onChange={(e) => setForm({ ...form, policySetId: e.target.value })}><option value="">Select policy</option>{sets.map((item) => <option key={item.id} value={item.id}>{item.name} v{item.version}</option>)}</select></label><label>Activation<input type="datetime-local" value={form.activationAt} onChange={(e) => setForm({ ...form, activationAt: e.target.value })} /></label><label>Expiry<input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></label></div><label>Description<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label><label>MSISDNs in E.164 format<textarea rows={6} placeholder="+256700000001\n+256700000002" value={form.msisdns} onChange={(e) => setForm({ ...form, msisdns: e.target.value })} /></label><button className={styles.primary} disabled={!form.name || !form.policySetId} onClick={() => void create()}><CheckCircle2 /> Create controlled group</button></div>}
    <div className={styles.tableWrap}><table><thead><tr><th>Group</th><th>Policy set</th><th>Period</th><th>Members</th><th>Status</th><th>Governance</th></tr></thead><tbody>{groups.map((group) => <tr key={group.id}><td><strong>{group.name}</strong><small>{group.description}</small></td><td>{sets.find((item) => item.id === group.policySetId)?.name || group.policySetId}</td><td>{new Date(group.activationAt).toLocaleString()}<small>to {new Date(group.expiresAt).toLocaleString()}</small></td><td>{group.memberCount ?? '—'}</td><td><span className={styles.pill}>{group.status}</span></td><td><div className={styles.rowButtons}>{group.status === 'DRAFT' && <button disabled={!canMake} onClick={() => void send(`/admin/operations/credit-policy/customer-groups/${group.id}/submit`, { version: group.version, comment: 'Submit from Finify Admin' })}>Submit</button>}{group.status === 'PENDING_APPROVAL' && <button disabled={!canCheck} onClick={() => void send(`/admin/operations/credit-policy/customer-groups/${group.id}/approve`, { version: group.version, comment: 'Approve from Finify Admin' })}>Approve</button>}</div></td></tr>)}</tbody></table>{!groups.length && <p className={styles.empty}>No customer experiment groups configured.</p>}</div></div>;
}

function ApprovalsPanel({ approvals, sets, onOpen }: { approvals: Approval[]; sets: PolicySet[]; onOpen: (id: string) => void }) {
  return <div className={styles.stack}><div className={styles.sectionHead}><div><span>MAKER / CHECKER</span><h2>Approval queue</h2><p>Every material policy and configuration change is independently reviewed.</p></div></div><div className={styles.tableWrap}><table><thead><tr><th>Resource</th><th>Action</th><th>Maker</th><th>Submitted</th><th>Status</th><th /></tr></thead><tbody>{approvals.map((item) => <tr key={item.id}><td><strong>{sets.find((set) => set.id === item.resourceId)?.name || item.resourceType.replaceAll('_', ' ')}</strong><small>{item.resourceId}</small></td><td>{item.actionType.replaceAll('_', ' ')}</td><td>{item.makerId}</td><td>{new Date(item.submittedAt).toLocaleString()}</td><td><span className={styles.pill}>{item.status}</span></td><td>{item.resourceType === 'POLICY_SET' && <button onClick={() => onOpen(item.resourceId)}>Open</button>}</td></tr>)}</tbody></table>{!approvals.length && <p className={styles.empty}>No approval requests found.</p>}</div></div>;
}

function AuditPanel({ evaluations, attempts }: { evaluations: Evaluation[]; attempts: IntegrationAttempt[] }) {
  return <div className={styles.stack}><div className={styles.sectionHead}><div><span>IMMUTABLE EXECUTION HISTORY</span><h2>Decision and integration audit</h2><p>Inspect decision outcomes and sanitised provider attempts without exposing provider payloads or credentials.</p></div></div><div className={styles.auditGrid}><section><div className={styles.panelTitle}><div><span>DECISIONS</span><h3>Recent evaluations</h3></div><FlaskConical /></div>{evaluations.map((item) => <article className={styles.auditItem} key={item.id}><i className={item.decision === 'APPROVE' ? styles.goodDot : styles.badDot} /><div><strong>{item.decision || item.status}</strong><span>{item.productCode} · {item.channelCode} · {item.bankCode}</span><small>{item.requestId}</small></div><aside><b>{item.creditLimitAmount ? Number(item.creditLimitAmount).toLocaleString() : '—'}</b><time>{new Date(item.createdAt).toLocaleString()}</time></aside></article>)}{!evaluations.length && <p className={styles.empty}>No evaluation history found.</p>}</section><section><div className={styles.panelTitle}><div><span>PROVIDER CALLS</span><h3>Integration attempts</h3></div><Database /></div>{attempts.slice(0, 50).map((item) => <article className={styles.auditItem} key={item.id}><i className={item.outcome === 'SUCCESS' ? styles.goodDot : styles.badDot} /><div><strong>{item.providerCode}</strong><span>{item.integrationType} · attempt {item.attemptNumber}</span><small>{item.outcome}{item.httpStatus ? ` · HTTP ${item.httpStatus}` : ''}</small></div><aside><b>{item.durationMs === undefined ? '—' : `${item.durationMs} ms`}</b><time>{new Date(item.createdAt).toLocaleString()}</time></aside></article>)}{!attempts.length && <p className={styles.empty}>No integration attempts found.</p>}</section></div></div>;
}

function CreatePolicySetDrawer({ request, onClose, onCreated }: { request: CreditPolicyRequest; onClose: () => void; onCreated: (item: PolicySet) => Promise<void> }) {
  const [form, setForm] = useState({ name: '', description: '', defaultPolicySet: false });
  const [error, setError] = useState('');
  const create = async () => {
    try { const item = await request<PolicySet>('/admin/operations/credit-policy/policy-sets', { method: 'POST', body: form, headers: { 'idempotency-key': requestKey() } }); await onCreated(item); }
    catch (cause) { setError((cause as Error).message); }
  };
  return <div className={styles.drawerLayer}><button className={styles.scrim} onClick={onClose} aria-label="Close" /><aside className={styles.drawer}><header><div><span>POLICY MAKER</span><h2>New policy set</h2></div><button onClick={onClose}>×</button></header><div className={styles.drawerBody}><label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Description<textarea rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label><label className={styles.checkbox}><input type="checkbox" checked={form.defaultPolicySet} onChange={(e) => setForm({ ...form, defaultPolicySet: e.target.checked })} /> Mark as proposed global default</label>{error && <div className={`${styles.notice} ${styles.error}`}><AlertTriangle />{error}</div>}<button className={styles.primary} disabled={!form.name} onClick={() => void create()}><Plus /> Create draft</button></div></aside></div>;
}
