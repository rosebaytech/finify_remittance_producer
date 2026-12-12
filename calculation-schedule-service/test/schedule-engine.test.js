const assert = require('node:assert/strict');
const test = require('node:test');
const { ScheduleEngine } = require('../dist/schedule/schedule-engine');

const base = {
  productVersionId: '00000000-0000-4000-8000-000000000001',
  formulaVersion: 'HPA_TERM_V1',
  countryCode: 'UG',
  financingBankId: '00000000-0000-4000-8000-000000000002',
  currency: 'UGX',
  businessDate: '2026-12-05',
  currencyScale: 2,
  calculationScale: 12,
  financedAmount: '1200',
  quotedRate: '12',
  quotePeriod: 'ANNUAL',
  strategy: 'REDUCING_BALANCE',
  instalmentMethod: 'EQUAL_INSTALMENT',
  termCount: 12,
  repaymentFrequency: 'MONTHLY',
  firstDueDate: '2027-01-31',
  balloonAmount: '0',
  dayCountConvention: 'FIXED_PERIODIC',
  roundingMode: 'HALF_UP',
};

test('calculates reducing-balance equal instalments without floating point money', () => {
  const result = new ScheduleEngine().calculate(base);
  assert.equal(result.instalments.length, 12);
  assert.equal(result.instalments[0].payment, '106.62');
  assert.equal(result.totalPrincipal, '1200.00');
  assert.equal(result.instalments[11].closingPrincipal, '0.00');
});

test('calculates equal principal and preserves month end', () => {
  const result = new ScheduleEngine().calculate({
    ...base,
    instalmentMethod: 'EQUAL_PRINCIPAL',
  });
  assert.equal(result.instalments[0].payment, '112.00');
  assert.equal(result.instalments[11].payment, '101.00');
  assert.equal(result.instalments[1].dueDate, '2027-02-28');
});

test('supports flat and zero-interest schedules', () => {
  const engine = new ScheduleEngine();
  const flat = engine.calculate({ ...base, strategy: 'FLAT' });
  const zero = engine.calculate({
    ...base,
    strategy: 'ZERO_INTEREST',
    quotedRate: '0',
  });
  assert.equal(flat.totalInterest, '144.00');
  assert.equal(flat.instalments[0].payment, '112.00');
  assert.equal(zero.totalInterest, '0.00');
  assert.equal(zero.instalments[0].payment, '100.00');
});

test('keeps balloon principal visible in the final instalment', () => {
  const result = new ScheduleEngine().calculate({
    ...base,
    balloonAmount: '200',
  });
  assert.equal(result.instalments[11].balloon, '200.00');
  assert.equal(result.totalPrincipal, '1200.00');
});

test('calculates exact-day simple interest using Actual/365', () => {
  const result = new ScheduleEngine().calculate({
    ...base,
    formulaVersion: 'TERM_LOAN_V1',
    strategy: 'SIMPLE_INTEREST',
    instalmentMethod: 'EQUAL_PRINCIPAL',
    termCount: 2,
    firstDueDate: '2027-02-01',
    accrualStartDate: '2027-01-01',
    dayCountConvention: 'ACTUAL_365',
  });
  assert.equal(result.instalments[0].interest, '12.23');
  assert.equal(result.instalments[1].interest, '5.52');
  assert.equal(result.totalPrincipal, '1200.00');
});

test('supports interest-only, bullet, and promotional zero-interest periods', () => {
  const engine = new ScheduleEngine();
  const interestOnly = engine.calculate({
    ...base,
    formulaVersion: 'TERM_LOAN_V1',
    instalmentMethod: 'INTEREST_ONLY',
    termCount: 3,
  });
  const bullet = engine.calculate({
    ...base,
    formulaVersion: 'TERM_LOAN_V1',
    instalmentMethod: 'BULLET',
    termCount: 3,
  });
  const promotion = engine.calculate({
    ...base,
    formulaVersion: 'TERM_LOAN_V1',
    termCount: 3,
    interestFreeInstalments: 1,
  });
  assert.equal(interestOnly.instalments[0].principal, '0.00');
  assert.equal(interestOnly.instalments[2].principal, '1200.00');
  assert.equal(bullet.instalments[0].payment, '0.00');
  assert.equal(bullet.instalments[2].interest, '36.00');
  assert.equal(promotion.instalments[0].interest, '0.00');
  assert.notEqual(promotion.instalments[1].interest, '0.00');
});

test('requires an accrual start date for exact-day conventions', () => {
  assert.throws(
    () =>
      new ScheduleEngine().calculate({
        ...base,
        dayCountConvention: 'ACTUAL_365',
      }),
    /accrualStartDate/,
  );
});

test('uses 15th and month-end dates for semi-monthly schedules', () => {
  const result = new ScheduleEngine().calculate({
    ...base,
    formulaVersion: 'TERM_LOAN_V1',
    termCount: 4,
    repaymentFrequency: 'SEMI_MONTHLY',
    firstDueDate: '2027-01-15',
  });
  assert.deepEqual(
    result.instalments.map((line) => line.dueDate),
    ['2027-01-15', '2027-01-31', '2027-02-15', '2027-02-28'],
  );
});
