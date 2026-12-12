const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCollectionPolicy } = require('../dist/collection/policy-validator');

test('accepts ordered non-overlapping DPD policy bands', () => {
  const result = validateCollectionPolicy({ partialPaymentAllowed: true, overCollectionAction: 'RECONCILIATION_REQUIRED', dpdBands: [
    { fromDpd: 1, toDpd: 7, collectionMethod: 'AUTO_DEBIT', amountRule: 'DUE_ONLY', retry: { maxAttempts: 2, intervalsMinutes: [60, 1440] }, allocationOrder: ['PENALTY','FEE','INTEREST','PRINCIPAL'] },
    { fromDpd: 8, toDpd: 30, collectionMethod: 'RECOVERY', amountRule: 'TOTAL_OVERDUE', retry: { maxAttempts: 1, intervalsMinutes: [1440] }, allocationOrder: ['PENALTY','FEE','INTEREST','PRINCIPAL'] },
  ] });
  assert.equal(result.dpdBands.length, 2);
});

test('rejects overlapping DPD policy bands', () => {
  assert.throws(() => validateCollectionPolicy({ partialPaymentAllowed: true, overCollectionAction: 'SUSPENSE', dpdBands: [
    { fromDpd: 1, toDpd: 10, collectionMethod: 'AUTO_DEBIT', amountRule: 'DUE_ONLY', retry: { maxAttempts: 1, intervalsMinutes: [60] }, allocationOrder: ['INTEREST','PRINCIPAL'] },
    { fromDpd: 10, toDpd: 20, collectionMethod: 'RECOVERY', amountRule: 'TOTAL_OVERDUE', retry: { maxAttempts: 1, intervalsMinutes: [60] }, allocationOrder: ['INTEREST','PRINCIPAL'] },
  ] }), /cannot overlap/);
});
