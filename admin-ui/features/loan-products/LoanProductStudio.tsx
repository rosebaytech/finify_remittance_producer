'use client';

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Landmark,
  Layers3,
  LoaderCircle,
  Play,
  Save,
  ShieldCheck,
  Sparkles,
  WalletCards,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import styles from './LoanProductStudio.module.css';

type RequestInit = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
};
export type LoanProductRequest = <T>(
  route: string,
  init?: RequestInit,
) => Promise<T>;

type Bank = {
  id: string;
  code: string;
  name: string;
  countryCode: string;
  legalEntityRef: string;
  status: string;
};
type Product = {
  id: string;
  code: string;
  name: string;
  familyCode: string;
  currency: string;
  financingBankId: string;
};
type Version = {
  id: string;
  productId?: string;
  version?: number;
  status?: string;
};
type ScheduleLine = {
  instalmentNumber: number;
  dueDate: string;
  openingPrincipal: string;
  principal: string;
  interest: string;
  payment: string;
  closingPrincipal: string;
  balloon: string;
};
type Schedule = {
  calculationId?: string;
  formulaVersion: string;
  periodicRate: string;
  totalPrincipal: string;
  totalInterest: string;
  totalPayment: string;
  balloonAmount: string;
  instalments: ScheduleLine[];
};
type ProductForm = {
  countryCode: string;
  currency: string;
  financingBankId: string;
  familyCode: string;
  code: string;
  name: string;
  strategy: 'REDUCING_BALANCE' | 'SIMPLE_INTEREST' | 'FLAT' | 'ZERO_INTEREST';
  instalmentMethod:
    | 'EQUAL_INSTALMENT'
    | 'EQUAL_PRINCIPAL'
    | 'INTEREST_ONLY'
    | 'BULLET';
  quotePeriod: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
  quotedRate: string;
  termCount: number;
  repaymentFrequency:
    | 'DAILY'
    | 'WEEKLY'
    | 'FORTNIGHTLY'
    | 'SEMI_MONTHLY'
    | 'MONTHLY'
    | 'QUARTERLY'
    | 'ANNUAL';
  dayCountConvention:
    | 'FIXED_PERIODIC'
    | 'ACTUAL_365'
    | 'ACTUAL_360'
    | 'ACTUAL_ACTUAL'
    | 'THIRTY_E_360';
  interestFreeInstalments: number;
  minimumDepositPercentage: string;
  balloonAllowed: boolean;
  maximumBalloonPercentage: string;
  processingFeePercentage: string;
  lateFeePercentage: string;
  allocationOrder: string;
  dpdPolicy: string;
  creditRule: string;
  collateral: string;
  treasury: string;
  accounting: string;
  disbursementWallet: string;
  collectionWallet: string;
  effectiveFrom: string;
};

const countries = [
  { code: 'KE', name: 'Kenya', currency: 'KES' },
  { code: 'UG', name: 'Uganda', currency: 'UGX' },
  { code: 'TZ', name: 'Tanzania', currency: 'TZS' },
  { code: 'RW', name: 'Rwanda', currency: 'RWF' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
];
const families = [
  ['HPA', 'Hire purchase / asset finance'],
  ['CONSUMER_CASH', 'Personal / cash loan'],
  ['SCHOOL_FEES', 'School-fee finance'],
  ['LPG_FINANCE', 'LPG purchase finance'],
  ['PURPOSE_FINANCE', 'Other purpose finance'],
  ['SME_TERM', 'SME term finance'],
  ['INVOICE_FINANCE', 'Invoice finance'],
  ['DEALER_FINANCE', 'Dealer finance'],
  ['STOCK_FINANCE', 'Stock finance'],
  ['REVOLVING_CREDIT', 'Revolving credit'],
];
const steps = [
  'Market & lender',
  'Product identity',
  'Terms & interest',
  'Charges & collection',
  'Simulation',
  'Review',
];
const initialForm = (): ProductForm => ({
  countryCode: 'KE',
  currency: 'KES',
  financingBankId: '',
  familyCode: 'HPA',
  code: 'KE_HPA_STANDARD',
  name: 'Kenya HPA Standard',
  strategy: 'REDUCING_BALANCE',
  instalmentMethod: 'EQUAL_INSTALMENT',
  quotePeriod: 'ANNUAL',
  quotedRate: '18',
  termCount: 12,
  repaymentFrequency: 'MONTHLY',
  dayCountConvention: 'FIXED_PERIODIC',
  interestFreeInstalments: 0,
  minimumDepositPercentage: '10',
  balloonAllowed: true,
  maximumBalloonPercentage: '20',
  processingFeePercentage: '1.5',
  lateFeePercentage: '2',
  allocationOrder: 'CHARGES_INTEREST_PRINCIPAL',
  dpdPolicy: 'STANDARD_DPD_V1',
  creditRule: 'CREDIT_STANDARD_V1',
  collateral: 'ASSET_COLLATERAL_V1',
  treasury: 'BANK_FUNDING_V1',
  accounting: 'IFRS_LOAN_V1',
  disbursementWallet: 'LENDER_SETTLEMENT_WALLET',
  collectionWallet: 'CUSTOMER_PRIMARY_WALLET',
  effectiveFrom: new Date().toISOString().slice(0, 10),
});
const formulaVersionFor = (form: ProductForm) =>
  form.familyCode === 'HPA' &&
  form.dayCountConvention === 'FIXED_PERIODIC' &&
  form.strategy !== 'SIMPLE_INTEREST' &&
  !['INTEREST_ONLY', 'BULLET'].includes(form.instalmentMethod)
    ? 'HPA_TERM_V1'
    : 'TERM_LOAN_V1';

function addDueDate(
  start: Date,
  index: number,
  frequency: ProductForm['repaymentFrequency'],
) {
  const date = new Date(start);
  if (frequency === 'DAILY') date.setUTCDate(date.getUTCDate() + index);
  if (frequency === 'WEEKLY') date.setUTCDate(date.getUTCDate() + 7 * index);
  if (frequency === 'FORTNIGHTLY')
    date.setUTCDate(date.getUTCDate() + 14 * index);
  if (frequency === 'SEMI_MONTHLY')
    date.setUTCDate(date.getUTCDate() + 15 * index);
  if (frequency === 'MONTHLY') date.setUTCMonth(date.getUTCMonth() + index);
  if (frequency === 'QUARTERLY')
    date.setUTCMonth(date.getUTCMonth() + 3 * index);
  if (frequency === 'ANNUAL')
    date.setUTCFullYear(date.getUTCFullYear() + index);
  return date.toISOString().slice(0, 10);
}

function previewSchedule(
  form: ProductForm,
  assetPrice: number,
  deposit: number,
  balloon: number,
): Schedule {
  const financed = Math.max(0, assetPrice - deposit);
  const periods = {
    DAILY: 365,
    WEEKLY: 52,
    FORTNIGHTLY: 26,
    SEMI_MONTHLY: 24,
    MONTHLY: 12,
    QUARTERLY: 4,
    ANNUAL: 1,
  }[form.repaymentFrequency];
  const quotes = { DAILY: 365, WEEKLY: 52, MONTHLY: 12, ANNUAL: 1 }[
    form.quotePeriod
  ];
  const rate =
    form.strategy === 'ZERO_INTEREST'
      ? 0
      : ((Number(form.quotedRate) / 100) * quotes) / periods;
  const amortising = financed - balloon;
  const flatInterest =
    form.strategy === 'FLAT' ? financed * rate * form.termCount : 0;
  const payment =
    ['REDUCING_BALANCE', 'SIMPLE_INTEREST'].includes(form.strategy) &&
    form.instalmentMethod === 'EQUAL_INSTALMENT'
      ? rate === 0
        ? amortising / form.termCount
        : ((financed - balloon / Math.pow(1 + rate, form.termCount)) * rate) /
          (1 - Math.pow(1 + rate, -form.termCount))
      : (amortising + flatInterest) / form.termCount;
  let outstanding = financed;
  let accruedBulletInterest = 0;
  const first = new Date();
  first.setUTCDate(first.getUTCDate() + 30);
  const instalments: ScheduleLine[] = [];
  for (let index = 1; index <= form.termCount; index += 1) {
    const opening = outstanding;
    const calculatedInterest =
      index <= form.interestFreeInstalments || form.strategy === 'ZERO_INTEREST'
        ? 0
        : form.strategy === 'FLAT'
          ? flatInterest / form.termCount
          : outstanding * rate;
    accruedBulletInterest += calculatedInterest;
    const interest = form.instalmentMethod === 'BULLET'
      ? index === form.termCount ? accruedBulletInterest : 0
      : calculatedInterest;
    let principal =
      ['REDUCING_BALANCE', 'SIMPLE_INTEREST'].includes(form.strategy) &&
      form.instalmentMethod === 'EQUAL_INSTALMENT'
        ? payment - interest
        : amortising / form.termCount;
    if (
      form.instalmentMethod === 'INTEREST_ONLY' ||
      form.instalmentMethod === 'BULLET'
    )
      principal = index === form.termCount ? outstanding - balloon : 0;
    const balloonDue = index === form.termCount ? balloon : 0;
    if (index === form.termCount) principal = outstanding - balloonDue;
    outstanding = Math.max(0, outstanding - principal - balloonDue);
    instalments.push({
      instalmentNumber: index,
      dueDate: addDueDate(first, index - 1, form.repaymentFrequency),
      openingPrincipal: opening.toFixed(2),
      principal: principal.toFixed(2),
      interest: interest.toFixed(2),
      payment: (principal + interest + balloonDue).toFixed(2),
      closingPrincipal: outstanding.toFixed(2),
      balloon: balloonDue.toFixed(2),
    });
  }
  const totalInterest = instalments.reduce(
    (sum, line) => sum + Number(line.interest),
    0,
  );
  return {
    formulaVersion: formulaVersionFor(form),
    periodicRate: rate.toFixed(8),
    totalPrincipal: financed.toFixed(2),
    totalInterest: totalInterest.toFixed(2),
    totalPayment: (financed + totalInterest).toFixed(2),
    balloonAmount: balloon.toFixed(2),
    instalments,
  };
}

export default function LoanProductStudio({
  request,
  profile,
}: {
  request: LoanProductRequest;
  profile?: { roles?: string[]; permissions?: string[] };
}) {
  const [form, setForm] = useState(initialForm);
  const [step, setStep] = useState(0);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [newBank, setNewBank] = useState({
    code: '',
    name: '',
    legalEntityRef: '',
  });
  const [product, setProduct] = useState<Product | null>(null);
  const [version, setVersion] = useState<Version | null>(null);
  const [assetPrice, setAssetPrice] = useState(1_000_000);
  const [deposit, setDeposit] = useState(100_000);
  const [balloon, setBalloon] = useState(100_000);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const canMake =
    profile?.roles?.includes('super_admin') ||
    profile?.permissions?.includes('credit_commercial.make');

  const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const loadBanks = useCallback(
    async (countryCode: string) => {
      setBusy('banks');
      try {
        const rows = await request<Bank[]>(
          `/admin/operations/loan-products/catalogue/financing-banks?countryCode=${countryCode}`,
        );
        setBanks(rows || []);
        setForm((current) => ({
          ...current,
          financingBankId: rows?.some(
            (bank) => bank.id === current.financingBankId,
          )
            ? current.financingBankId
            : rows?.[0]?.id || '',
        }));
      } catch (error) {
        setNotice({
          tone: 'error',
          text:
            error instanceof Error
              ? error.message
              : 'Banks could not be loaded',
        });
      } finally {
        setBusy('');
      }
    },
    [request],
  );
  useEffect(() => {
    const task = window.setTimeout(() => {
      void loadBanks(form.countryCode);
    }, 0);
    return () => window.clearTimeout(task);
  }, [form.countryCode, loadBanks]);

  const createBank = async () => {
    if (
      !newBank.code.trim() ||
      !newBank.name.trim() ||
      !newBank.legalEntityRef.trim()
    ) {
      setNotice({
        tone: 'error',
        text: 'Bank code, legal name and legal entity reference are required.',
      });
      return;
    }
    setBusy('create-bank');
    setNotice(null);
    try {
      const bank = await request<Bank>(
        '/admin/operations/loan-products/catalogue/financing-banks',
        {
          method: 'POST',
          body: {
            code: newBank.code.toUpperCase(),
            name: newBank.name,
            countryCode: form.countryCode,
            legalEntityRef: newBank.legalEntityRef,
          },
        },
      );
      setBanks((current) => [...current, bank]);
      set('financingBankId', bank.id);
      setNewBank({ code: '', name: '', legalEntityRef: '' });
      setNotice({
        tone: 'success',
        text: `${bank.name} is now available as a financing bank.`,
      });
    } catch (error) {
      setNotice({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Financing bank could not be created',
      });
    } finally {
      setBusy('');
    }
  };

  const issues = useMemo(() => {
    const items: string[] = [];
    if (!form.financingBankId) items.push('Select a financing bank');
    if (!form.code.trim()) items.push('Product code is required');
    if (!form.name.trim()) items.push('Product name is required');
    if (form.strategy !== 'ZERO_INTEREST' && Number(form.quotedRate) <= 0)
      items.push('Interest rate must be greater than zero');
    if (
      Number(form.minimumDepositPercentage) < 0 ||
      Number(form.minimumDepositPercentage) > 100
    )
      items.push('Deposit must be between 0 and 100%');
    if (form.balloonAllowed && Number(form.maximumBalloonPercentage) > 80)
      items.push('Balloon maximum cannot exceed 80%');
    if (deposit < (assetPrice * Number(form.minimumDepositPercentage)) / 100)
      items.push('Simulation deposit is below the product minimum');
    if (
      balloon >
      ((assetPrice - deposit) * Number(form.maximumBalloonPercentage)) / 100
    )
      items.push('Simulation balloon exceeds the product maximum');
    if (
      [
        'INVOICE_FINANCE',
        'DEALER_FINANCE',
        'STOCK_FINANCE',
        'REVOLVING_CREDIT',
      ].includes(form.familyCode)
    )
      items.push(
        'This facility family requires the facility/drawdown engine and cannot be activated as a term loan',
      );
    if (
      form.interestFreeInstalments < 0 ||
      form.interestFreeInstalments > form.termCount
    )
      items.push('Interest-free instalments must be within the product term');
    return items;
  }, [form, assetPrice, deposit, balloon]);

  const simulate = async () => {
    if (issues.length) {
      setNotice({
        tone: 'error',
        text: `Resolve validation: ${issues.join('; ')}`,
      });
      return;
    }
    setBusy('simulate');
    setNotice(null);
    try {
      if (version?.id && product) {
        const firstDue = new Date();
        firstDue.setUTCDate(firstDue.getUTCDate() + 30);
        const result = await request<Schedule>(
          '/admin/operations/loan-products/simulate',
          {
            method: 'POST',
            headers: { 'idempotency-key': crypto.randomUUID() },
            body: {
              productVersionId: version.id,
              formulaVersion: formulaVersionFor(form),
              countryCode: form.countryCode,
              financingBankId: form.financingBankId,
              currency: form.currency,
              businessDate: new Date().toISOString().slice(0, 10),
              currencyScale: 2,
              calculationScale: 10,
              financedAmount: String(assetPrice - deposit),
              quotedRate:
                form.strategy === 'ZERO_INTEREST' ? '0' : form.quotedRate,
              quotePeriod: form.quotePeriod,
              strategy: form.strategy,
              instalmentMethod: form.instalmentMethod,
              termCount: form.termCount,
              repaymentFrequency: form.repaymentFrequency,
              firstDueDate: firstDue.toISOString().slice(0, 10),
              accrualStartDate: new Date().toISOString().slice(0, 10),
              balloonAmount: form.balloonAllowed ? String(balloon) : '0',
              dayCountConvention: form.dayCountConvention,
              interestFreeInstalments: form.interestFreeInstalments,
              roundingMode: 'HALF_UP',
            },
          },
        );
        setSchedule(result);
        setNotice({
          tone: 'success',
          text: 'Audited schedule created by Calculation Service.',
        });
      } else if (form.dayCountConvention !== 'FIXED_PERIODIC') {
        setSchedule(null);
        setNotice({
          tone: 'error',
          text: 'Save the draft first. Exact-day schedules are generated only by the audited Calculation Service.',
        });
      } else {
        setSchedule(
          previewSchedule(
            form,
            assetPrice,
            deposit,
            form.balloonAllowed ? balloon : 0,
          ),
        );
        setNotice({
          tone: 'success',
          text: 'Preview calculated. Save the draft to generate an audited calculation trace.',
        });
      }
    } catch (error) {
      setNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Simulation failed',
      });
    } finally {
      setBusy('');
    }
  };

  const saveDraft = async () => {
    if (issues.filter((issue) => !issue.startsWith('Simulation')).length) {
      setNotice({ tone: 'error', text: issues.join('; ') });
      return;
    }
    setBusy('save');
    setNotice(null);
    try {
      const savedProduct =
        product ||
        (await request<Product>(
          '/admin/operations/loan-products/catalogue/products',
          {
            method: 'POST',
            body: {
              financingBankId: form.financingBankId,
              familyCode: form.familyCode,
              code: form.code,
              name: form.name,
              currency: form.currency,
            },
          },
        ));
      setProduct(savedProduct);
      const savedVersion = await request<Version>(
        `/admin/operations/loan-products/catalogue/products/${savedProduct.id}/versions`,
        {
          method: 'POST',
          body: {
            effectiveFrom: form.effectiveFrom,
            configuration: {
              calculation: {
                formulaVersion: formulaVersionFor(form),
                strategy: form.strategy,
                instalmentMethod: form.instalmentMethod,
                quotePeriod: form.quotePeriod,
                quotedRate:
                  form.strategy === 'ZERO_INTEREST' ? '0' : form.quotedRate,
                termCount: form.termCount,
                repaymentFrequency: form.repaymentFrequency,
                minimumDepositPercentage: form.minimumDepositPercentage,
                balloonAllowed: form.balloonAllowed,
                maximumBalloonPercentage: form.balloonAllowed
                  ? form.maximumBalloonPercentage
                  : '0',
                dayCountConvention: form.dayCountConvention,
                interestFreeInstalments: form.interestFreeInstalments,
                roundingMode: 'HALF_UP',
              },
              policyVersions: {
                creditRule: form.creditRule,
                feeAndCharge: 'DYNAMIC_FEES_V1',
                repaymentAllocation: form.allocationOrder,
                delinquency: form.dpdPolicy,
                settlement: 'TERM_REDUCTION_V1',
                collateral: form.collateral,
                treasury: form.treasury,
                accounting: form.accounting,
              },
              walletRouting: {
                disbursement: form.disbursementWallet,
                collection: form.collectionWallet,
                transferType: 'B2B_WALLET_TO_WALLET',
              },
              feesAndCharges: {
                processingFeePercentage: form.processingFeePercentage,
                lateFeePercentage: form.lateFeePercentage,
                dynamic: true,
              },
            },
          },
        },
      );
      setVersion(savedVersion);
      setNotice({
        tone: 'success',
        text: 'Draft product version saved. It is not submitted or active.',
      });
    } catch (error) {
      setNotice({
        tone: 'error',
        text:
          error instanceof Error ? error.message : 'Draft could not be saved',
      });
    } finally {
      setBusy('');
    }
  };

  const money = (value: string | number) =>
    new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(
      Number(value || 0),
    );

  return (
    <section className={styles.workspace}>
      <header className={styles.hero}>
        <div>
          <span>FINIFY LENDING · PRODUCT CONTROL</span>
          <h1>Loan Product Studio</h1>
          <p>
            Design country and lender-specific loan products, test the repayment
            behaviour, then send a governed version for approval.
          </p>
        </div>
        <div className={styles.heroActions}>
          <button
            className={styles.ai}
            disabled
            title="MCP-assisted product drafting is the next increment"
          >
            <Sparkles /> MR FINIFY · NEXT
          </button>
          <button
            className={styles.save}
            disabled={!canMake || busy === 'save' || Boolean(version)}
            onClick={() => void saveDraft()}
          >
            {busy === 'save' ? (
              <LoaderCircle className={styles.spin} />
            ) : (
              <Save />
            )}
            {version ? 'DRAFT SAVED' : 'SAVE DRAFT'}
          </button>
        </div>
      </header>

      {notice && (
        <div className={`${styles.notice} ${styles[notice.tone]}`}>
          {notice.tone === 'success' ? <CheckCircle2 /> : <AlertTriangle />}
          <span>{notice.text}</span>
        </div>
      )}

      <div className={styles.flow}>
        {steps.map((label, index) => (
          <button
            key={label}
            className={`${styles.flowStep} ${index === step ? styles.active : ''} ${index < step ? styles.done : ''}`}
            onClick={() => setStep(index)}
          >
            <b>{index < step ? <Check /> : index + 1}</b>
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className={styles.canvas}>
        <main className={styles.editor}>
          <div className={styles.sectionTitle}>
            <span>
              STEP {step + 1} OF {steps.length}
            </span>
            <h2>{steps[step]}</h2>
          </div>

          {step === 0 && (
            <div className={styles.grid}>
              <label>
                Country
                <select
                  value={form.countryCode}
                  onChange={(event) => {
                    const country = countries.find(
                      (row) => row.code === event.target.value,
                    )!;
                    set('countryCode', country.code);
                    set('currency', country.currency);
                    setProduct(null);
                    setVersion(null);
                  }}
                >
                  {countries.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.name} ({country.code})
                    </option>
                  ))}
                </select>
                <small>
                  Products are isolated by country and regulatory market.
                </small>
              </label>
              <label>
                Currency
                <input value={form.currency} readOnly />
                <small>Default currency follows the selected country.</small>
              </label>
              <label className={styles.wide}>
                Financing bank
                <select
                  value={form.financingBankId}
                  onChange={(event) =>
                    set('financingBankId', event.target.value)
                  }
                >
                  <option value="">Select a configured lender</option>
                  {banks.map((bank) => (
                    <option key={bank.id} value={bank.id}>
                      {bank.name} · {bank.code}
                    </option>
                  ))}
                </select>
                <small>
                  {busy === 'banks'
                    ? 'Loading lenders…'
                    : banks.length
                      ? 'Legal ownership and funding remain with this lender.'
                      : 'No lender is configured for this country yet.'}
                </small>
              </label>
              {!banks.length && (
                <div className={styles.bankSetup}>
                  <div>
                    <Landmark />
                    <span>
                      <strong>Add the first financing bank</strong>
                      <small>
                        Creates a governed lender record for {form.countryCode};
                        it does not activate a loan product.
                      </small>
                    </span>
                  </div>
                  <div>
                    <input
                      placeholder="BANK CODE"
                      value={newBank.code}
                      onChange={(event) =>
                        setNewBank((current) => ({
                          ...current,
                          code: event.target.value.replace(
                            /[^A-Za-z0-9_-]/g,
                            '',
                          ),
                        }))
                      }
                    />
                    <input
                      placeholder="LEGAL BANK NAME"
                      value={newBank.name}
                      onChange={(event) =>
                        setNewBank((current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                    />
                    <input
                      placeholder="LEGAL ENTITY REFERENCE"
                      value={newBank.legalEntityRef}
                      onChange={(event) =>
                        setNewBank((current) => ({
                          ...current,
                          legalEntityRef: event.target.value,
                        }))
                      }
                    />
                    <button
                      disabled={!canMake || busy === 'create-bank'}
                      onClick={() => void createBank()}
                    >
                      {busy === 'create-bank' ? (
                        <LoaderCircle className={styles.spin} />
                      ) : (
                        <Landmark />
                      )}
                      ADD FINANCING BANK
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div className={styles.grid}>
              <label>
                Product family
                <select
                  value={form.familyCode}
                  onChange={(event) => set('familyCode', event.target.value)}
                >
                  {families.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Product code
                <input
                  value={form.code}
                  onChange={(event) =>
                    set(
                      'code',
                      event.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9_-]/g, ''),
                    )
                  }
                />
              </label>
              <label className={styles.wide}>
                Customer-facing product name
                <input
                  value={form.name}
                  onChange={(event) => set('name', event.target.value)}
                />
              </label>
              <div className={styles.info}>
                <Layers3 />
                <div>
                  <strong>Asset management stays separate</strong>
                  <span>
                    The loan references the asset/collateral service; it does
                    not duplicate asset ownership records.
                  </span>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className={styles.grid}>
              <label>
                Interest strategy
                <select
                  value={form.strategy}
                  onChange={(event) => {
                    const value = event.target.value as ProductForm['strategy'];
                    set('strategy', value);
                    if (value === 'ZERO_INTEREST') set('quotedRate', '0');
                  }}
                >
                  <option value="REDUCING_BALANCE">Reducing balance</option>
                  <option value="SIMPLE_INTEREST">
                    Exact-day simple interest
                  </option>
                  <option value="FLAT">Simple flat interest</option>
                  <option value="ZERO_INTEREST">Interest free</option>
                </select>
              </label>
              <label>
                Instalment structure
                <select
                  value={form.instalmentMethod}
                  onChange={(event) =>
                    set(
                      'instalmentMethod',
                      event.target.value as ProductForm['instalmentMethod'],
                    )
                  }
                >
                  <option value="EQUAL_INSTALMENT">Equal instalment</option>
                  <option value="EQUAL_PRINCIPAL">Equal principal</option>
                  <option value="INTEREST_ONLY">
                    Interest only, principal at maturity
                  </option>
                  <option value="BULLET">Principal and interest bullet</option>
                </select>
              </label>
              <label>
                Quoted rate (%)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={form.strategy === 'ZERO_INTEREST'}
                  value={form.quotedRate}
                  onChange={(event) => set('quotedRate', event.target.value)}
                />
              </label>
              <label>
                Rate quoted as
                <select
                  value={form.quotePeriod}
                  onChange={(event) =>
                    set(
                      'quotePeriod',
                      event.target.value as ProductForm['quotePeriod'],
                    )
                  }
                >
                  <option value="ANNUAL">Annual</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="DAILY">Daily</option>
                </select>
              </label>
              <label>
                Number of instalments
                <input
                  type="number"
                  min="1"
                  max="600"
                  value={form.termCount}
                  onChange={(event) =>
                    set('termCount', Number(event.target.value))
                  }
                />
              </label>
              <label>
                Repayment frequency
                <select
                  value={form.repaymentFrequency}
                  onChange={(event) =>
                    set(
                      'repaymentFrequency',
                      event.target.value as ProductForm['repaymentFrequency'],
                    )
                  }
                >
                  <option>MONTHLY</option>
                  <option>SEMI_MONTHLY</option>
                  <option>WEEKLY</option>
                  <option>FORTNIGHTLY</option>
                  <option>DAILY</option>
                  <option>QUARTERLY</option>
                  <option>ANNUAL</option>
                </select>
              </label>
              <label>
                Day-count convention
                <select
                  value={form.dayCountConvention}
                  onChange={(event) =>
                    set(
                      'dayCountConvention',
                      event.target.value as ProductForm['dayCountConvention'],
                    )
                  }
                >
                  <option>FIXED_PERIODIC</option>
                  <option>ACTUAL_365</option>
                  <option>ACTUAL_360</option>
                  <option>ACTUAL_ACTUAL</option>
                  <option>THIRTY_E_360</option>
                </select>
              </label>
              <label>
                Interest-free instalments
                <input
                  type="number"
                  min="0"
                  max={form.termCount}
                  value={form.interestFreeInstalments}
                  onChange={(event) =>
                    set('interestFreeInstalments', Number(event.target.value))
                  }
                />
              </label>
              <label>
                Minimum deposit (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={form.minimumDepositPercentage}
                  onChange={(event) =>
                    set('minimumDepositPercentage', event.target.value)
                  }
                />
              </label>
              <label>
                Maximum balloon (%)
                <input
                  type="number"
                  min="0"
                  max="80"
                  disabled={!form.balloonAllowed}
                  value={form.maximumBalloonPercentage}
                  onChange={(event) =>
                    set('maximumBalloonPercentage', event.target.value)
                  }
                />
              </label>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={form.balloonAllowed}
                  onChange={(event) =>
                    set('balloonAllowed', event.target.checked)
                  }
                />
                <span />
                <b>Allow balloon payment</b>
              </label>
            </div>
          )}

          {step === 3 && (
            <div className={styles.grid}>
              <label>
                Processing fee (%)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.processingFeePercentage}
                  onChange={(event) =>
                    set('processingFeePercentage', event.target.value)
                  }
                />
              </label>
              <label>
                Late fee (%)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.lateFeePercentage}
                  onChange={(event) =>
                    set('lateFeePercentage', event.target.value)
                  }
                />
              </label>
              <label>
                Repayment allocation
                <select
                  value={form.allocationOrder}
                  onChange={(event) =>
                    set('allocationOrder', event.target.value)
                  }
                >
                  <option value="CHARGES_INTEREST_PRINCIPAL">
                    Charges → interest → principal
                  </option>
                  <option value="PRINCIPAL_INTEREST_CHARGES">
                    Principal → interest → charges
                  </option>
                  <option value="PRO_RATA">Pro-rata across components</option>
                </select>
                <small>
                  The policy can change by DPD band in the independent
                  collection policy.
                </small>
              </label>
              <label>
                DPD policy
                <input
                  value={form.dpdPolicy}
                  onChange={(event) => set('dpdPolicy', event.target.value)}
                />
              </label>
              <label>
                Disbursement route
                <select
                  value={form.disbursementWallet}
                  onChange={(event) =>
                    set('disbursementWallet', event.target.value)
                  }
                >
                  <option>LENDER_SETTLEMENT_WALLET</option>
                  <option>MERCHANT_WALLET</option>
                  <option>CUSTOMER_PRIMARY_WALLET</option>
                </select>
              </label>
              <label>
                Collection route
                <select
                  value={form.collectionWallet}
                  onChange={(event) =>
                    set('collectionWallet', event.target.value)
                  }
                >
                  <option>CUSTOMER_PRIMARY_WALLET</option>
                  <option>CUSTOMER_REPAYMENT_WALLET</option>
                </select>
              </label>
              <div className={styles.info}>
                <WalletCards />
                <div>
                  <strong>Wallet-to-wallet by default</strong>
                  <span>
                    Disbursement and collection create traceable accounting
                    instructions; failed transfers remain retryable operations.
                  </span>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className={styles.simulator}>
              <div className={styles.simInputs}>
                <label>
                  Asset / purchase price
                  <input
                    type="number"
                    min="1"
                    value={assetPrice}
                    onChange={(event) =>
                      setAssetPrice(Number(event.target.value))
                    }
                  />
                </label>
                <label>
                  Customer deposit
                  <input
                    type="number"
                    min="0"
                    value={deposit}
                    onChange={(event) => setDeposit(Number(event.target.value))}
                  />
                </label>
                <label>
                  Balloon amount
                  <input
                    type="number"
                    min="0"
                    disabled={!form.balloonAllowed}
                    value={balloon}
                    onChange={(event) => setBalloon(Number(event.target.value))}
                  />
                </label>
                <button
                  onClick={() => void simulate()}
                  disabled={busy === 'simulate'}
                >
                  {busy === 'simulate' ? (
                    <LoaderCircle className={styles.spin} />
                  ) : (
                    <Play />
                  )}
                  RUN SIMULATION
                </button>
              </div>
              {schedule ? (
                <>
                  <div className={styles.metrics}>
                    <article>
                      <span>FINANCED</span>
                      <b>
                        {form.currency} {money(schedule.totalPrincipal)}
                      </b>
                    </article>
                    <article>
                      <span>TOTAL INTEREST</span>
                      <b>
                        {form.currency} {money(schedule.totalInterest)}
                      </b>
                    </article>
                    <article>
                      <span>TOTAL REPAYMENT</span>
                      <b>
                        {form.currency} {money(schedule.totalPayment)}
                      </b>
                    </article>
                    <article>
                      <span>INSTALMENTS</span>
                      <b>{schedule.instalments.length}</b>
                    </article>
                  </div>
                  <div className={styles.chart}>
                    {schedule.instalments.map((line) => (
                      <i
                        key={line.instalmentNumber}
                        style={{
                          height: `${Math.max(8, (Number(line.payment) / Math.max(...schedule.instalments.map((row) => Number(row.payment)))) * 100)}%`,
                        }}
                        title={`#${line.instalmentNumber}: ${line.payment}`}
                      />
                    ))}
                  </div>
                  <div className={styles.tableWrap}>
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Due</th>
                          <th>Opening</th>
                          <th>Principal</th>
                          <th>Interest</th>
                          <th>Balloon</th>
                          <th>Payment</th>
                          <th>Closing</th>
                        </tr>
                      </thead>
                      <tbody>
                        {schedule.instalments.slice(0, 18).map((line) => (
                          <tr key={line.instalmentNumber}>
                            <td>{line.instalmentNumber}</td>
                            <td>{line.dueDate}</td>
                            <td>{money(line.openingPrincipal)}</td>
                            <td>{money(line.principal)}</td>
                            <td>{money(line.interest)}</td>
                            <td>{money(line.balloon)}</td>
                            <td>{money(line.payment)}</td>
                            <td>{money(line.closingPrincipal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className={styles.emptySimulation}>
                  <CircleDollarSign />
                  <strong>No schedule yet</strong>
                  <span>
                    Run a simulation to inspect every EMI before the product is
                    deployed.
                  </span>
                </div>
              )}
            </div>
          )}

          {step === 5 && (
            <div className={styles.review}>
              <div className={styles.reviewStatus}>
                <ShieldCheck />
                <div>
                  <span>ACTIVATION READINESS</span>
                  <h3>
                    {issues.length
                      ? `${issues.length} issue${issues.length > 1 ? 's' : ''} to resolve`
                      : 'Ready to save as draft'}
                  </h3>
                </div>
              </div>
              {issues.length ? (
                <ul>
                  {issues.map((issue) => (
                    <li key={issue}>
                      <AlertTriangle />
                      {issue}
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className={styles.pass}>
                  <li>
                    <CheckCircle2 />
                    Country, bank and currency linked
                  </li>
                  <li>
                    <CheckCircle2 />
                    Calculation formula version pinned
                  </li>
                  <li>
                    <CheckCircle2 />
                    Wallet, collection and accounting policies referenced
                  </li>
                  <li>
                    <CheckCircle2 />
                    Maker-checker activation enforced
                  </li>
                </ul>
              )}
              <div className={styles.summary}>
                <article>
                  <Landmark />
                  <span>MARKET & LENDER</span>
                  <b>
                    {form.countryCode} ·{' '}
                    {banks.find((bank) => bank.id === form.financingBankId)
                      ?.name || 'Not selected'}
                  </b>
                </article>
                <article>
                  <Layers3 />
                  <span>PRODUCT</span>
                  <b>
                    {form.name} · {form.familyCode}
                  </b>
                </article>
                <article>
                  <CircleDollarSign />
                  <span>TERMS</span>
                  <b>
                    {form.strategy} · {form.termCount} {form.repaymentFrequency}
                  </b>
                </article>
                <article>
                  <WalletCards />
                  <span>MONEY MOVEMENT</span>
                  <b>Wallet-to-wallet · automated collection</b>
                </article>
              </div>
              <div className={styles.governance}>
                <Bot />
                <div>
                  <strong>AI-assisted, human-governed</strong>
                  <p>
                    Mr Finify may propose or explain this configuration. It
                    cannot approve or activate its own change. Every action is
                    previewed, permission checked, idempotent and audited.
                  </p>
                </div>
              </div>
            </div>
          )}

          <footer className={styles.controls}>
            <button
              disabled={step === 0}
              onClick={() => setStep((current) => current - 1)}
            >
              <ArrowLeft />
              BACK
            </button>
            <span>
              {version
                ? `Draft version ${version.version || 1} · ${version.status || 'DRAFT'}`
                : 'Unsaved working copy'}
            </span>
            {step < steps.length - 1 ? (
              <button
                className={styles.next}
                onClick={() => setStep((current) => current + 1)}
              >
                CONTINUE
                <ArrowRight />
              </button>
            ) : (
              <button
                className={styles.next}
                disabled={!canMake || busy === 'save' || Boolean(version)}
                onClick={() => void saveDraft()}
              >
                <Save />
                {version ? 'DRAFT SAVED' : 'SAVE DRAFT'}
              </button>
            )}
          </footer>
        </main>

        <aside className={styles.inspector}>
          <div className={styles.inspectorTitle}>
            <span>LIVE PRODUCT GRAPH</span>
            <b>{issues.length ? 'INCOMPLETE' : 'VALID'}</b>
          </div>
          <div className={styles.graph}>
            <article>
              <Landmark />
              <div>
                <small>COUNTRY / LENDER</small>
                <strong>
                  {form.countryCode} ·{' '}
                  {banks.find((bank) => bank.id === form.financingBankId)
                    ?.code || 'SELECT'}
                </strong>
              </div>
            </article>
            <i />
            <article>
              <Layers3 />
              <div>
                <small>PRODUCT</small>
                <strong>{form.familyCode}</strong>
              </div>
            </article>
            <i />
            <article>
              <CircleDollarSign />
              <div>
                <small>CALCULATION</small>
                <strong>{form.strategy}</strong>
              </div>
            </article>
            <i />
            <article>
              <WalletCards />
              <div>
                <small>COLLECTION</small>
                <strong>{form.allocationOrder.replaceAll('_', ' ')}</strong>
              </div>
            </article>
            <i />
            <article>
              <ShieldCheck />
              <div>
                <small>GOVERNANCE</small>
                <strong>DRAFT → CHECK → ACTIVATE</strong>
              </div>
            </article>
          </div>
          <div className={styles.policyRefs}>
            <span>PINNED POLICY REFERENCES</span>
            <p>
              <b>Credit</b>
              {form.creditRule}
            </p>
            <p>
              <b>DPD</b>
              {form.dpdPolicy}
            </p>
            <p>
              <b>Collateral</b>
              {form.collateral}
            </p>
            <p>
              <b>Treasury</b>
              {form.treasury}
            </p>
            <p>
              <b>Accounting</b>
              {form.accounting}
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
