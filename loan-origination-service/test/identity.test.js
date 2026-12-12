const assert=require('node:assert/strict'); const test=require('node:test');
const {IdentityService}=require('../dist/origination/identity.service');
const config={get:(key,fallback)=>key==='ORIGINATION_IDENTITY_HASH_KEY'?'test-secret-key-with-at-least-32-characters':fallback};
test('creates stable privacy-preserving identity fingerprints',()=>{const service=new IdentityService(config);
  const first=service.snapshot('+256 700 123 456',' cf-1234 ab ','2000-12-06','2026-12-05');
  const second=service.snapshot('256700123456','CF-1234AB','2000-12-06','2026-12-05');
  assert.equal(first.mobileHash,second.mobileHash);assert.equal(first.nationalIdHash,second.nationalIdHash);
  assert.equal(first.ageYears,25);assert.match(first.maskedMobile,/3456$/);assert.match(first.maskedNationalId,/34AB$/);});
test('rejects future dates of birth',()=>{const service=new IdentityService(config);assert.throws(()=>service.snapshot('256700123456','CF1234','2030-01-01','2026-12-05'),/invalid/);});
