const assert = require('node:assert/strict');
const test = require('node:test');
const { ScheduleEngine } = require('../dist/schedule/schedule-engine');

const base = {
  productVersionId: '00000000-0000-4000-8000-000000000001', formulaVersion: 'HPA_TERM_V1',
  countryCode: 'UG', financingBankId: '00000000-0000-4000-8000-000000000002', currency: 'UGX',
  businessDate: '2026-12-05',
  currencyScale: 2, calculationScale: 12, financedAmount: '1200', quotedRate: '12', quotePeriod: 'ANNUAL',
  strategy: 'REDUCING_BALANCE', instalmentMethod: 'EQUAL_INSTALMENT', termCount: 12,
  repaymentFrequency: 'MONTHLY', firstDueDate: '2027-01-31', balloonAmount: '0',
  dayCountConvention: 'FIXED_PERIODIC', roundingMode: 'HALF_UP',
};

test('calculates reducing-balance equal instalments without floating point money', () => {
  const result = new ScheduleEngine().calculate(base);
  assert.equal(result.instalments.length, 12);
  assert.equal(result.instalments[0].payment, '106.62');
  assert.equal(result.totalPrincipal, '1200.00');
  assert.equal(result.instalments[11].closingPrincipal, '0.00');
});

test('calculates equal principal and preserves month end', () => {
  const result = new ScheduleEngine().calculate({ ...base, instalmentMethod: 'EQUAL_PRINCIPAL' });
  assert.equal(result.instalments[0].payment, '112.00');
  assert.equal(result.instalments[11].payment, '101.00');
  assert.equal(result.instalments[1].dueDate, '2027-02-28');
});

test('supports flat and zero-interest schedules', () => {
  const engine = new ScheduleEngine();
  const flat = engine.calculate({ ...base, strategy: 'FLAT' });
  const zero = engine.calculate({ ...base, strategy: 'ZERO_INTEREST', quotedRate: '0' });
  assert.equal(flat.totalInterest, '144.00');
  assert.equal(flat.instalments[0].payment, '112.00');
  assert.equal(zero.totalInterest, '0.00');
  assert.equal(zero.instalments[0].payment, '100.00');
});

test('keeps balloon principal visible in the final instalment', () => {
  const result = new ScheduleEngine().calculate({ ...base, balloonAmount: '200' });
  assert.equal(result.instalments[11].balloon, '200.00');
  assert.equal(result.totalPrincipal, '1200.00');
});

test('refuses an unimplemented day-count convention instead of inferring behaviour', () => {
  assert.throws(
    () => new ScheduleEngine().calculate({ ...base, dayCountConvention: 'ACTUAL_365' }),
    /FIXED_PERIODIC/,
  );
});
