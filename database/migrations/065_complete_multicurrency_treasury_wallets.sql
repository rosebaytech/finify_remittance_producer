BEGIN;

-- Migration 026 activated UGX accounting after migration 027 had originally
-- provisioned the supporting charge and commission wallets for GBP and USD.
-- Complete the same operational wallet set for UGX without changing any
-- existing balance.
INSERT INTO public."SW_TBL_WALLET" (
  "Wallet_MSISDN","Wallet_Code","Amount","Created_Date","Created_By",
  "Status",is_default,"Account_code",currency,owner_msisdn,owner_type,wallet_purpose
) VALUES
  (9800000105,105,0.00,CURRENT_TIMESTAMP,'MIGRATION_065',0,false,
   '00000000-0000-0000-0000-000000000105','UGX',9800000105,'SYSTEM','TEMPORARY_RESERVE'),
  (9800002113,113,0.00,CURRENT_TIMESTAMP,'MIGRATION_065',0,false,
   '00000000-0000-0000-0000-000000002113','UGX',9800002113,'SYSTEM','SYSTEM'),
  (9800002114,114,0.00,CURRENT_TIMESTAMP,'MIGRATION_065',0,false,
   '00000000-0000-0000-0000-000000002114','UGX',9800002114,'SYSTEM','SYSTEM')
ON CONFLICT ("Wallet_MSISDN") DO NOTHING;

COMMIT;
