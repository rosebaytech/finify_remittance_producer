export type DpdBand = {
  fromDpd: number;
  toDpd: number;
  collectionMethod: 'AUTO_DEBIT' | 'MANUAL' | 'RECOVERY';
  amountRule: 'DUE_ONLY' | 'TOTAL_OVERDUE' | 'TOTAL_OUTSTANDING';
  retry: { maxAttempts: number; intervalsMinutes: number[] };
  allocationOrder: Array<'PENALTY' | 'FEE' | 'INTEREST' | 'PRINCIPAL'>;
};
export type CollectionPolicy = { dpdBands: DpdBand[]; partialPaymentAllowed: boolean; overCollectionAction: 'RECONCILIATION_REQUIRED' | 'SUSPENSE' };

export function validateCollectionPolicy(input: Record<string, unknown>): CollectionPolicy {
  const policy = input as unknown as CollectionPolicy;
  if (!Array.isArray(policy.dpdBands) || !policy.dpdBands.length) throw new Error('At least one DPD band is required');
  const sorted = [...policy.dpdBands].sort((a, b) => a.fromDpd - b.fromDpd);
  sorted.forEach((band, index) => {
    if (!Number.isInteger(band.fromDpd) || !Number.isInteger(band.toDpd) || band.fromDpd < 0 || band.toDpd < band.fromDpd) throw new Error('Each DPD band requires a valid inclusive range');
    if (index && sorted[index - 1].toDpd >= band.fromDpd) throw new Error('DPD bands cannot overlap');
    if (!['AUTO_DEBIT', 'MANUAL', 'RECOVERY'].includes(band.collectionMethod)) throw new Error('Unsupported collection method');
    if (!['DUE_ONLY', 'TOTAL_OVERDUE', 'TOTAL_OUTSTANDING'].includes(band.amountRule)) throw new Error('Unsupported collection amount rule');
    if (!band.retry || !Number.isInteger(band.retry.maxAttempts) || band.retry.maxAttempts < 0 || band.retry.maxAttempts > 20) throw new Error('Retry maxAttempts must be between 0 and 20');
    if (!Array.isArray(band.retry.intervalsMinutes) || band.retry.intervalsMinutes.some((value) => !Number.isInteger(value) || value <= 0)) throw new Error('Retry intervals must contain positive minutes');
    if (band.retry.intervalsMinutes.length < band.retry.maxAttempts) throw new Error('A retry interval is required for every configured retry');
    if (!Array.isArray(band.allocationOrder) || new Set(band.allocationOrder).size !== band.allocationOrder.length || !band.allocationOrder.length) throw new Error('Allocation order requires unique components');
  });
  if (typeof policy.partialPaymentAllowed !== 'boolean') throw new Error('partialPaymentAllowed must be boolean');
  if (!['RECONCILIATION_REQUIRED', 'SUSPENSE'].includes(policy.overCollectionAction)) throw new Error('Unsupported over-collection action');
  return { ...policy, dpdBands: sorted };
}
