const assert = require('node:assert/strict');
const test = require('node:test');
const { BadRequestException } = require('@nestjs/common');
const { ProductCatalogueService } = require('../dist/product-catalogue/product-catalogue.service');

test('creates a product version through the service-owned function', async () => {
  const calls = [];
  const dataSource = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return [{ id: 'version-id', version: 1, status: 'DRAFT' }];
    },
  };
  const service = new ProductCatalogueService(dataSource);
  const result = await service.createVersion(
    '00000000-0000-4000-8000-000000000001',
    {
      effectiveFrom: '2027-01-01',
      configuration: {
        calculation: {}, policyVersions: {}, walletRouting: {}, feesAndCharges: {},
      },
    },
    'maker@example.com',
  );
  assert.equal(result.status, 'DRAFT');
  assert.match(calls[0].sql, /create_product_version/);
  assert.equal(calls[0].params[4], 'maker@example.com');
});

test('maps product invariant violations to a client error', async () => {
  const dataSource = {
    query: async () => {
      const error = new Error('maker and checker must be different');
      error.code = 'P0001';
      throw error;
    },
  };
  const service = new ProductCatalogueService(dataSource);
  await assert.rejects(
    service.transitionVersion('00000000-0000-4000-8000-000000000001', 'APPROVE', 'maker'),
    BadRequestException,
  );
});
