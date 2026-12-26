import test from 'node:test';
import assert from 'node:assert/strict';
import * as service from '../../src/modules/admin/agencies/agency-admin.service.js';

test('suspendAgency rejects missing or short reason', async () => {
  await assert.rejects(
    () => service.suspendAgency(1, '', 999),
    (err) => /reason/i.test(err.message),
  );
  await assert.rejects(
    () => service.suspendAgency(1, 'no', 999),
    (err) => /at least 3/i.test(err.message),
  );
});

test('deleteAgencyArchived rejects missing explicit confirmation', async () => {
  await assert.rejects(
    () => service.deleteAgencyArchived(1, { reason: 'Fraud compliance closure', confirmed: false }, 999),
    (err) => /confirmation/i.test(err.message),
  );
});

test('deleteAgencyArchived rejects missing or short deletion reason', async () => {
  await assert.rejects(
    () => service.deleteAgencyArchived(1, { reason: 'x', confirmed: true }, 999),
    (err) => /at least 3/i.test(err.message),
  );
});
