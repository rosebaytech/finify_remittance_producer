const test=require('node:test'),assert=require('node:assert/strict');const{validateAllocationPolicy}=require('../dist/servicing/policy-validator');
test('accepts explicit DPD allocation bands',()=>{const p={version:'KE-HPA-1',bands:[{fromDpd:0,toDpd:30,order:['FEE','INTEREST','PRINCIPAL']},{fromDpd:31,toDpd:9999,order:['PENALTY','FEE','INTEREST','PRINCIPAL']}]};assert.equal(validateAllocationPolicy(p),p);});
test('rejects implicit or duplicate allocation order',()=>{assert.throws(()=>validateAllocationPolicy({version:'1',bands:[{fromDpd:0,toDpd:30,order:['FEE','FEE']}]}),/duplicates/);});
